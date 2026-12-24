/**
 * Printing calls: `f(x)`, `obj.method(x)`, and the prelude's built-in functions.
 *
 * Built-ins from the prelude map to Rust syntax rather than to function calls:
 *   ref(x) → &x     mut(x) → &mut x     clone(x) → x.clone()     Try(r) → r?
 *   Ok(v) / Err(e)  move(() => ...) → move || ...   match(r, { Ok: ..., Err: ... }) → match r { ... }
 *   console.log(...) → println!(...)    Math.sqrt(x) → x.sqrt()    Rc.new(x) → std::rc::Rc::new(x)
 *
 * TS compiler API used here:
 * - `checker.getResolvedSignature(call)`: which overload was picked and its parameters, so each
 *   argument can be fitted to its parameter's type with coerce().
 * - `checker.getTypeOfSymbolAtLocation(param, call)`: a parameter's type at this call, with the
 *   generics filled in (for `push(x: T)` on an `i32[]`, that's `i32`).
 */
import ts from "typescript";
import type { Ctx } from "../compiler/context.ts";
import { fail } from "../compiler/diagnostics.ts";
import { elementKind, numberKind, numberLiteral } from "../types/number-kinds.ts";
import { wrapperPath } from "../types/prelude.ts";
import {
  declarationOf, hasMarker, isNullable, isNumberType, isTextType, isUserDeclaration, nonNull, symbolOf, typeArguments,
  typeOf, typeParts,
} from "../types/queries.ts";
import { nameText, skipParens } from "../util/ast.ts";
import { snake } from "../util/names.ts";
import { coerce, optionReceiver, ownedText, parenthesize, receiver, valueFor } from "./coerce.ts";
import { emitArrow, emitExpr, emitPattern, emitRaw } from "./expressions.ts";
import { emitFormatted, formatArgs, formattedValue } from "./format.ts";
import { emitPower } from "./operators.ts";
import { rustType } from "./rust-types.ts";
import { emitStdMethod } from "./stdlib.ts";
import { isBorrowed, isOptional } from "./value-state.ts";

export function emitCall(cx: Ctx, e: ts.CallExpression, want?: string | null): string {
  const formatted = formattedValue(cx, e); // debug(x), JSON.stringify(x), n.toFixed(2), n.toString(16)...
  if (formatted) return emitFormatted(cx, formatted);
  const callee = skipParens(e.expression);
  if (ts.isIdentifier(callee) && !isUserDeclaration(cx, declarationOf(cx, callee))) {
    const builtin = preludeFunction(cx, e, callee.text);
    if (builtin !== undefined) return builtin;
  }
  if (ts.isPropertyAccessExpression(callee)) return methodCall(cx, e, callee, want);
  if (!ts.isIdentifier(callee)) return `(${emitExpr(cx, callee)})(${emitArgs(cx, e)})`; // (getFn())(x)
  return `${emitRaw(cx, callee)}(${emitArgs(cx, e)})`;
}

/** The prelude's global functions. Undefined when `name` isn't one of them. */
function preludeFunction(cx: Ctx, e: ts.CallExpression, name: string): string | undefined {
  const x = e.arguments[0];
  switch (name) {
    case "ref": return isBorrowed(cx, x) ? emitRaw(cx, x) : "&" + parenthesize(x, emitRaw(cx, x));
    case "mut": return isBorrowed(cx, x) ? emitRaw(cx, x) : "&mut " + parenthesize(x, emitRaw(cx, x));
    case "clone": return `${receiver(cx, x)}.clone()`;
    case "move": return "move " + emitExpr(cx, x);
    case "drop": return `drop(${emitRaw(cx, x)})`;
    case "Try": return `${emitRaw(cx, x)}?`;
    case "parse": {
      const target = e.typeArguments ? rustType(cx, e.typeArguments[0]) : "_";
      return `${receiver(cx, x)}.parse::<${target}>().map_err(|e| e.to_string())`;
    }
    case "Ok":
    case "Err": {
      if (!x) return "Ok(())";
      const resultType = cx.checker.getContextualType(e) || typeOf(cx, e);
      const valueType = typeArguments(cx, resultType)[name === "Ok" ? 0 : 1];
      return `${name}(${coerce(cx, x, valueType)})`;
    }
    case "range": {
      const kind = elementKind(cx, e);
      return `(${emitExpr(cx, e.arguments[0], kind)}..${emitExpr(cx, e.arguments[1], kind)})`;
    }
    case "spawn": return `std::thread::spawn(${emitExpr(cx, x)})`;
    case "match": return matchResult(cx, e);
  }
  return undefined;
}

