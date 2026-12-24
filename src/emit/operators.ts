/**
 * Printing operators: `a + b`, `a === b`, `a && b`, `x ?? y`, `2 ** 10`.
 *
 * Most look the same in Rust. The differences:
 * - `===`/`!==` become `==`/`!=`. Comparing with null becomes `.is_none()`/`.is_some()`.
 *   Comparing a tagged union's tag (`shape.kind === "circle"`) becomes `matches!(...)`.
 * - `&&`/`||` only work on booleans (no "truthy" values in Rust).
 * - `x ?? y` becomes `x.unwrap_or(y)`, or `x.or(y)` when y may be empty too.
 * - `+` on text becomes `format!(...)`.
 * - `**` becomes `.pow()` / `.powf()`.
 * - `a + b` on the user's types stays `a + b`; classes.ts prints the `impl Add` behind it.
 * - Both sides of arithmetic must be the same number kind, so literals take the kind of the
 *   other side (see types/number-kinds.ts).
 */
import ts from "typescript";
import type { Ctx } from "../compiler/context.ts";
import { fail } from "../compiler/diagnostics.ts";
import { FLOAT_TYPES } from "../types/prelude.ts";
import { ARITHMETIC_OPERATORS, BIT_OPERATORS, numberKind, numberLiteral, sharedNumberKind } from "../types/number-kinds.ts";
import {
  isBoolType, isBorrowType, isNullable, isPlainValue, isTextType, literalEnumOf, nonNull, rustMark, typeOf, variantOf,
} from "../types/queries.ts";
import { operatorCall, type OperatorCall } from "../types/operator-methods.ts";
import { isAssignment, isNullLiteral, skipParens } from "../util/ast.ts";
import { pascal } from "../util/names.ts";
import { rustString } from "../util/rust-text.ts";
import type { Variant } from "../analysis/declarations.ts";
import { coerce, optionReceiver, parenthesize } from "./coerce.ts";
import { emitExpr, emitRaw } from "./expressions.ts";
import { formatArgs } from "./format.ts";
import { declaredType, isBorrowed, isOptional } from "./value-state.ts";

const K = ts.SyntaxKind;
const EQUALITY = new Set<ts.SyntaxKind>([K.EqualsEqualsEqualsToken, K.EqualsEqualsToken, K.ExclamationEqualsEqualsToken, K.ExclamationEqualsToken]);
const COMPARISON = new Set<ts.SyntaxKind>([K.LessThanToken, K.GreaterThanToken, K.LessThanEqualsToken, K.GreaterThanEqualsToken]);
const LOGICAL = new Set<ts.SyntaxKind>([K.AmpersandAmpersandToken, K.BarBarToken]);

export function emitBinary(cx: Ctx, e: ts.BinaryExpression, want: string | null | undefined): string {
  const op = e.operatorToken.kind;
  const left = skipParens(e.left);
  const right = skipParens(e.right);
  const opText = ts.tokenToString(op)!;

  if (isAssignment(e)) fail(e, "Rust can't use an assignment as a value. Put it on its own line.");
  if (LOGICAL.has(op)) return logical(cx, e, left, right, opText);
  if (op === K.QuestionQuestionToken) return nullishDefault(cx, left, right, want);
  if (EQUALITY.has(op)) return equality(cx, e, left, right);

  const call = operatorCall(cx.checker, e);
  if (call) return userOperator(cx, call, left, right, opText);

  if (op === K.PlusToken && (isTextType(cx, typeOf(cx, left)) || isTextType(cx, typeOf(cx, right)))) {
    // "a" + b + "c" → format!("a{}c", b): flatten the chain of + into one template
    const pieces: ts.Expression[] = [];
    const flatten = (x: ts.Expression): void => {
      x = skipParens(x);
      if (ts.isBinaryExpression(x) && x.operatorToken.kind === K.PlusToken && isTextType(cx, typeOf(cx, x))) {
        flatten(x.left);
        flatten(x.right);
      } else {
        pieces.push(x);
      }
    };
    flatten(e);
    return `format!(${formatArgs(cx, pieces, "")})`;
  }

  const kind = sharedNumberKind(cx, left, right) || want || (BIT_OPERATORS.has(op) ? "i32" : "f64");
  if (op === K.AsteriskAsteriskToken) return emitPower(cx, left, right, kind);
  if (ARITHMETIC_OPERATORS.has(op) || COMPARISON.has(op)) {
    return `${operand(cx, left, kind)} ${opText} ${operand(cx, right, kind)}`;
  }
  fail(e, `The ${opText} operator isn't supported.`);
}

/**
 * `a + b` where a's class has `add(rhs)`. Rust's `Add` takes both sides by value, so like a
 * function call it gives them away (unless they're Copy); a borrowed left side needs clone().
 */
