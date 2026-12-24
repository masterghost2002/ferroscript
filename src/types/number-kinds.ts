/**
 * Which Rust number type is this expression: i32, usize, f64...?
 *
 * TypeScript has one `number`; Rust has many, and it never mixes them silently (`i32 + f64` is an
 * error). The prelude's marks (`i32 = number & { __rs?: "i32" }`) tell us the kind when a type
 * was written down. When it wasn't, we follow the value back to where it came from:
 *   const n = xs[0]          → the array's item kind
 *   for (const v of range(0, 10))   → the range's kind
 *   a + b                    → whichever side knows its kind
 *
 * A bare literal like `2` returns null: it has no kind of its own, and takes the kind of
 * whatever it meets (in `x * 2`, the 2 becomes an i32 when x is one). Anything we can't work
 * out is "f64", because plain `number` means f64.
 */
import ts from "typescript";
import type { Ctx } from "../compiler/context.ts";
import { FLOAT_TYPES } from "./prelude.ts";
import { declarationOf, elementType, isArrayType, isNumberType, rustMark, symbolOf, typeOf } from "./queries.ts";
import { skipParens } from "../util/ast.ts";

const K = ts.SyntaxKind;

/** Operators that combine two numbers into a number of the same kind. */
export const ARITHMETIC_OPERATORS = new Set<ts.SyntaxKind>([
  K.PlusToken, K.MinusToken, K.AsteriskToken, K.SlashToken, K.PercentToken, K.AsteriskAsteriskToken,
  K.AmpersandToken, K.BarToken, K.CaretToken, K.LessThanLessThanToken, K.GreaterThanGreaterThanToken,
]);

/** Bit operators only make sense on whole numbers, so their default kind is i32. */
export const BIT_OPERATORS = new Set<ts.SyntaxKind>([
  K.AmpersandToken, K.BarToken, K.CaretToken, K.LessThanLessThanToken, K.GreaterThanGreaterThanToken,
]);

/** The number kind of an expression, or null for a bare literal that adapts to its neighbours. */
export function numberKind(cx: Ctx, e: ts.Expression): string | null {
  e = skipParens(e);
  if (ts.isNumericLiteral(e)) return null;
  if (ts.isPrefixUnaryExpression(e)) return numberKind(cx, e.operand); // -x
  if (ts.isAsExpression(e)) return rustMark(cx, typeOf(cx, e.type)) || "f64"; // x as u8
  if (ts.isNonNullExpression(e)) return numberKind(cx, e.expression); // x!
  if (ts.isConditionalExpression(e)) return numberKind(cx, e.whenTrue) || numberKind(cx, e.whenFalse);
  if (ts.isBinaryExpression(e)) {
    const op = e.operatorToken.kind;
    if (ARITHMETIC_OPERATORS.has(op) || op === K.QuestionQuestionToken) {
      return numberKind(cx, e.left) || numberKind(cx, e.right) || (BIT_OPERATORS.has(op) ? "i32" : null);
    }
    return "f64";
  }

  // The type says it: `const n: u8 = ...`, a parameter `count: usize`, ...
  const own = rustMark(cx, typeOf(cx, e));
  if (own && own !== "str") return own;

  if (ts.isIdentifier(e)) return variableKind(cx, e);
  if (ts.isElementAccessExpression(e)) return elementKind(cx, e.expression); // xs[i]
  if (ts.isCallExpression(e) && ts.isPropertyAccessExpression(e.expression)) {
    const receiver = e.expression.expression;
    const method = e.expression.name.text;
    if (ts.isIdentifier(receiver) && receiver.text === "Math" && /abs|min|max|pow/.test(method)) {
      return e.arguments.map((a) => numberKind(cx, a)).find(Boolean) || null;
    }
    if (method === "reduce") {
      return numberKind(cx, e.arguments[1]) || rustMark(cx, cx.checker.getContextualType(e)) || elementKind(cx, receiver);
    }
    if (isArrayType(cx, typeOf(cx, receiver)) && /^(pop|shift|remove|get|first|last|find)$/.test(method)) {
      return elementKind(cx, receiver);
    }
  }
  return "f64";
}

