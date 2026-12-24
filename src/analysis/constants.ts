/**
 * Pass 4: file-level constants.
 *
 * `const LIMIT: i32 = 3;` at the top of a file is a fixed value, so in Rust it becomes a
 * `const` item outside `main` (`pub const LIMIT: i32 = 3;`), usable from every function.
 * That only works when the value is known while compiling: literals, operators, and other
 * such constants. Anything else (`const xs = [1, 2]`) stays an ordinary variable in `main`.
 */
import ts from "typescript";
import type { Ctx } from "../compiler/context.ts";
import { literalEnumOf, symbolOf, typeOf } from "../types/queries.ts";
import { contains } from "../util/ast.ts";
import { constName } from "../util/names.ts";

/** Fills `cx.topConsts`: symbol → Rust constant name. */
export function findTopConstants(cx: Ctx): void {
  for (const statement of cx.files.flatMap((f) => f.statements)) {
    if (!ts.isVariableStatement(statement) || !(statement.declarationList.flags & ts.NodeFlags.Const)) continue;
    for (const d of statement.declarationList.declarations) {
      if (!d.initializer || !ts.isIdentifier(d.name)) continue;
      if (!isCompileTimeValue(cx, d.initializer) || literalEnumOf(cx, typeOf(cx, d))) continue;
      const symbol = symbolOf(cx, d.name);
      // `r#type` isn't a valid constant name, but `TYPE` is.
      if (symbol) cx.topConsts.set(symbol, constName(d.name.text).replace("R#", ""));
    }
  }
}

/** Only literals, operators, and earlier constants. */
function isCompileTimeValue(cx: Ctx, expression: ts.Expression): boolean {
  return !contains(expression, (x) => {
    const allowed =
      ts.isNumericLiteral(x) ||
      ts.isStringLiteralLike(x) ||
      ts.isBinaryExpression(x) ||
      ts.isPrefixUnaryExpression(x) ||
      ts.isParenthesizedExpression(x) ||
      (ts.isToken(x) && !ts.isIdentifier(x)) ||
      (ts.isIdentifier(x) && cx.topConsts.has(symbolOf(cx, x)!));
    return !allowed;
  });
}
