/**
 * Methods of the prelude's built-in types, and the Rust they become.
 *
 * Arrays are Rust `Vec`s. The callback methods (map, filter, find...) become iterator chains:
 *   xs.filter(x => x > 1).map(x => x * 2)
 *   → xs.iter().copied().filter(|&x| x > 1).collect::<Vec<_>>().iter().copied().map(|x| x * 2).collect::<Vec<_>>()
 *
 * `.iter()` hands out borrows (`&T`). For plain values (numbers, bools...) we add `.copied()`
 * so the callback gets the value itself, which is what a TS developer expects.
 *
 * Map → HashMap, Set → HashSet, string → String, plus RefCell/Mutex/JoinHandle/Result.
 */
import ts from "typescript";
import type { Ctx } from "../compiler/context.ts";
import { fail } from "../compiler/diagnostics.ts";
import { elementKind, numberKind, numberLiteral } from "../types/number-kinds.ts";
import { FLOAT_TYPES } from "../types/prelude.ts";
import {
  elementType, isArrayType, isNumberType, isPlainValue, isPreludeType, isTextType, rustMark, typeArguments, typeOf,
} from "../types/queries.ts";
import { skipParens } from "../util/ast.ts";
import { snake } from "../util/names.ts";
import { rustString } from "../util/rust-text.ts";
import { addBorrowed, argumentFor, borrowedArg, callbackClosure, emitArgs } from "./calls.ts";
import { borrowedText, ownedText, parenthesize, receiver } from "./coerce.ts";
import { emitArrow, emitExpr, emitRaw } from "./expressions.ts";

/** `target` is the printed receiver; it is `it` inside the closure of an `obj?.method()` call. */
export function emitStdMethod(
  cx: Ctx,
  e: ts.CallExpression,
  obj: ts.Expression,
  method: string,
  args: ts.NodeArray<ts.Expression>,
  target = receiver(cx, obj),
): string {
  const t = typeOf(cx, obj);

  if (isPreludeType(cx, t, "RefCell") || isPreludeType(cx, t, "Mutex") || isPreludeType(cx, t, "JoinHandle")) {
    const call = `${target}.${snake(method)}(${emitArgs(cx, e)})`;
    return method === "lock" || method === "join" ? call + ".unwrap()" : call; // these can fail in Rust
  }
  if (isPreludeType(cx, t, "Result")) {
    if (method === "ok") return `${target}.ok()`;
    return `${target}.${snake(method)}(${emitArgs(cx, e)})`;
  }
  if (isArrayType(cx, t)) {
    const result = arrayMethod(cx, e, obj, target, method, args, t);
    if (result !== undefined) return result;
  }
  if (isPreludeType(cx, t, "Map") || isPreludeType(cx, t, "Set")) {
    const result = collectionMethod(cx, e, target, method, args, t);
    if (result !== undefined) return result;
  }
  if (isTextType(cx, t)) {
    const result = textMethod(cx, e, obj, target, method, t);
    if (result !== undefined) return result;
  }
  if (method === "toString") return `${target}.to_string()`;
  if (method === "toFixed") {
    const digits = skipParens(args[0]);
    if (!ts.isNumericLiteral(digits)) fail(args[0], "toFixed needs a fixed number.");
    return `format!("{:.${digits.text}}", ${emitExpr(cx, obj)})`;
  }
  fail(e, `.${method}() isn't supported yet.`);
}

