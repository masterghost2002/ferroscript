/**
 * Printing loops: for-of, C-style for, while, do-while, break and continue.
 *
 *   for (const x of xs)              → for x in xs.iter()           (x is a &T borrow)
 *   for (const n of nums)            → for n in nums.iter().copied() (plain values are copied)
 *   for (const [k, v] of m.entries())→ for (k, v) in m.iter()
 *   for (let i = 0; i < n; i++)      → for i in 0..n
 *   for (let i = n; i >= 0; i--)     → for i in (0..=n).rev()
 *   while (true)                     → loop
 *   do { ... } while (c)             → loop { ...; if !(c) { break; } }
 *
 * A C-style `for` that isn't a simple counting loop becomes a `while` in its own block. If it
 * uses `continue`, the step (`i++`) must still run, so the body goes in a labelled block and
 * `continue` becomes `break 'step` out of it. Rust's labels start with a quote: `'step1`.
 */
import ts from "typescript";
import type { Ctx, BreakTarget, LoopFrame } from "../compiler/context.ts";
import { withScope } from "../compiler/context.ts";
import { fail } from "../compiler/diagnostics.ts";
import { FLOAT_TYPES } from "../types/prelude.ts";
import { numberKind } from "../types/number-kinds.ts";
import { elementType, isPlainValue, isTextType, rustMark, symbolOf, typeOf } from "../types/queries.ts";
import { contains, isAssignment, isIncrementOrDecrement, nameText, rootOf, skipParens, walk } from "../util/ast.ts";
import { snake } from "../util/names.ts";
import { addBorrowed } from "./calls.ts";
import { receiver } from "./coerce.ts";
import { nullCheck, whileUnwrapped } from "./conditionals.ts";
import { emitExpr, emitPattern, emitRaw } from "./expressions.ts";
import { emitCondition } from "./operators.ts";
import { changesVariable, emitBlock, emitStatementExpr, emitVariable } from "./statements.ts";

const K = ts.SyntaxKind;

/** Run `body` with one more loop (or switch) around it. */
export function inLoop<T>(cx: Ctx, target: BreakTarget, body: () => T): T {
  return withScope(cx, { ...cx.scope, loops: [...cx.scope.loops, target] }, body);
}

/** `outer: for (...)` → `'outer: for ...`. */
function loopLabel(n: ts.IterationStatement): string {
  return ts.isLabeledStatement(n.parent) ? `'${snake(n.parent.label.text)}: ` : "";
}

export function emitWhile(cx: Ctx, n: ts.WhileStatement, at: string): string {
  const condition = skipParens(n.expression);
  const check = nullCheck(condition);
  const body = () => inLoop(cx, {}, () => emitBlock(cx, n.statement));

  // while ((item = next()) !== null) → while let Some(item) = next()
  if (check && check.notNull && ts.isBinaryExpression(check.value) && isAssignment(check.value)) {
    const target = check.value.left as ts.Identifier;
    const symbol = symbolOf(cx, target)!;
    const mut = cx.mutated.has(symbol) && changesVariable(cx, n.statement, symbol) ? "mut " : "";
    return `${at}while let Some(${mut}${snake(target.text)}) = ${emitRaw(cx, check.value.right)} {\n${whileUnwrapped(cx, symbol, body)}}\n`;
  }
  const head = condition.kind === K.TrueKeyword ? "loop" : "while " + emitCondition(cx, condition);
  return `${at}${loopLabel(n)}${head} {\n${body()}}\n`;
}

export function emitDoWhile(cx: Ctx, n: ts.DoStatement, at: string): string {
  if (contains(n.statement, ts.isContinueStatement)) fail(n, "continue inside do/while isn't supported. Use while (true).");
  return `${at}${loopLabel(n)}loop {\n${inLoop(cx, {}, () => emitBlock(cx, n.statement))}if !(${emitCondition(cx, n.expression)}) { break; }\n}\n`;
}

export function emitBreakOrContinue(cx: Ctx, n: ts.BreakStatement | ts.ContinueStatement): string {
  const isBreak = ts.isBreakStatement(n);
  if (n.label) return `${isBreak ? "break" : "continue"} '${snake(n.label.text)};`;
  const loops = cx.scope.loops;
  if (isBreak && loops[loops.length - 1] === "switch") fail(n, "break is only allowed as the last line of a case.");
  const loop: LoopFrame = ([...loops].reverse().find((x) => x !== "switch") as LoopFrame | undefined) ?? {};
  if (isBreak) return `break${loop.breakLabel ? " " + loop.breakLabel : ""};`;
  return loop.continueLabel ? `break ${loop.continueLabel};` : "continue;";
}

