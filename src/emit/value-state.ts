/**
 * What we know about a value at this point of the code: is it borrowed? may it be empty?
 *
 * TypeScript's answer isn't always the Rust answer:
 * - A loop item `for (const p of points)` has type `Point` in TS, but in Rust it is a
 *   borrow `&Point` (looping doesn't take the items out of the list).
 * - After `if (user !== null)` TS narrows `user` to non-null. In Rust the check became
 *   `if let Some(user) = user`, so inside, `user` is plain too, but only because of the
 *   pattern we printed. We track those cases in `cx.unwrappedVars` and `cx.unwrappedFields`.
 * These helpers combine TypeScript's view with the extra facts the emitter recorded.
 */
import ts from "typescript";
import type { Ctx } from "../compiler/context.ts";
import { isBorrowType, isCopyType, isNullable, rustMark, symbolOf, typeOf } from "../types/queries.ts";
import { isAssignment, isIncrementOrDecrement, skipParens } from "../util/ast.ts";

/**
 * The type a variable or field was declared with, before TypeScript narrowed it.
 * After `if (x !== null)`, TS says `x: T`, but the Rust variable is still an `Option<T>`
 * unless we unpacked it, so the declared type is the one that matches the Rust code.
 */
export function declaredType(cx: Ctx, e: ts.Expression): ts.Type {
  e = skipParens(e);
  if (ts.isIdentifier(e) || (ts.isPropertyAccessExpression(e) && !e.questionDotToken)) {
    const symbol = symbolOf(cx, ts.isIdentifier(e) ? e : e.name);
    if (symbol?.valueDeclaration) {
      const t = cx.checker.getTypeOfSymbol(symbol);
      if (!(t.flags & ts.TypeFlags.Any)) return t;
    }
  }
  return typeOf(cx, e);
}

/** The source text of an expression, used as a key for "this same object": `this.head`. */
export function keyOf(cx: Ctx, e: ts.Expression): string {
  return skipParens(e).getText(cx.file);
}

/**
 * True if `e` is the place `key` or something inside it: with key `this.next`, both
 * `this.next` and `this.next.value` match, but `this.nextCount` doesn't (a plain text
 * prefix check would get that wrong). We walk from `e` toward its root, one access at a time.
 */
export function isInsidePlace(cx: Ctx, e: ts.Expression, key: string): boolean {
  for (let x: ts.Expression = skipParens(e); ; ) {
    if (keyOf(cx, x) === key) return true;
    if (!ts.isPropertyAccessExpression(x) && !ts.isElementAccessExpression(x) && !ts.isNonNullExpression(x)) return false;
    x = skipParens(x.expression);
  }
}

/** Inside an `if let` / `match` that unpacked `obj`, the Rust binding for `obj.field`. */
export function narrowedField(cx: Ctx, e: ts.PropertyAccessExpression): string | undefined {
  return cx.scope.narrow.get(keyOf(cx, e.expression))?.get(e.name.text);
}

/** True if the expression is an `Option` in the Rust code at this point. */
export function isOptional(cx: Ctx, e: ts.Expression): boolean {
  e = skipParens(e);
  if (ts.isIdentifier(e) && cx.unwrappedVars.has(symbolOf(cx, e)!)) return false;
  if (ts.isPropertyAccessExpression(e) && cx.unwrappedFields.has(symbolOf(cx, e.name)!) && narrowedField(cx, e)) {
    return false;
  }
  if (isNarrowedOption(cx, e)) return false; // read through .unwrap(), see below
  return isNullable(declaredType(cx, e));
}

/**
 * An Option that TypeScript has proven isn't null here, without a pattern that unpacked it:
 *   while (x !== null) { use(x) }      x === null ? 0 : x + 1
 * The Rust variable is still an `Option`, so reading it prints `x.unwrap()` (emitRaw). That can't
 * panic: TypeScript's own check proved the value is there, as JavaScript would assume.
 * Writing to it (`x = null`) still targets the Option itself.
 */
export function isNarrowedOption(cx: Ctx, e: ts.Expression): boolean {
  e = skipParens(e);
  if (!ts.isIdentifier(e) && !(ts.isPropertyAccessExpression(e) && !e.questionDotToken)) return false;
  if (isAssignmentTarget(e)) return false;
  if (ts.isIdentifier(e) && cx.unwrappedVars.has(symbolOf(cx, e)!)) return false;
  if (ts.isPropertyAccessExpression(e) && narrowedField(cx, e)) return false;
  return isNullable(declaredType(cx, e)) && !isNullable(typeOf(cx, e));
}

/** `x` in `x = 1`, `x += 1`, `x++`: the place being written, not a value being read. */
function isAssignmentTarget(e: ts.Expression): boolean {
  let child: ts.Node = e;
  while (ts.isParenthesizedExpression(child.parent)) child = child.parent;
  const p = child.parent;
  return (isAssignment(p) && p.left === child) || ((ts.isPrefixUnaryExpression(p) || ts.isPostfixUnaryExpression(p)) && isIncrementOrDecrement(p));
}

/** True if the expression is a borrow (`&T` or `&mut T`) in the Rust code at this point. */
export function isBorrowed(cx: Ctx, e: ts.Expression): boolean {
  e = skipParens(e);
  if (e.kind === ts.SyntaxKind.ThisKeyword) return !cx.scope.ownThis; // `self` is `&self` unless owned
  if (ts.isIdentifier(e) && cx.borrowedVars.has(symbolOf(cx, e)!)) return true;
  if (ts.isPropertyAccessExpression(e) && narrowedField(cx, e)) return true; // bound by reference in a pattern
  if (isNarrowedOption(cx, e)) return !isCopyType(cx, declaredType(cx, e)); // read as x.as_ref().unwrap()
  if (ts.isStringLiteral(e)) return false;
  return isBorrowType(cx, declaredType(cx, e));
}

/** True if the text is already a `&str` (a literal, a `str`, a borrow, or a text constant). */
export function isBorrowedText(cx: Ctx, e: ts.Expression): boolean {
  e = skipParens(e);
  return ts.isStringLiteralLike(e) || rustMark(cx, declaredType(cx, e)) === "str" || isBorrowed(cx, e) || isTopConstant(cx, e);
}

/** A file-level constant (`pub const NAME: &'static str`). */
export function isTopConstant(cx: Ctx, e: ts.Expression): boolean {
  return ts.isIdentifier(e) && cx.topConsts.has(symbolOf(cx, e)!);
}

/**
 * The type the surrounding code expects here ("contextual type"): in `const n: u8 = (5)`,
 * the `5` is expected to be a `u8`. Parentheses are skipped, as TypeScript doesn't give
 * them a contextual type of their own.
 */
export function expectedType(cx: Ctx, e: ts.Expression): ts.Type | undefined {
  let p = e.parent;
  while (ts.isParenthesizedExpression(p)) {
    e = p;
    p = p.parent;
  }
  return cx.checker.getContextualType(e);
}