/** `match(r, { Ok: v => ..., Err: e => ... })` → `match r { Ok(v) => ..., Err(e) => ... }`. */
function matchResult(cx: Ctx, e: ts.CallExpression): string {
  const arms = e.arguments[1] as ts.ObjectLiteralExpression;
  const arm = (name: "Ok" | "Err") => {
    const p = arms.properties.find((q) => nameText(q.name) === name);
    const f = p && ts.isPropertyAssignment(p) ? skipParens(p.initializer) : undefined;
    if (!f || !ts.isArrowFunction(f)) fail(e, `match needs { Ok: v => ..., Err: e => ... }`);
    const binding = f.parameters[0] ? emitPattern(cx, f.parameters[0].name) : "_";
    if (ts.isBlock(f.body)) fail(f.body, "Use a single expression in each match arm.");
    const body = emitExpr(cx, f.body);
    const returnsNothing = !!(typeOf(cx, f.body).flags & ts.TypeFlags.Void);
    const value = returnsNothing ? `{ ${body}; }` : isTextType(cx, typeOf(cx, f.body)) ? ownedText(cx, skipParens(f.body)) : body;
    return `${name}(${binding}) => ${value},`;
  };
  return `match ${emitRaw(cx, e.arguments[0])} {\n${arm("Ok")}\n${arm("Err")}\n}`;
}

/** `obj.method(args)`: console/Math/wrapper statics, `?.` calls, user methods, then the std library. */
function methodCall(cx: Ctx, e: ts.CallExpression, callee: ts.PropertyAccessExpression, want?: string | null): string {
  const obj = skipParens(callee.expression);
  const method = callee.name.text;
  const args = e.arguments;

  if (ts.isIdentifier(obj) && obj.text === "console") {
    return `${method === "error" ? "eprintln" : "println"}!(${args.length ? formatArgs(cx, args) : ""})`;
  }
  if (ts.isIdentifier(obj) && obj.text === "Math") return mathCall(cx, method, args, want);

  // Box.new(x), Rc.clone(x), Arc.strongCount(x)...
  const wrapper = ts.isIdentifier(obj) ? wrapperPath(obj.text) : undefined;
  if (wrapper && !isUserDeclaration(cx, declarationOf(cx, obj))) {
    if (method === "new") return `${wrapper}::new(${valueFor(cx, args[0], innerSlot(cx, cx.checker.getContextualType(e), args[0]))})`;
    return `${wrapper}::${snake(method)}(${isBorrowed(cx, args[0]) ? "" : "&"}${emitRaw(cx, args[0])})`;
  }

  const decl = declarationOf(cx, callee.name);

  // user?.greet() → user.as_ref().map(|it| it.greet()). Inside the closure `it` is the value,
  // so built-in methods still get their Rust names: email?.toUpperCase() → it.to_uppercase().
  if (e.questionDotToken || callee.questionDotToken) {
    const returns = cx.checker.getReturnTypeOfSignature(cx.checker.getResolvedSignature(e)!);
    const target = optionReceiver(cx, obj);
    const call = isUserDeclaration(cx, decl) ? `it.${snake(method)}(${emitArgs(cx, e)})` : emitStdMethod(cx, e, obj, method, args, "it");
    return `${target}.as_ref().${isNullable(nonNull(cx, returns)) ? "and_then" : "map"}(|it| ${call})`;
  }
  if (isUserDeclaration(cx, decl)) {
    const owner = ts.isIdentifier(obj) ? declarationOf(cx, obj) : undefined;
    if (owner && isUserDeclaration(cx, owner) && ts.isClassDeclaration(owner)) return `${obj.getText(cx.file)}::${snake(method)}(${emitArgs(cx, e)})`; // static
    if (isOptional(cx, obj)) {
      const text = obj.getText(cx.file);
      fail(obj, `"${text}" may be empty. Check it first with if (${text} !== null), or use ?. or !`);
    }
    // A field holding a closure needs brackets to be called: (self.on_click)(x)
    if (ts.isPropertySignature(decl) || ts.isPropertyDeclaration(decl)) return `(${receiver(cx, obj)}.${snake(method)})(${emitArgs(cx, e)})`;
    return `${receiver(cx, obj)}.${snake(method)}(${emitArgs(cx, e)})`;
  }
  return emitStdMethod(cx, e, obj, method, args);
}

/** `Math.sqrt(x)` → `x.sqrt()`: Rust's math functions are methods on the number. */
function mathCall(cx: Ctx, method: string, args: ts.NodeArray<ts.Expression>, want?: string | null): string {
  const kind = args.map((a) => numberKind(cx, a)).find(Boolean) || want || "f64";
  if (method === "pow") return emitPower(cx, args[0], args[1], kind);
  const x = skipParens(args[0]);
  let value: string;
  if (ts.isNumericLiteral(x)) value = numberLiteral(x.text, kind) + "_" + kind; // 16 → 16.0_f64, so Rust knows the type
  else if (!numberKind(cx, x)) value = `(${parenthesize(x, emitExpr(cx, x, kind))} as ${kind})`;
  else value = parenthesize(x, emitExpr(cx, x, kind));
  return `${value}.${method}(${args[1] ? emitExpr(cx, args[1], kind) : ""})`;
}