export function emitForOf(cx: Ctx, n: ts.ForOfStatement, at: string): string {
  const declaration = (n.initializer as ts.VariableDeclarationList).declarations[0];
  const source = skipParens(n.expression);
  const sourceType = typeOf(cx, source);
  const isName = ts.isIdentifier(declaration.name);
  const symbol = isName ? symbolOf(cx, declaration.name) : undefined;
  const mut = symbol && cx.mutated.has(symbol) ? "mut " : "";
  const body = () => inLoop(cx, {}, () => emitBlock(cx, n.statement));
  const head = at + loopLabel(n);
  if (isTextType(cx, sourceType)) fail(source, "Use text.chars() to loop over text.");

  const method = ts.isCallExpression(source)
    ? ts.isPropertyAccessExpression(source.expression) ? source.expression.name.text : nameText(source.expression)
    : undefined;
  // Destructured items like [k, v] are borrows of the map/array's contents.
  const borrowDestructured = () => {
    for (const element of (declaration.name as ts.BindingPattern).elements) {
      if (ts.isBindingElement(element)) addBorrowed(cx, element.name);
    }
  };
  const calledOn = () => ((source as ts.CallExpression).expression as ts.PropertyAccessExpression).expression;

  if (method === "range") return `${head}for ${mut}${emitPattern(cx, declaration.name)} in ${emitRaw(cx, source)} {\n${body()}}\n`;
  if (method === "entries" && !isName) {
    borrowDestructured();
    return `${head}for ${emitPattern(cx, declaration.name)} in ${receiver(cx, calledOn())}.iter() {\n${body()}}\n`;
  }
  if (method === "chars") return `${head}for ${emitPattern(cx, declaration.name)} in ${receiver(cx, calledOn())}.chars() {\n${body()}}\n`;

  const itemType = elementType(cx, sourceType);
  if (!isName) {
    borrowDestructured();
    return `${head}for ${emitPattern(cx, declaration.name)} in ${receiver(cx, source)}.iter() {\n${body()}}\n`;
  }
  const name = snake((declaration.name as ts.Identifier).text);
  if (isPlainValue(cx, itemType!)) return `${head}for ${mut}${name} in ${receiver(cx, source)}.iter().copied() {\n${body()}}\n`;
  addBorrowed(cx, declaration.name); // the item is a &T (or &mut T) into the list
  return `${head}for ${name} in ${receiver(cx, source)}.${mut ? "iter_mut" : "iter"}() {\n${body()}}\n`;
}

export function emitFor(cx: Ctx, n: ts.ForStatement, at: string): string {
  return countingLoop(cx, n, at) ?? whileLoop(cx, n, at);
}

