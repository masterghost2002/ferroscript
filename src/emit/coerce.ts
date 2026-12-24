/**
 * Fitting a value into a slot of a given type.
 *
 * In TypeScript you can put almost any value anywhere its type fits. Rust is stricter about
 * *how* a value is passed, so the same TS expression prints differently depending on where
 * it goes. `name` printed into a slot of type...
 *
 *   string          → name.to_string()   (an owned String; a literal "a" becomes "a".to_string())
 *   str / Ref<string> → &name            (borrowed text)
 *   Option<string>  → Some(name)
 *   Box<T>          → Box::new(name)
 *   Ref<T> / Mut<T> → &name / &mut name
 *
 * `coerce(cx, expr, slotType)` makes those decisions. The slot type usually comes from the
 * checker: a parameter's type, a variable's annotation, or the "contextual type" TypeScript
 * computes for any expression whose surroundings expect a certain type.
 */
import ts from "typescript";
import type { Ctx } from "../compiler/context.ts";
import { fail } from "../compiler/diagnostics.ts";
import { numberLiteral } from "../types/number-kinds.ts";
import {
  hasMarker, isBorrowType, isCopyType, isNullable, isPlainValue, isTextType, nonNull, rustMark,
} from "../types/queries.ts";
import { isNullLiteral, skipParens } from "../util/ast.ts";
import { rustString } from "../util/rust-text.ts";
import { emitExpr, emitPlace, emitRaw } from "./expressions.ts";
import { emitCondition } from "./operators.ts";
import { declaredType, expectedType, isBorrowed, isBorrowedText, isOptional } from "./value-state.ts";

/** Print `e` so it fits where a value of type `slot` is needed. */
export function coerce(cx: Ctx, e: ts.Expression, slot: ts.Type | undefined): string {
  const x = skipParens(e);
  if (!slot || slot.flags & (ts.TypeFlags.Any | ts.TypeFlags.Void)) return emitExpr(cx, x);

  // a ? b : c  → if a { b } else { c }, with each branch fitted to the slot
  if (ts.isConditionalExpression(x)) {
    return `if ${emitCondition(cx, x.condition)} { ${coerce(cx, x.whenTrue, slot)} } else { ${coerce(cx, x.whenFalse, slot)} }`;
  }

  // Option<T>: null → None, a value → Some(value), an Option stays as it is
  if (isNullable(slot)) {
    if (isNullLiteral(x)) return "None";
    if (isOptional(cx, x)) return emitRaw(cx, x);
    return `Some(${coerce(cx, x, nonNull(cx, slot))})`;
  }
  if (slot.flags & ts.TypeFlags.TypeParameter) return emitExpr(cx, x); // generic T: no conversion possible

  if (hasMarker(cx, slot, "__box") && !hasMarker(cx, declaredType(cx, x), "__box") && !ts.isTaggedTemplateExpression(x)) {
    return `Box::new(${emitExpr(cx, x, rustMark(cx, slot), slot)})`;
  }
  if (isBorrowType(cx, slot)) {
    if (isTextType(cx, slot) && hasMarker(cx, slot, "__ref")) return borrowedText(cx, x);
    if (isBorrowed(cx, x)) return emitRaw(cx, x); // already a borrow: pass it on
    return (hasMarker(cx, slot, "__mut") ? "&mut " : "&") + parenthesize(x, emitExpr(cx, x, rustMark(cx, slot), slot));
  }
  if (rustMark(cx, slot) === "str") return borrowedText(cx, x);
  if (isTextType(cx, slot) && rustMark(cx, slot) !== "char") return ownedText(cx, x);

  // A closure stored in a variable or field needs a box (closures have no fixed size).
  if (
    ts.isArrowFunction(x) &&
    cx.checker.getSignaturesOfType(nonNull(cx, slot), ts.SignatureKind.Call).length &&
    !isParameterSlot(x)
  ) {
    return `Box::new(${emitExpr(cx, x)})`;
  }

  // Ownership: a borrowed value can't be given away, unless it can simply be copied.
  if (isBorrowed(cx, x) && !isPlainValue(cx, slot) && x.kind !== ts.SyntaxKind.ThisKeyword && !isCopyType(cx, slot)) {
    const text = x.getText(cx.file);
    fail(x, `"${text}" is only borrowed here, but this place needs to own it. Use clone(${text}).`);
  }
  if (isBorrowed(cx, x) && isCopyType(cx, slot) && !isPlainValue(cx, slot)) return "*" + emitRaw(cx, x);
  return emitExpr(cx, x, rustMark(cx, slot), slot);
}

/** `coerce` into the type the surrounding code expects (when no slot type is given). */
export function valueFor(cx: Ctx, e: ts.Expression, slot?: ts.Type): string {
  return coerce(cx, e, slot === undefined ? expectedType(cx, e) : slot);
}

/** A closure passed straight to a call, or assigned to an untyped variable, needs no Box. */
function isParameterSlot(x: ts.ArrowFunction): boolean {
  return ts.isCallExpression(x.parent) || (ts.isVariableDeclaration(x.parent) && !x.parent.type);
}

/** Text as a `&str`: literals as they are, borrowed text as it is, owned text with `&`. */
export function borrowedText(cx: Ctx, x: ts.Expression): string {
  if (ts.isStringLiteralLike(x)) return rustString(x.text);
  if (isBorrowedText(cx, x)) return emitRaw(cx, x);
  return "&" + parenthesize(x, emitExpr(cx, x));
}

/** Text as an owned `String`: borrowed text gets `.to_string()`. */
export function ownedText(cx: Ctx, x: ts.Expression): string {
  if (ts.isStringLiteralLike(x)) return rustString(x.text) + ".to_string()";
  if (isBorrowedText(cx, x)) return emitRaw(cx, x) + ".to_string()";
  return emitExpr(cx, x);
}

/** Wrap printed code in brackets when it would read differently after `&`, `*`, `.` or `as`. */
export function parenthesize(x: ts.Expression, code: string): string {
  x = skipParens(x);
  const needs =
    ts.isBinaryExpression(x) ||
    ts.isPrefixUnaryExpression(x) ||
    ts.isAsExpression(x) ||
    ts.isConditionalExpression(x) ||
    ts.isArrowFunction(x) ||
    /^[*&-]/.test(code);
  return needs ? `(${code})` : code;
}

/** The Option itself before `.is_none()`, `.unwrap_or(...)` or `.as_ref()`, never unwrapped. */
export function optionReceiver(cx: Ctx, e: ts.Expression): string {
  const x = skipParens(e);
  return parenthesize(x, emitPlace(cx, x));
}

/** The object before a `.method()`: `(a + b).abs()`, and `2` needs to be a float: `2.0.sqrt()`. */
export function receiver(cx: Ctx, e: ts.Expression): string {
  const x = skipParens(e);
  if (ts.isNumericLiteral(x)) return numberLiteral(x.text, "f64");
  return parenthesize(x, emitRaw(cx, x));
}
