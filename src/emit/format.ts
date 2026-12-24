/**
 * Building Rust format strings, for console.log, template literals and text `+`.
 *
 *   console.log("total", n)    → println!("total {}", n)
 *   `x is ${x}`                → format!("x is {}", x)
 *   console.log(list)          → println!("{:?}", list)
 *
 * Rust has two ways to print a value: `{}` uses the `Display` trait (meant for users: numbers,
 * text, and classes with a toString()), and `{:?}` uses `Debug` (meant for developers: lists,
 * structs, Options). We pick `{}` when the type can be displayed, and `{:?}` otherwise.
 *
 * Users can ask for Debug explicitly: `debug(x)` → `{:?}`, `debug(x, true)` → the pretty
 * multi-line `{:#?}`. `JSON.stringify(x)` (with an indent: pretty) means the same, for habit.
 *   console.log(`got ${debug(p)}`)  → println!("got {:?}", p)
 */
import ts from "typescript";
import type { Ctx } from "../compiler/context.ts";
import { fail } from "../compiler/diagnostics.ts";
import {
  declarationOf, isBoolType, isNullable, isNumberType, isTextType, isUserDeclaration, literalEnumOf, someFlag, structDeclOf,
  typeOf,
} from "../types/queries.ts";
import { nameText, skipParens } from "../util/ast.ts";
import { formatEscape, rustString } from "../util/rust-text.ts";
import { emitExpr, emitRaw } from "./expressions.ts";
import { declaredType, isNarrowedOption, isOptional } from "./value-state.ts";

/**
 * The arguments of a format macro: `"text {} more {:?}", a, b`.
 * Literal text is placed into the template; every other value becomes a hole and an argument.
 */
export function formatArgs(cx: Ctx, parts: readonly ts.Expression[], separator = " "): string {
  const values: string[] = [];
  const piece = (e: ts.Expression): string => {
    const x = skipParens(e);
    if (ts.isStringLiteralLike(x)) return formatEscape(x.text);
    if (ts.isTemplateExpression(x)) {
      return formatEscape(x.head.text) + x.templateSpans.map((s) => piece(s.expression) + formatEscape(s.literal.text)).join("");
    }
    const debug = debugCall(cx, x);
    if (debug) {
      values.push(displayValue(cx, debug.value)); // `${debug(p)}` → a {:?} hole, no inner format!
      return debug.pretty ? "{:#?}" : "{:?}";
    }
    values.push(displayValue(cx, x));
    return hole(cx, x);
  };
  const template = parts.map(piece).join(separator);
  return `"${template}"${values.map((v) => ", " + v).join("")}`;
}

/** `{}` if the value can be shown with Display, else `{:?}`. */
function hole(cx: Ctx, e: ts.Expression): string {
  // TS narrows `const d: Direction = "north"` to the literal "north", which looks like text.
  // The Rust variable is still the enum, so check the declared type first.
  if (literalEnumOf(cx, declaredType(cx, e))) return "{:?}";
  const plain = (ts.isIdentifier(skipParens(e)) && !isOptional(cx, e)) || isNarrowedOption(cx, e);
  const t = plain ? typeOf(cx, e) : declaredType(cx, e);
  return canDisplay(cx, t) ? "{}" : "{:?}";
}

function canDisplay(cx: Ctx, t: ts.Type): boolean {
  if (isNullable(t)) return false; // Option has no Display
  if (literalEnumOf(cx, t) || someFlag(cx, t, ts.TypeFlags.EnumLike)) return false; // enums derive Debug only
  if (isNumberType(cx, t) || isBoolType(cx, t) || isTextType(cx, t)) return true;
  if (t.flags & ts.TypeFlags.TypeParameter) {
    // a generic T can be displayed when it is declared `T extends Display`
    const decl = t.symbol.declarations?.[0] as ts.TypeParameterDeclaration | undefined;
    return /Display/.test(decl?.constraint?.getText(cx.file) ?? "");
  }
  if (t.flags & ts.TypeFlags.Any) return true;
  const struct = structDeclOf(cx, t);
  return !!struct && ts.isClassDeclaration(struct) && struct.members.some((m) => nameText(m.name) === "toString");
}

/** The value printed into a hole. */
export function displayValue(cx: Ctx, e: ts.Expression): string {
  const x = skipParens(e);
  if (isOptional(cx, x) && (ts.isIdentifier(x) || ts.isPropertyAccessExpression(x))) return emitRaw(cx, x);
  if (ts.isStringLiteralLike(x)) return rustString(x.text);
  if (isTextType(cx, typeOf(cx, x)) && !isOptional(cx, x)) return ts.isTemplateExpression(x) ? emitExpr(cx, x) : emitRaw(cx, x);
  return emitExpr(cx, x);
}

export interface DebugCall {
  value: ts.Expression;
  /** `{:#?}`: one field per line. */
  pretty: boolean;
}

/** Recognise `debug(x)`, `debug(x, true)`, `JSON.stringify(x)` and `JSON.stringify(x, null, 4)`. */
export function debugCall(cx: Ctx, e: ts.Expression): DebugCall | null {
  e = skipParens(e);
  if (!ts.isCallExpression(e)) return null;
  const callee = skipParens(e.expression);
  const [value, second, indent] = e.arguments;
  if (ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression) && callee.expression.text === "JSON" && callee.name.text === "stringify") {
    return { value, pretty: !!indent };
  }
  if (!ts.isIdentifier(callee) || callee.text !== "debug" || isUserDeclaration(cx, declarationOf(cx, callee))) return null;
  if (!second || second.kind === ts.SyntaxKind.FalseKeyword) return { value, pretty: false };
  if (second.kind === ts.SyntaxKind.TrueKeyword) return { value, pretty: true };
  fail(second, "Write debug(x) or debug(x, true). Rust picks the format while compiling, so it needs a fixed true or false.");
}

/** A debug call used as a value: `format!("{:?}", x)`. */
export function emitDebug(cx: Ctx, call: DebugCall): string {
  return `format!("${call.pretty ? "{:#?}" : "{:?}"}", ${displayValue(cx, call.value)})`;
}