function arrayMethod(
  cx: Ctx,
  e: ts.CallExpression,
  obj: ts.Expression,
  target: string,
  method: string,
  args: ts.NodeArray<ts.Expression>,
  t: ts.Type,
): string | undefined {
  const itemType = elementType(cx, t)!;
  const plainItems = isPlainValue(cx, itemType);
  const arg = (i: number) => argumentFor(cx, e, i);
  const key = (i: number) => borrowedArg(cx, args[i], plainItems && elementKind(cx, obj));

  // `range(a, b).map(...)` is already an iterator; arrays start one with .iter()
  const isRange = ts.isCallExpression(obj) && ts.isIdentifier(obj.expression) && obj.expression.text === "range";
  const source = isRange ? target : plainItems ? `${target}.iter().copied()` : `${target}.iter()`;
  const copied = plainItems || isRange;
  // filter/find pass `&item` to their callback: unpack it with a `&x` pattern for copied items.
  const byPattern = (closure: string) => (copied ? closure.replace(/^\|([^|:]+)\|/, "|&$1|") : closure);
  const f = args[0] && skipParens(args[0]);

  switch (method) {
    case "push":
    case "unshift":
    case "insert": {
      const valueIndex = method === "insert" ? 1 : 0;
      const value = plainItems && isNumberType(cx, itemType)
        ? emitExpr(cx, args[valueIndex], rustMark(cx, itemType) || elementKind(cx, obj))
        : arg(valueIndex);
      if (method === "push") return `${target}.push(${value})`;
      return `${target}.insert(${method === "insert" ? arg(0) : 0}, ${value})`;
    }
    case "pop":
    case "reverse":
    case "clear":
      return `${target}.${method}()`;
    case "isEmpty": return `${target}.is_empty()`;
    case "remove": return `${target}.remove(${arg(0)})`;
    case "shift": return `(if ${target}.is_empty() { None } else { Some(${target}.remove(0)) })`;
    case "get": return `${target}.get(${arg(0)}).cloned()`;
    case "first":
    case "last":
      return `${target}.${method}().cloned()`;
    case "includes":
      if (isTextType(cx, itemType) && !rustMark(cx, itemType)) return `${target}.iter().any(|it| it == ${borrowedText(cx, skipParens(args[0]))})`;
      return `${target}.contains(${key(0)})`;
    case "indexOf": return `${target}.iter().position(|it| it == ${key(0)})`;
    case "join": return `${target}.iter().map(|it| it.to_string()).collect::<Vec<_>>().join(${arg(0)})`;
    case "slice": return `${target}[${arg(0)}..${args[1] ? emitExpr(cx, args[1], "usize") : ""}].to_vec()`;
    case "concat": return `[${parenthesize(obj, emitRaw(cx, obj))}.as_slice(), ${emitRaw(cx, args[0])}.as_slice()].concat()`;
    case "sort": return sortCall(cx, obj, target, itemType, f);
    case "map": {
      if (f && ts.isArrowFunction(f) && f.parameters.length === 2) {
        // (x, i) => ...: Rust's enumerate() gives (index, item), so the pattern is flipped
        const closure = callbackClosure(cx, f, copied).replace(/^\|([^|]+), ([^|]+)\|/, "|($2, $1)|");
        return `${source}.enumerate().map(${closure}).collect::<Vec<_>>()`;
      }
      return `${source}.map(${callbackClosure(cx, args[0], copied)}).collect::<Vec<_>>()`;
    }
    case "filter": return `${source}.filter(${byPattern(callbackClosure(cx, args[0], copied))})${copied ? "" : ".cloned()"}.collect::<Vec<_>>()`;
    case "find": return `${source}.find(${byPattern(callbackClosure(cx, args[0], copied))})${copied ? "" : ".cloned()"}`;
    case "findIndex": return `${source}.position(${callbackClosure(cx, args[0], copied)})`;
    case "forEach": return `${source}.for_each(${callbackClosure(cx, args[0], copied)})`;
    case "some": return `${source}.any(${callbackClosure(cx, args[0], copied)})`;
    case "every": return `${source}.all(${callbackClosure(cx, args[0], copied)})`;
    case "reduce": {
      const kind = numberKind(cx, e);
      if (ts.isArrowFunction(f) && f.parameters[1] && !copied) addBorrowed(cx, f.parameters[1].name);
      const startExpr = skipParens(args[1]);
      let start: string;
      if (isNumberType(cx, typeOf(cx, args[1]))) {
        start = ts.isNumericLiteral(startExpr) ? `${numberLiteral(startExpr.text, kind)}_${kind}` : emitExpr(cx, args[1], kind);
      } else {
        start = isTextType(cx, typeOf(cx, args[1])) ? ownedText(cx, startExpr) : emitExpr(cx, args[1]);
      }
      return `${source}.fold(${start}, ${emitArrow(cx, f as ts.ArrowFunction)})`;
    }
  }
  return undefined;
}

/**
 * `xs.sort()`. A comparator must compare one field of `a` with the same of `b`:
 *   (a, b) => a.price - b.price                → sort_by(|a, b| a.price.partial_cmp(&b.price).unwrap())
 *   (a, b) => a.name.localeCompare(b.name)     → sort_by(|a, b| a.name.cmp(&b.name))
 */
