/**
 * Printing functions and methods.
 *
 *   function add(a: i32, b: i32): i32 { ... }   → pub fn add(a: i32, b: i32) -> i32 { ... }
 *   function greet(name: str, times = 2)         → pub fn greet(name: &str, times: Option<f64>) { let times = times.unwrap_or(2.0); ... }
 *   rename(name: string) { this.name = name }    → pub fn rename(&mut self, name: String) { ... }
 *   finish(this: Own<Counter>): i32              → pub fn finish(self) -> i32
 *
 * The `self` parameter comes from analysis/mutation.ts: methods that change `this` take
 * `&mut self`, the others `&self`. A `this: Own<T>` parameter makes the method consume the object.
 *
 * Returning a borrow: with one borrowed parameter, Rust knows the result borrows from it. With
 * several, it can't tell which, so we tie them all to one lifetime, `'a`:
 *   function longer(a: str, b: str): str  → pub fn longer<'a>(a: &'a str, b: &'a str) -> &'a str
 * The result then lives as long as the shortest-lived argument.
 */
import ts from "typescript";
import type { Ctx } from "../compiler/context.ts";
import { withScope } from "../compiler/context.ts";
import { fail } from "../compiler/diagnostics.ts";
import { isBorrowType, symbolOf, typeOf } from "../types/queries.ts";
import { nameText } from "../util/ast.ts";
import { snake } from "../util/names.ts";
import { coerce } from "./coerce.ts";
import { emitPattern } from "./expressions.ts";
import { lineMarker } from "./layout.ts";
import { LIFETIME, genericParams, inferredReturnType, rustType, typeFromValue, withLifetime } from "./rust-types.ts";
import { emitBody } from "./statements.ts";

export type FunctionLike = ts.FunctionDeclaration | ts.MethodDeclaration | ts.MethodSignature | ts.GetAccessorDeclaration;

export interface FunctionOptions {
  /** A method: add the `self` parameter. */
  self?: boolean;
  /** False inside traits and trait impls, where Rust doesn't allow `pub`. */
  pub?: boolean;
  /** The Rust name, when it isn't the TS one: `[Symbol.dispose]` → `drop`. */
  name?: string;
}

/** The Rust return type: the annotation, or what TypeScript infers. `()` when it returns nothing. */
export function returnType(cx: Ctx, n: FunctionLike): string {
  if (n.type) return n.type.kind === ts.SyntaxKind.VoidKeyword ? "()" : rustType(cx, n.type);
  return inferredReturnType(cx, cx.checker.getReturnTypeOfSignature(cx.checker.getSignatureFromDeclaration(n)!), n.name ?? n);
}

export function emitFunction(cx: Ctx, n: FunctionLike, options: FunctionOptions = {}): string {
  if (n.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword)) fail(n, "async functions aren't supported yet.");
  if ((n as ts.FunctionDeclaration).asteriskToken) fail(n, "Generator functions aren't supported.");

  const params: string[] = [];
  const prologue: string[] = []; // `let x = x.unwrap_or(...)` lines for default values
  const ownThis = n.parameters.find((p) => nameText(p.name) === "this");
  if (options.self) {
    const consumes = ownThis?.type && /^Own\b/.test(ownThis.type.getText(cx.file));
    const changes = cx.mutatingMethods.has(n);
    params.push(consumes ? (changes ? "mut self" : "self") : changes ? "&mut self" : "&self");
  }

  for (const p of n.parameters) {
    if (p === ownThis) continue;
    if (p.dotDotDotToken) fail(p, "Rust has no ...rest parameters. Take an array instead.");
    const symbol = symbolOf(cx, p.name);
    const t = p.type;
    const isFnMut = !!t && ts.isTypeReferenceNode(t) && t.typeName.getText(cx.file) === "FnMut";
    if (!t && !p.initializer) fail(p, "Write the type of this parameter.");
    const changed = !!symbol && cx.mutated.has(symbol) && !isBorrowType(cx, cx.checker.getTypeOfSymbol(symbol));
    const mut = changed || isFnMut ? "mut " : "";
    const typeText = t ? rustType(cx, t, "param") : typeFromValue(cx, p.initializer!);

    if (p.initializer) {
      // Rust has no default arguments: take an Option and fill it in at the top of the body.
      const name = snake(nameText(p.name));
      params.push(`${name}: Option<${typeText}>`);
      const fallback = coerce(cx, p.initializer, t ? typeOf(cx, t) : undefined);
      const fill = /^[\w.]+$/.test(fallback) ? `unwrap_or(${fallback})` : `unwrap_or_else(|| ${fallback})`;
      prologue.push(`${lineMarker(cx, p)}let ${mut}${name} = ${name}.${fill};\n`);
    } else {
      params.push(`${mut}${emitPattern(cx, p.name)}: ${p.questionToken ? `Option<${rustType(cx, t)}>` : typeText}`);
    }
  }

  let returns = returnType(cx, n);
  let generics = genericParams(cx, n);
  // shortcut: every borrowed parameter gets 'a, even one the result can't come from; tracing
  // which parameters reach a `return` would allow more calls. Methods keep Rust's own rule
  // (the result borrows from self).
  const borrows = (p: string) => /^\w+: &/.test(p) || p.includes("'_");
  if (!options.self && /&|'_/.test(returns) && params.filter(borrows).length > 1) {
    params.forEach((p, i) => { if (borrows(p)) params[i] = withLifetime(p); });
    returns = withLifetime(returns);
    generics = generics ? `<${LIFETIME}, ${generics.slice(1)}` : `<${LIFETIME}>`;
  }
  const head = `${lineMarker(cx, n)}${options.pub === false ? "" : "pub "}fn ${options.name ?? snake(nameText(n.name))}${generics}(${params.join(", ")})${returns === "()" ? "" : " -> " + returns}`;

  const body = ts.isMethodSignature(n) ? undefined : n.body;
  if (!body) return head + ";\n"; // a trait method without a default body
  return withScope(cx, { fn: n, ownThis: !!ownThis, ctor: null, loops: [], narrow: new Map() }, () => `${head} {\n${prologue.join("")}${emitBody(cx, body)}}\n\n`);
}