/**
 * The slot type for the value inside `Rc.new(...)` / `RefCell.new(...)`, taken from the type
 * the whole call should have. Undefined means "use what TypeScript expects there".
 */
function innerSlot(cx: Ctx, outer: ts.Type | undefined, x: ts.Expression): ts.Type | undefined {
  if (!outer) return typeOf(cx, x);
  const inner = skipParens(x);
  const needsSlot = isTextType(cx, typeOf(cx, x)) || ts.isObjectLiteralExpression(inner) || ts.isNumericLiteral(inner) || ts.isArrayLiteralExpression(inner);
  if (!needsSlot) return undefined;
  // Drop the prelude's marker parts ({ __rc?: true }) and look for a RefCell/Mutex inside.
  const parts = typeParts(nonNull(cx, outer)).filter((p) => !(p.symbol?.name === "__type" && !isUserDeclaration(cx, p.symbol.declarations?.[0])));
  const cell = parts.find((p) => ["RefCell", "Mutex"].includes(p.symbol?.name) && !isUserDeclaration(cx, p.symbol.declarations?.[0]));
  if (cell && !hasMarker(cx, outer, "__rc") && !hasMarker(cx, outer, "__arc")) return cx.checker.getTypeArguments(cell as ts.TypeReference)[0];
  if (!isNumberType(cx, outer)) return parts[0];
  // A number keeps its `__rs` mark (i32...), but inside Box.new the `__box` mark must go,
  // or coerce() would box the value a second time: Box<i32> → i32.
  return hasMarker(cx, outer, "__box") ? (outer.aliasTypeArguments?.[0] ?? outer) : outer;
}

/**
 * The arguments of a call, each fitted to its parameter. Parameters with a default value are
 * `Option`s in Rust (Rust has no default arguments), so we pass `Some(x)`, or `None` if left out.
 */
export function emitArgs(cx: Ctx, e: ts.CallExpression | ts.NewExpression): string {
  const signature = cx.checker.getResolvedSignature(e);
  const args = e.arguments ?? [];
  const declaration = signature?.declaration;
  const params = (declaration && !ts.isJSDocSignature(declaration) ? declaration.parameters : []).filter((p) => nameText(p.name) !== "this");
  const isUserFunction = isUserDeclaration(cx, declaration);
  const out = args.map((x, i) => {
    if (ts.isSpreadElement(x)) fail(x, "Rust functions take a fixed number of values. Pass the array itself.");
    const param = signature!.parameters[i];
    const value = coerce(cx, x, param && cx.checker.getTypeOfSymbolAtLocation(param, e));
    return isUserFunction && params[i]?.initializer ? `Some(${value})` : value;
  });
  if (isUserFunction && ts.isFunctionLike(declaration)) {
    for (let i = args.length; i < params.length; i++) out.push("None");
  }
  return out.join(", ");
}

/** Argument `i` fitted to its parameter's type. */
export function argumentFor(cx: Ctx, e: ts.CallExpression, i: number): string {
  const param = cx.checker.getResolvedSignature(e)!.parameters[i];
  return coerce(cx, e.arguments[i], cx.checker.getTypeOfSymbolAtLocation(param, e));
}

/** `&x`, unless `x` is already a borrow. */
export function borrowedArg(cx: Ctx, x: ts.Expression, kind?: string | false | null): string {
  x = skipParens(x);
  if (isBorrowed(cx, x)) return emitRaw(cx, x);
  return "&" + parenthesize(x, ts.isStringLiteralLike(x) ? emitExpr(cx, x) : emitExpr(cx, x, kind || undefined));
}

/**
 * An array callback: `xs.map(x => ...)`. Rust iterators hand out borrows of the items
 * (`&T`), so the parameters are recorded as borrowed, unless the items are plain values
 * that we copy out (`.iter().copied()`).
 */
export function callbackClosure(cx: Ctx, f: ts.Expression, copied: boolean): string {
  f = skipParens(f);
  if (!ts.isArrowFunction(f)) return emitRaw(cx, f);
  for (const p of f.parameters) {
    if (ts.isIdentifier(p.name)) {
      if (!copied) addBorrowed(cx, p.name);
    } else {
      for (const element of p.name.elements) if (ts.isBindingElement(element)) addBorrowed(cx, element.name);
    }
  }
  return emitArrow(cx, f);
}

/** Record that a variable holds a borrow (see `cx.borrowedVars`). */
export function addBorrowed(cx: Ctx, name: ts.Node): void {
  const symbol = symbolOf(cx, name);
  if (symbol) cx.borrowedVars.add(symbol);
}
