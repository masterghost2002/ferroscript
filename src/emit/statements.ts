/**
 * Printing statements: the dispatcher, variables, assignments, return and throw.
 *
 * Control flow lives in its own modules: conditionals.ts (if), loops.ts (for, while, do,
 * break/continue) and switch.ts. Declarations go to functions.ts, classes.ts and type-decls.ts.
 *
 * Error recovery happens here. emitStatement() catches a CompileError from anything below
 * it, records the problem, prints nothing for that statement, and lets the caller move on.
 * That's why one run can report several mistakes instead of stopping at the first one.
 */
import ts from "typescript";
import { positionOf, type Ctx } from "../compiler/context.ts";
import { CompileError, fail, internalErrorMessage } from "../compiler/diagnostics.ts";
import { operatorCall } from "../types/operator-methods.ts";
import { MUTATING_METHODS } from "../types/prelude.ts";
import { numberKind, numberLiteral } from "../types/number-kinds.ts";
import {
  declarationOf, hasMarker, isBorrowType, isNullable, isNumberType, isPlainValue, isPreludeType, isTextType, literalEnumOf,
  rustMark, symbolOf, typeArguments, typeOf,
} from "../types/queries.ts";
import { contains, enclosingFunction, isAssignment, isIncrementOrDecrement, rootOf, skipParens, syntaxKindName } from "../util/ast.ts";
import { addBorrowed } from "./calls.ts";
import { emitClass } from "./classes.ts";
import { coerce, ownedText, borrowedText } from "./coerce.ts";
import { emitIf } from "./conditionals.ts";
import { emitExpr, emitPattern, emitRaw, rawRustCode } from "./expressions.ts";
import { displayValue } from "./format.ts";
import { emitFunction } from "./functions.ts";
import { lineMarker } from "./layout.ts";
import { emitBreakOrContinue, emitDoWhile, emitFor, emitForOf, emitWhile } from "./loops.ts";
import { rustType } from "./rust-types.ts";
import { emitSwitch } from "./switch.ts";
import { emitTypeDeclaration } from "./type-decls.ts";
import { declaredType, isBorrowed, isOptional } from "./value-state.ts";

const K = ts.SyntaxKind;

/** Print one statement. `isLast` marks the last statement of a function body (for implicit return). */
export function emitStatement(cx: Ctx, n: ts.Statement, isLast = false): string {
  try {
    return statement(cx, n, isLast);
  } catch (error) {
    const at = error instanceof CompileError ? error.node : n;
    const msg = error instanceof CompileError ? error.message : internalErrorMessage(error);
    cx.errors.push({ ...positionOf(cx, at), msg });
    return "";
  }
}

/** The statements of a function body. The last one may become the function's value. */
export function emitBody(cx: Ctx, body: ts.Block): string {
  const isFunctionBody = ts.isFunctionLike(body.parent) || body.parent === cx.file;
  return body.statements.map((s, i) => emitStatement(cx, s, i === body.statements.length - 1 && isFunctionBody)).join("");
}

/** The body of an `if`/loop: a block's statements, or a single statement. */
export function emitBlock(cx: Ctx, s: ts.Statement): string {
  return ts.isBlock(s) ? s.statements.map((x) => emitStatement(cx, x)).join("") : emitStatement(cx, s);
}

function statement(cx: Ctx, n: ts.Statement, isLast: boolean): string {
  const at = lineMarker(cx, n);
  if (ts.isVariableStatement(n)) return n.declarationList.declarations.map((d) => at + emitVariable(cx, d) + "\n").join("");
  if (ts.isExpressionStatement(n)) {
    const code = emitStatementExpr(cx, n.expression);
    // rust`...` ending in `;` or `}` is already a complete statement
    const complete = ts.isTaggedTemplateExpression(n.expression) && /[;}]\s*$/.test(rawRustCode(cx, n.expression));
    return at + code + (complete ? "" : ";") + "\n";
  }
  if (ts.isReturnStatement(n)) return at + returnStatement(cx, n, isLast) + "\n";
  if (ts.isThrowStatement(n)) return at + throwStatement(cx, n) + "\n";
  if (ts.isIfStatement(n)) return at + emitIf(cx, n) + "\n";
  if (ts.isWhileStatement(n)) return emitWhile(cx, n, at);
  if (ts.isDoStatement(n)) return emitDoWhile(cx, n, at);
  if (ts.isForOfStatement(n)) return emitForOf(cx, n, at);
  if (ts.isForStatement(n)) return emitFor(cx, n, at);
  if (ts.isSwitchStatement(n)) return at + emitSwitch(cx, n) + "\n";
  if (ts.isBlock(n)) return `${at}{\n${emitBlock(cx, n)}}\n`;
  if (ts.isLabeledStatement(n)) return statement(cx, n.statement, false); // the loop reads its label from its parent
  if (ts.isBreakStatement(n) || ts.isContinueStatement(n)) return at + emitBreakOrContinue(cx, n) + "\n";
  if (ts.isFunctionDeclaration(n)) return emitFunction(cx, n);
  if (ts.isClassDeclaration(n)) return emitClass(cx, n);
  if (ts.isInterfaceDeclaration(n) || ts.isTypeAliasDeclaration(n) || ts.isEnumDeclaration(n)) return emitTypeDeclaration(cx, n);
  if (ts.isEmptyStatement(n)) return "";
  if (ts.isTryStatement(n)) fail(n, "Rust has no try/catch. Return a Result, then use Try(...) or match(...).");
  fail(n, `This isn't supported yet: ${syntaxKindName(n.kind)}.`);
}