function userOperator(cx: Ctx, call: OperatorCall, left: ts.Expression, right: ts.Expression, opText: string): string {
  const owner = cx.checker.getTypeAtLocation(call.method.parent);
  const rhs = typeOf(cx, call.method.parameters[0]);
  return `${parenthesize(left, coerce(cx, left, owner))} ${opText} ${parenthesize(right, coerce(cx, right, rhs))}`;
}

/** `a && b`, `a || b`. Mixed `&&`/`||` keep their brackets, since Rust warns about them. */
function logical(cx: Ctx, e: ts.BinaryExpression, left: ts.Expression, right: ts.Expression, opText: string): string {
  const op = e.operatorToken.kind;
  if (!isBoolType(cx, typeOf(cx, left)) || !isBoolType(cx, typeOf(cx, right))) {
    fail(e, `${opText} only works on true/false in Rust. For a default value use ??`);
  }
  const side = (x: ts.Expression) =>
    ts.isBinaryExpression(x) && x.operatorToken.kind !== op && LOGICAL.has(x.operatorToken.kind)
      ? `(${emitCondition(cx, x)})`
      : emitCondition(cx, x);
  return `${side(left)} ${opText} ${side(right)}`;
}

/**
 * `x ?? fallback` → `x.unwrap_or(fallback)`; `unwrap_or_else(|| ...)` when the fallback does work.
 * The fallback fits x's *declared* type: after `let x: Option<i32> = null`, TS narrows x to
 * `null`, but the Rust variable is still an `Option<i32>`.
 */
function nullishDefault(cx: Ctx, left: ts.Expression, right: ts.Expression, want: string | null | undefined): string {
  const option = optionReceiver(cx, left);
  // a ?? b where b may be empty too: keep the first one that's there, still an Option.
  if (isNullable(declaredType(cx, right))) {
    const other = optionReceiver(cx, right);
    return ts.isIdentifier(right) || ts.isPropertyAccessExpression(right) ? `${option}.or(${other})` : `${option}.or_else(|| ${other})`;
  }
  const valueType = nonNull(cx, declaredType(cx, left));
  const fallback = coerce(cx, right, valueType);
  if (ts.isNumericLiteral(right)) {
    const kind = rustMark(cx, valueType) || numberKind(cx, left) || want || "f64";
    return `${option}.unwrap_or(${numberLiteral(right.text, kind)})`;
  }
  if (right.kind === K.TrueKeyword || right.kind === K.FalseKeyword) return `${option}.unwrap_or(${fallback})`;
  return `${option}.unwrap_or_else(|| ${fallback})`;
}

/** `===`, `==`, `!==`, `!=`. */
function equality(cx: Ctx, e: ts.BinaryExpression, left: ts.Expression, right: ts.Expression): string {
  const op = e.operatorToken.kind;
  const negated = op === K.ExclamationEqualsEqualsToken || op === K.ExclamationEqualsToken;
  const eq = negated ? "!=" : "==";

  // x === null → x.is_none()
  if (isNullLiteral(right) || isNullLiteral(left)) {
    return `${optionReceiver(cx, isNullLiteral(right) ? left : right)}.${negated ? "is_some" : "is_none"}()`;
  }
  // shape.kind === "circle" → matches!(shape, Shape::Circle { .. })
  const tag = tagTest(cx, left, right);
  if (tag) return `${negated ? "!" : ""}matches!(${emitRaw(cx, tag.subject)}, ${tag.path} { .. })`;

  // Comparing with a string literal: an enum variant, a char, or text.
  for (const [a, b] of [[left, right], [right, left]]) {
    if (!ts.isStringLiteralLike(b)) continue;
    const literalEnum = literalEnumOf(cx, declaredType(cx, a));
    if (literalEnum) return `${emitExpr(cx, a)} ${eq} ${literalEnum.name}::${pascal(b.text)}`;
    if (rustMark(cx, declaredType(cx, a)) === "char") return `${emitExpr(cx, a)} ${eq} ${emitExpr(cx, b, "char")}`;
    const deref = isBorrowed(cx, a) && !isBorrowType(cx, declaredType(cx, a)) ? "*" : "";
    return `${deref}${emitRaw(cx, a)} ${eq} ${rustString(b.text)}`;
  }

  // Bigger values (structs, text, lists): compare through borrows by adding `*` to one side.
  const bothBorrowedText =
    isTextType(cx, typeOf(cx, left)) && isBorrowType(cx, declaredType(cx, left)) && isBorrowType(cx, declaredType(cx, right));
  if (!isPlainValue(cx, typeOf(cx, left)) && !bothBorrowedText) {
    if (isOptional(cx, left) !== isOptional(cx, right)) {
      return isOptional(cx, left)
        ? `${emitRaw(cx, left)} ${eq} Some(${emitExpr(cx, right)})`
        : `Some(${emitExpr(cx, left)}) ${eq} ${emitRaw(cx, right)}`;
    }
    const leftBorrowed = isBorrowed(cx, left);
    const rightBorrowed = isBorrowed(cx, right);
    return `${leftBorrowed && !rightBorrowed ? "*" : ""}${emitRaw(cx, left)} ${eq} ${rightBorrowed && !leftBorrowed ? "*" : ""}${emitRaw(cx, right)}`;
  }

  // Plain values: an Option on one side compares against Some(value).
  if (isOptional(cx, left) !== isOptional(cx, right)) {
    const kind = numberKind(cx, left) || numberKind(cx, right);
    return isOptional(cx, left)
      ? `${emitRaw(cx, left)} ${eq} Some(${emitExpr(cx, right, kind)})`
      : `Some(${emitExpr(cx, left, kind)}) ${eq} ${emitRaw(cx, right)}`;
  }
  const kind = sharedNumberKind(cx, left, right);
  return `${operand(cx, left, kind)} ${eq} ${operand(cx, right, kind)}`;
}