/** `for (let i = a; i < b; i++)` → `for i in a..b`, when the loop really is that simple. */
function countingLoop(cx: Ctx, n: ts.ForStatement, at: string): string | null {
  const list = n.initializer && ts.isVariableDeclarationList(n.initializer) ? n.initializer : undefined;
  const decl = list && list.declarations.length === 1 ? list.declarations[0] : undefined;
  const condition = n.condition && skipParens(n.condition);
  const step = n.incrementor && skipParens(n.incrementor);
  if (!decl || !decl.initializer || !condition || !ts.isBinaryExpression(condition) || !step) return null;

  const counter = symbolOf(cx, decl.name);
  const isCounter = (x: ts.Node) => ts.isIdentifier(x) && symbolOf(cx, x) === counter;
  const op = condition.operatorToken.kind;
  const bound = skipParens(condition.right);
  // The counter's number kind: written type, else its start value, else the bound it's compared to.
  const kind =
    (decl.type && (rustMark(cx, typeOf(cx, decl.type)) || "f64")) ||
    numberKind(cx, decl.initializer) ||
    (contains(condition.left, isCounter) && op !== K.GreaterThanEqualsToken && op !== K.GreaterThanToken && numberKind(cx, bound)) ||
    "i32";
  if (!decl.type) cx.counterKinds.set(counter!, kind);

  const stepSize =
    isIncrementOrDecrement(step) && isCounter(step.operand)
      ? step.operator === K.PlusPlusToken ? 1 : -1
      : ts.isBinaryExpression(step) && isCounter(step.left) && step.operatorToken.kind === K.PlusEqualsToken && ts.isNumericLiteral(step.right)
        ? Number(step.right.text)
        : 0;

  // A Rust range is computed once, so the bound must not change while looping.
  const boundIsStable =
    !contains(bound, ts.isCallExpression) &&
    namesIn(bound).every((q) =>
      q.kind === K.ThisKeyword
        ? !changesThis(n.statement)
        : (ts.isPropertyAccessExpression(q.parent) && q.parent.name === q) || !changesVariable(cx, n.statement, symbolOf(cx, q)),
    );
  if (!isCounter(skipParens(condition.left)) || !boundIsStable || changesVariable(cx, n.statement, counter) || FLOAT_TYPES.has(kind) || !stepSize) {
    return null;
  }

  const from = emitExpr(cx, decl.initializer, kind);
  const to = emitExpr(cx, bound, kind);
  const simple = (code: string, x: ts.Expression) => {
    const inner = skipParens(x);
    return ts.isNumericLiteral(inner) || ts.isIdentifier(inner) || ts.isPropertyAccessExpression(inner) ? code : `(${code})`;
  };
  let range: string | null = null;
  if (stepSize > 0 && op === K.LessThanToken) range = `${simple(from, decl.initializer)}..${simple(to, bound)}`;
  if (stepSize > 0 && op === K.LessThanEqualsToken) range = `${simple(from, decl.initializer)}..=${simple(to, bound)}`;
  if (range && stepSize > 1) range = `(${range}).step_by(${stepSize})`;
  if (stepSize === -1 && op === K.GreaterThanEqualsToken) range = `(${simple(to, bound)}..=${simple(from, decl.initializer)}).rev()`;
  if (stepSize === -1 && op === K.GreaterThanToken) range = `(${simple(to, bound)} + 1..=${simple(from, decl.initializer)}).rev()`;
  if (!range) return null;
  return `${at}${loopLabel(n)}for ${snake((decl.name as ts.Identifier).text)} in ${range} {\n${inLoop(cx, {}, () => emitBlock(cx, n.statement))}}\n`;
}

/** Every identifier (and `this`) inside an expression. */
function namesIn(x: ts.Node): ts.Node[] {
  const found: ts.Node[] = [];
  walk(x, (q) => {
    if (ts.isIdentifier(q) || q.kind === K.ThisKeyword) found.push(q);
  });
  return found;
}

/** True if the loop body assigns to `this.something` or calls a method on `this`. */
function changesThis(body: ts.Node): boolean {
  return contains(
    body,
    (z) =>
      (isAssignment(z) && rootOf(z.left).kind === K.ThisKeyword) ||
      (ts.isCallExpression(z) && ts.isPropertyAccessExpression(z.expression) && rootOf(z.expression.expression).kind === K.ThisKeyword),
  );
}

/** Any other C-style for → `{ init; while cond { body; step; } }`. */
function whileLoop(cx: Ctx, n: ts.ForStatement, at: string): string {
  const condition = n.condition && skipParens(n.condition);
  const step = n.incrementor && skipParens(n.incrementor);
  const hasContinue = contains(n.statement, ts.isContinueStatement);
  const id = ++cx.labelCount;
  const frame: LoopFrame = hasContinue ? { breakLabel: `'loop${id}`, continueLabel: `'step${id}` } : {};

  let init = "";
  if (n.initializer && ts.isVariableDeclarationList(n.initializer)) {
    for (const d of n.initializer.declarations) {
      const kind = cx.counterKinds.get(symbolOf(cx, d.name)!);
      init += at + (kind && !d.type ? `let mut ${snake((d.name as ts.Identifier).text)}: ${kind} = ${emitExpr(cx, d.initializer!, kind)};` : emitVariable(cx, d)) + "\n";
    }
  } else if (n.initializer) {
    init = at + emitStatementExpr(cx, n.initializer) + ";\n";
  }

  const body = inLoop(cx, frame, () => emitBlock(cx, n.statement));
  const label = hasContinue ? `'loop${id}: ` : loopLabel(n);
  const head = condition ? "while " + emitCondition(cx, condition) : "loop";
  const inner = hasContinue ? `'step${id}: {\n${body}}\n` : body;
  const stepCode = step ? at + emitStatementExpr(cx, step) + ";\n" : "";
  return `${at}{\n${init}${at}${label}${head} {\n${inner}${stepCode}}\n}\n`;
}