/** `return x`. The last statement of a body drops the `return` keyword: Rust returns the last value. */
function returnStatement(cx: Ctx, n: ts.ReturnStatement, isLast: boolean): string {
  const fn = cx.scope.fn;
  const returnType = fn
    ? fn.type
      ? typeOf(cx, fn.type)
      : cx.checker.getReturnTypeOfSignature(cx.checker.getSignatureFromDeclaration(fn)!)
    : undefined;
  let value = n.expression ? coerce(cx, n.expression, returnType) : "";
  if (value.startsWith("match ") && !isLast) value = `(${value})`;
  return isLast && value ? value : `return${value ? " " + value : ""};`;
}

/**
 * `throw e` → `return Err(e)` in a function returning Result, else a `panic!`.
 * We ask the checker for the return type, so aliases like `type Checked<T> = Result<T, string>` count.
 */
function throwStatement(cx: Ctx, n: ts.ThrowStatement): string {
  let error = skipParens(n.expression);
  if (ts.isNewExpression(error) && error.expression.getText(cx.file) === "Error") error = skipParens(error.arguments![0]); // new Error(msg) → msg
  const returnType = functionReturnType(cx);
  const resolved = returnType && typeOf(cx, returnType);
  if (resolved && isPreludeType(cx, resolved, "Result")) {
    return `return Err(${coerce(cx, error, typeArguments(cx, resolved)[1])});`;
  }
  return `panic!("{}", ${displayValue(cx, error)});`;
}

/** The written return type of the function we're in (arrow functions without one look further out). */
export function functionReturnType(cx: Ctx): ts.TypeNode | undefined {
  let fn: ts.SignatureDeclaration | null = cx.scope.fn;
  while (fn && ts.isArrowFunction(fn) && !fn.type) fn = enclosingFunction(fn);
  return fn?.type;
}

/** An expression used as a statement: assignments and `++` are statements in Rust, not values. */
export function emitStatementExpr(cx: Ctx, e: ts.Expression): string {
  e = skipParens(e);
  if (isAssignment(e)) return assignment(cx, e);
  if (isIncrementOrDecrement(e)) {
    const deref = isBorrowed(cx, e.operand) ? "*" : "";
    const op = e.operator === K.PlusPlusToken ? "+=" : "-=";
    return `${deref}${emitRaw(cx, e.operand)} ${op} ${numberLiteral("1", numberKind(cx, e.operand))}`; // x++ → x += 1
  }
  return emitExpr(cx, e);
}

function assignment(cx: Ctx, e: ts.AssignmentExpression<ts.AssignmentOperatorToken>): string {
  const left = skipParens(e.left);
  const op = e.operatorToken.kind;
  const opText = ts.tokenToString(op)!;
  if (!ts.isIdentifier(left) && !ts.isPropertyAccessExpression(left) && !ts.isElementAccessExpression(left)) fail(left, "Can't assign to this.");
  let target = emitRaw(cx, left);
  // Writing through a borrow needs `*`, except when the variable itself is re-pointed to another borrow.
  const symbol = ts.isIdentifier(left) ? symbolOf(cx, left) : undefined;
  const rebindsBorrow = !!symbol && cx.mutated.has(symbol) && hasMarker(cx, cx.checker.getTypeOfSymbol(symbol), "__ref");
  if (isBorrowed(cx, left) && !rebindsBorrow) target = "*" + target;

  if (op === K.EqualsToken) {
    const leftType = declaredType(cx, left);
    let value: string;
    if (isNumberType(cx, leftType) && !isNullable(leftType)) value = emitExpr(cx, e.right, numberKind(cx, left));
    else if (isBorrowType(cx, leftType) && hasMarker(cx, leftType, "__mut")) value = emitExpr(cx, e.right);
    else value = coerce(cx, e.right, leftType);
    return `${target} = ${value}`;
  }
  if (op === K.PlusEqualsToken && isTextType(cx, typeOf(cx, left))) {
    // text += x → text.push_str(...)
    const right = skipParens(e.right);
    const rightType = typeOf(cx, right);
    if (isNumberType(cx, rightType) || rustMark(cx, rightType) === "char") return `${emitRaw(cx, left)}.push_str(&${emitExpr(cx, right)}.to_string())`;
    return `${emitRaw(cx, left)}.push_str(${borrowedText(cx, right)})`;
  }
  const unsupported = [
    K.AsteriskAsteriskEqualsToken, K.QuestionQuestionEqualsToken, K.BarBarEqualsToken, K.AmpersandAmpersandEqualsToken,
    K.GreaterThanGreaterThanGreaterThanEqualsToken,
  ];
  if (unsupported.includes(op)) fail(e, `${opText} isn't supported.`);
  return `${target} ${opText} ${emitExpr(cx, e.right, numberKind(cx, left))}`;
}