/** `base ** exp`: integers use `.pow(u32)`, floats `.powf(f64)`. A literal base needs a typed suffix: `2_i32`. */
export function emitPower(cx: Ctx, base: ts.Expression, exponent: ts.Expression, kind: string): string {
  const printed = parenthesize(base, emitExpr(cx, base, kind));
  const typedBase = ts.isNumericLiteral(skipParens(base)) ? `${printed}_${kind}`.replace("._", "_") : printed;
  if (FLOAT_TYPES.has(kind)) return `${typedBase}.powf(${emitExpr(cx, exponent, kind)})`;
  const literal = skipParens(exponent);
  const power = ts.isNumericLiteral(literal) ? literal.text : `(${emitExpr(cx, exponent)}) as u32`;
  return `${typedBase}.pow(${power})`;
}

/**
 * One side of a binary operator, with brackets only where Rust and TypeScript could read it
 * differently. The user's own brackets are kept; nested arithmetic needs none (same
 * precedence rules), except under the bit operators, whose precedence differs in Rust.
 */
function operand(cx: Ctx, x: ts.Expression, kind: string | null): string {
  const userBrackets = ts.isParenthesizedExpression(x.parent);
  const code = emitExpr(cx, x, kind);
  const parentOp = ts.isBinaryExpression(x.parent) ? x.parent.operatorToken.kind : undefined;
  const sameFamily =
    ts.isBinaryExpression(x) &&
    ARITHMETIC_OPERATORS.has(x.operatorToken.kind) &&
    parentOp !== undefined &&
    ARITHMETIC_OPERATORS.has(parentOp) &&
    !BIT_OPERATORS.has(parentOp);
  const needs = (ts.isBinaryExpression(x) && (userBrackets || !sameFamily)) || ts.isConditionalExpression(x);
  return needs ? `(${code})` : code;
}

export interface TagTest {
  /** The object whose tag is compared: `shape` in `shape.kind === "circle"`. */
  subject: ts.Expression;
  variant: Variant;
  /** `Shape::Circle` */
  path: string;
}

/** Recognise `obj.tag === "value"` on a tagged union, in either order. */
export function tagTest(cx: Ctx, left: ts.Expression, right: ts.Expression): TagTest | null {
  if (ts.isStringLiteralLike(left)) [left, right] = [right, left];
  if (!ts.isPropertyAccessExpression(left) || !ts.isStringLiteralLike(right)) return null;
  const someVariant = variantOf(cx, declaredType(cx, left.expression));
  if (!someVariant || someVariant.owner.tag !== left.name.text) return null;
  const value = right.text;
  const variant = someVariant.owner.variants.find((v) => v.value === value);
  return variant ? { subject: left.expression, variant, path: `${someVariant.owner.name}::${variant.rust}` } : null;
}

/** A condition (`if`, `while`, `!`, `&&`): Rust only accepts true/false, never "truthy" values. */
export function emitCondition(cx: Ctx, e: ts.Expression): string {
  const x = skipParens(e);
  const t = typeOf(cx, x);
  if (!isBoolType(cx, t) || isNullable(t)) { // `boolean | null` is an Option<bool> in Rust, not a bool
    fail(x, `Rust conditions must be true/false. Write the check out, like ${x.getText(cx.file)} ${isOptional(cx, x) ? "!== null" : "!== 0"}.`);
  }
  return emitExpr(cx, x);
}