function sortCall(cx: Ctx, obj: ts.Expression, target: string, itemType: ts.Type, f: ts.Expression | undefined): string {
  if (!f) {
    // floats have no total order in Rust (NaN), so they need total_cmp
    return FLOAT_TYPES.has(elementKind(cx, obj)) && isNumberType(cx, itemType) ? `${target}.sort_by(|a, b| a.total_cmp(b))` : `${target}.sort()`;
  }
  const pair = ts.isArrowFunction(f) && !ts.isBlock(f.body) ? comparedPair(skipParens(f.body)) : null;
  if (!pair || !ts.isArrowFunction(f)) fail(f, "Write the sort like (a, b) => a.age - b.age, or (a, b) => a.name.localeCompare(b.name) for text.");
  for (const p of f.parameters) addBorrowed(cx, p.name);
  const params = f.parameters.map((p) => snake((p.name as ts.Identifier).text)).join(", ");
  // Text has a total order (cmp); numbers may be NaN, so they only have partial_cmp.
  const order = pair.isText ? "cmp" : "partial_cmp";
  return `${target}.sort_by(|${params}| ${receiver(cx, pair.left)}.${order}(${borrowedArg(cx, pair.right)})${pair.isText ? "" : ".unwrap()"})`;
}

/** The two sides of `a.x - b.x` or `a.x.localeCompare(b.x)`. */
function comparedPair(body: ts.Expression): { left: ts.Expression; right: ts.Expression; isText: boolean } | null {
  if (ts.isBinaryExpression(body) && body.operatorToken.kind === ts.SyntaxKind.MinusToken) {
    return { left: body.left, right: body.right, isText: false };
  }
  if (ts.isCallExpression(body) && ts.isPropertyAccessExpression(body.expression) && body.expression.name.text === "localeCompare") {
    return { left: body.expression.expression, right: body.arguments[0], isText: true };
  }
  return null;
}

/** Map (HashMap) and Set (HashSet). Lookups take a borrowed key. */
function collectionMethod(
  cx: Ctx,
  e: ts.CallExpression,
  target: string,
  method: string,
  args: ts.NodeArray<ts.Expression>,
  t: ts.Type,
): string | undefined {
  const isMap = isPreludeType(cx, t, "Map");
  const keyType = typeArguments(cx, t)[0];
  const key = () => (isTextType(cx, keyType) && !rustMark(cx, keyType) ? borrowedText(cx, skipParens(args[0])) : borrowedArg(cx, args[0], rustMark(cx, keyType)));
  const arg = (i: number) => argumentFor(cx, e, i);
  switch (method) {
    case "get": return `${target}.get(${key()}).cloned()`;
    case "set": return `${target}.insert(${arg(0)}, ${arg(1)})`;
    case "add": return `${target}.insert(${arg(0)})`;
    case "has": return `${target}.contains${isMap ? "_key" : ""}(${key()})`;
    case "delete": return `${target}.remove(${key()})`;
    case "clear": return `${target}.clear()`;
    case "keys": return `${target}.keys().cloned().collect::<Vec<_>>()`;
    case "values": return `${target}.${isMap ? "values" : "iter"}().cloned().collect::<Vec<_>>()`;
    case "entries": return `${target}.iter().map(|(k, v)| (k.clone(), v.clone())).collect::<Vec<_>>()`;
  }
  return undefined;
}

/** String methods. A `char` (from `.chars()`) has a few of them too. */
function textMethod(cx: Ctx, e: ts.CallExpression, obj: ts.Expression, target: string, method: string, t: ts.Type): string | undefined {
  const s = ts.isStringLiteralLike(obj) ? rustString(obj.text) : target;
  const isChar = rustMark(cx, t) === "char";
  const arg = (i: number) => argumentFor(cx, e, i);
  switch (method) {
    case "toUpperCase": return `${s}.to_uppercase()${isChar ? ".to_string()" : ""}`;
    case "toLowerCase": return `${s}.to_lowercase()${isChar ? ".to_string()" : ""}`;
    case "trim": return `${s}.trim().to_string()`;
    case "repeat": return `${s}.repeat(${arg(0)})`;
    case "split": return `${s}.split(${arg(0)}).map(|it| it.to_string()).collect::<Vec<_>>()`;
    case "includes": return `${s}.contains(${arg(0)})`;
    case "startsWith": return `${s}.starts_with(${arg(0)})`;
    case "endsWith": return `${s}.ends_with(${arg(0)})`;
    case "replaceAll": return `${s}.replace(${arg(0)}, ${arg(1)})`;
    case "chars": return `${s}.chars().collect::<Vec<_>>()`;
    case "isEmpty": return `${s}.is_empty()`;
    case "toString": return `${s}.to_string()`;
  }
  return undefined;
}