/** `const x = ...` / `let x = ...` → `let x = ...;` or `let mut x = ...;`. */
export function emitVariable(cx: Ctx, d: ts.VariableDeclaration): string {
  const init = d.initializer;
  const isName = ts.isIdentifier(d.name);
  const symbol = isName ? symbolOf(cx, d.name) : undefined;
  const annotated = d.type ? typeOf(cx, d.type) : undefined;
  const changed = !!symbol && cx.mutated.has(symbol);

  // `cell.borrowMut()` and `mutex.lock()` return guards that must be `mut` to change through.
  const inner = init && skipParens(init);
  const isGuard = !!inner && ts.isCallExpression(inner) && ts.isPropertyAccessExpression(inner.expression) && /^(borrowMut|lock)$/.test(inner.expression.name.text);
  const mut = isName && ((changed && !isBorrowType(cx, cx.checker.getTypeOfSymbol(symbol!))) || isGuard) ? "mut " : "";
  const typeText = d.type ? ": " + rustType(cx, d.type) : "";

  if (!init) return `let ${changed ? "mut " : ""}${emitPattern(cx, d.name)}${typeText};`;
  const operator = !d.type && inner && ts.isBinaryExpression(inner) ? operatorCall(cx.checker, inner) : undefined;
  if (operator) {
    // TypeScript gives the variable the type `any`, and every later use of it would lose its type.
    const name = d.name.getText(cx.file);
    fail(d.name, `TypeScript can't tell what this operator gives. Write the type: const ${name}: ${cx.checker.typeToString(operator.returns)} = ...`);
  }
  if (ts.isArrowFunction(skipParens(init))) {
    return `let ${mut}${emitPattern(cx, d.name)}${typeText} = ${typeText ? coerce(cx, init, annotated) : emitExpr(cx, init)};`;
  }

  let value: string;
  if (annotated) {
    value = coerce(cx, init, annotated);
  } else {
    const x = skipParens(init);
    const t = declaredType(cx, x);
    if (isTextType(cx, t) && !isOptional(cx, x) && rustMark(cx, t) !== "char" && !literalEnumOf(cx, t)) {
      value = ts.isStringLiteralLike(x) ? ownedText(cx, x) : emitRaw(cx, x); // const s = "hi" → owned String
    } else if (isOptional(cx, x) || isBorrowType(cx, t)) {
      value = emitRaw(cx, x);
    } else {
      value = emitExpr(cx, x);
    }
    // `const item = list[0]` where list holds borrows: the new name holds a borrow too.
    if (isBorrowed(cx, x) && !isBorrowType(cx, t) && !isPlainValue(cx, t) && isName) addBorrowed(cx, d.name);
  }
  return `let ${mut}${emitPattern(cx, d.name)}${typeText} = ${value};`;
}

/**
 * True if `scope` changes the variable `symbol`: assigns it, increments it, calls a changing
 * method on it, or passes it to a function that changes it. Decides `Some(mut x)` patterns.
 */
export function changesVariable(cx: Ctx, scope: ts.Node, symbol: ts.Symbol | undefined): boolean {
  const rootSymbol = (e: ts.Expression) => symbolOf(cx, rootOf(e));
  return contains(scope, (x) => {
    if (isAssignment(x) && rootOf(x.left).kind === K.Identifier && rootSymbol(x.left) === symbol) return true;
    if (isIncrementOrDecrement(x) && rootSymbol(x.operand) === symbol) return true;
    if (!ts.isCallExpression(x)) return false;
    if (ts.isPropertyAccessExpression(x.expression) && rootSymbol(x.expression.expression) === symbol) {
      const method = x.expression.name;
      if (MUTATING_METHODS.has(method.text) || cx.mutatingMethods.has(declarationOf(cx, method)!)) return true;
    }
    return x.arguments.some((q) => rootSymbol(q) === symbol && !!symbol && cx.mutated.has(symbol) && !isPlainValue(cx, typeOf(cx, q)));
  });
}

/** True if the block ends with return, throw, break or continue (control never falls out of it). */
export function endsFlow(s: ts.Statement): boolean {
  const last = ts.isBlock(s) ? s.statements[s.statements.length - 1] : s;
  return !!last && (ts.isReturnStatement(last) || ts.isThrowStatement(last) || ts.isBreakStatement(last) || ts.isContinueStatement(last));
}