/** A variable without a written type: look at where its value came from. */
function variableKind(cx: Ctx, e: ts.Identifier): string {
  const symbol = symbolOf(cx, e);
  const decl = symbol?.valueDeclaration;
  const counter = symbol && cx.counterKinds.get(symbol);
  if (counter) return counter;

  if (decl && ts.isVariableDeclaration(decl) && !decl.type) {
    const owner = decl.parent.parent;
    if (ts.isForOfStatement(owner)) return elementKind(cx, owner.expression); // for (const v of xs)
    if (decl.initializer) return numberKind(cx, decl.initializer) || "f64"; // const v = 3 * k
  }

  // A callback parameter: `xs.map(v => v * 2)` gets the array's item kind,
  // and the first parameter of `reduce` (the running total) gets the result's kind.
  if (decl && ts.isParameter(decl) && !decl.type && ts.isArrowFunction(decl.parent)) {
    const call = decl.parent.parent;
    const index = decl.parent.parameters.indexOf(decl);
    if (
      ts.isCallExpression(call) &&
      ts.isPropertyAccessExpression(call.expression) &&
      isArrayType(cx, typeOf(cx, call.expression.expression))
    ) {
      return call.expression.name.text === "reduce" && index === 0
        ? numberKind(cx, call) || "f64"
        : elementKind(cx, call.expression.expression);
    }
  }
  return "f64";
}

/** The number kind of the items in an array expression. */
export function elementKind(cx: Ctx, e: ts.Expression): string {
  e = skipParens(e);
  const item = elementType(cx, typeOf(cx, e));
  const marked = item && rustMark(cx, item);
  if (marked) return marked;

  if (ts.isArrayLiteralExpression(e)) {
    // [1, x, 3]: the first element that knows its kind decides
    const kinds = e.elements.map((x) => (ts.isSpreadElement(x) ? elementKind(cx, x.expression) : numberKind(cx, x)));
    return kinds.find(Boolean) || "f64";
  }
  if (ts.isIdentifier(e)) {
    const decl = declarationOf(cx, e);
    if (decl && ts.isVariableDeclaration(decl) && !decl.type && decl.initializer) return elementKind(cx, decl.initializer);
  }
  if (ts.isCallExpression(e)) {
    if (ts.isIdentifier(e.expression) && e.expression.text === "range") {
      return e.arguments.map((a) => numberKind(cx, a)).find(Boolean) || "i32";
    }
    if (ts.isPropertyAccessExpression(e.expression)) {
      const method = e.expression.name.text;
      const callback = e.arguments[0];
      if (method === "map" && ts.isArrowFunction(callback) && !ts.isBlock(callback.body)) {
        return numberKind(cx, callback.body) || "f64";
      }
      if (/filter|slice|concat/.test(method)) return elementKind(cx, e.expression.expression);
    }
  }
  return "f64";
}

/**
 * A number literal written for a kind: Rust float literals need a dot (`2` → `2.0`),
 * and hex/octal/binary floats don't exist (`0x10` → `16.0`).
 */
export function numberLiteral(text: string, kind: string | null | undefined): string {
  if (!kind || !FLOAT_TYPES.has(kind)) return text;
  if (/^0[xob]/i.test(text)) text = String(Number(text));
  return /[.e]/i.test(text) ? text.replace(/^\./, "0.").replace(/\.$/, ".0") : text + ".0";
}

/** The kind both sides of a binary operation share, when both are numbers. */
export function sharedNumberKind(cx: Ctx, left: ts.Expression, right: ts.Expression): string | null {
  const numbers = isNumberType(cx, typeOf(cx, left)) && isNumberType(cx, typeOf(cx, right));
  return numbers ? numberKind(cx, left) || numberKind(cx, right) : null;
}
