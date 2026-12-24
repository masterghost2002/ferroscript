/**
 * Operators on the user's own types: `a + b` calls `a.add(b)`.
 *
 *   class Money { add(other: Money): Money { ... } }
 *   const total: Money = price + tip;
 *   → impl std::ops::Add<Money> for Money { type Output = Money; fn add(self, rhs: Money) -> Money { Money::add(&self, rhs) } }
 *   → let total: Money = price + tip;
 *
 * `-` `*` `/` `%` work the same way with `sub`, `mul`, `div` and `rem`, Rust's names for them.
 *
 * TypeScript has no operator overloading. It reports `a + b` on objects as an error and gives
 * it the type `any`. So this module answers one question about a binary expression: "which of
 * the user's methods does this operator call?" The compiler uses the answer three times: to drop
 * TypeScript's error (compiler/program.ts), to give the expression the method's return type
 * (types/queries.ts typeOf), and to print the `impl` (emit/classes.ts).
 *
 * TS compiler API used here:
 * - `type.getProperty(name)`: a member of a type, here the operator method of the left side.
 * - `checker.getTypeOfSymbolAtLocation(symbol, node)`: that method's type with the class's
 *   generics filled in, so `Length<Inch>.add` returns `Length<Inch>`, not `Length<Unit>`.
 * - `checker.getSignaturesOfType(type, ts.SignatureKind.Call)`: its call signature.
 */
import ts from "typescript";
import { contains, skipParens } from "../util/ast.ts";

const K = ts.SyntaxKind;

/** The operators a class can define → the method that defines each, and Rust's trait for it. */
export const OPERATOR_METHODS: ReadonlyMap<ts.SyntaxKind, { method: string; trait: string }> = new Map([
  [K.PlusToken, { method: "add", trait: "Add" }],
  [K.MinusToken, { method: "sub", trait: "Sub" }],
  [K.AsteriskToken, { method: "mul", trait: "Mul" }],
  [K.SlashToken, { method: "div", trait: "Div" }],
  [K.PercentToken, { method: "rem", trait: "Rem" }],
]);

/**
 * TypeScript's errors for arithmetic on objects: 2362/2363 (left/right side of `-` `*` `/` `%`)
 * and 2365 (`Operator '+' cannot be applied to types ...`).
 */
const OPERATOR_ERRORS = new Set([2362, 2363, 2365]);

export interface OperatorCall {
  /** The user's method: `add(rhs: Bar): FooBar` in class Foo. */
  method: ts.MethodDeclaration;
  /** Rust's trait for the operator: `Add`. */
  trait: string;
  /** What the expression gives: the method's return type, generics filled in. */
  returns: ts.Type;
}

/** The user's method that `e` calls (`a + b` → `a.add(b)`), or undefined for plain arithmetic. */
export function operatorCall(checker: ts.TypeChecker, e: ts.BinaryExpression): OperatorCall | undefined {
  const op = OPERATOR_METHODS.get(e.operatorToken.kind);
  if (!op) return undefined;
  const symbol = operandType(checker, e.left).getProperty(op.method);
  const method = symbol?.valueDeclaration;
  // Only the user's methods: the prelude's Set has an add() too, but `set + x` means nothing.
  if (!method || !ts.isMethodDeclaration(method) || method.getSourceFile().isDeclarationFile || method.parameters.length !== 1) {
    return undefined;
  }
  const [signature] = checker.getSignaturesOfType(checker.getTypeOfSymbolAtLocation(symbol!, e.left), ts.SignatureKind.Call);
  return { method, trait: op.trait, returns: checker.getReturnTypeOfSignature(signature) };
}

/** An operand's type. A nested operator (`a + b` in `a + b + c`) has its method's return type. */
function operandType(checker: ts.TypeChecker, e: ts.Expression): ts.Type {
  const x = skipParens(e);
  return (ts.isBinaryExpression(x) && operatorCall(checker, x)?.returns) || checker.getTypeAtLocation(x);
}

/** True when a TypeScript error is about an operator that the left side's class defines. */
export function isDefinedOperatorError(checker: ts.TypeChecker, file: ts.SourceFile, d: ts.Diagnostic): boolean {
  if (!OPERATOR_ERRORS.has(d.code) || d.file !== file || d.start === undefined) return false;
  const end = d.start + (d.length ?? 0);
  // The error points at the whole expression (2365) or at one side of it (2362, 2363).
  return contains(file, (n) =>
    ts.isBinaryExpression(n) &&
    [n, n.left, n.right].some((x) => x.getStart(file) === d.start && x.end === end) &&
    !!operatorCall(checker, n));
}
