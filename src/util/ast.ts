/**
 * Small helpers for walking and reading the TypeScript syntax tree (the AST).
 *
 * TS compiler API basics used here:
 * - Every piece of syntax is a `ts.Node`. Its `kind` (a `ts.SyntaxKind`) says what it is.
 * - Type guards such as `ts.isIdentifier(node)` check the kind and narrow the TS type.
 * - `ts.forEachChild(node, fn)` calls `fn` on each *direct* child, so walking the whole tree
 *   means recursing yourself, which is what `walk` does.
 * - `node.parent` points back up the tree. It's set because we parse with a full `ts.Program`.
 */
import ts from "typescript";

/** Visit `node` and every node below it, parents before children. */
export function walk(node: ts.Node, visit: (node: ts.Node) => void): void {
  visit(node);
  ts.forEachChild(node, (child) => walk(child, visit));
}

/** True if `test` matches `node` or anything below it. */
export function contains(node: ts.Node, test: (node: ts.Node) => boolean): boolean {
  let found = false;
  walk(node, (n) => {
    if (test(n)) found = true;
  });
  return found;
}

/**
 * Drop wrappers that don't change the value: `(x)` and `x satisfies T` are both just `x`.
 * Almost every expression helper calls this first.
 */
export function skipParens(node: ts.Expression): ts.Expression {
  while (ts.isParenthesizedExpression(node) || ts.isSatisfiesExpression(node)) node = node.expression;
  return node;
}

/**
 * The plain text of a name: `foo`, `"foo"`, `#foo` or `0`.
 * Computed names (`[key]`) and destructuring patterns (`{ a, b }`) have no single text, so they give "".
 */
export function nameText(name: ts.Node | undefined): string {
  if (!name) return "";
  if (ts.isIdentifier(name) || ts.isPrivateIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name)) {
    return name.text;
  }
  return "";
}

/** `a = b`, `a += b`, `a ??= b`... The assignment tokens sit in one block of `SyntaxKind` numbers. */
export function isAssignment(node: ts.Node): node is ts.AssignmentExpression<ts.AssignmentOperatorToken> {
  return (
    ts.isBinaryExpression(node) &&
    node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
    node.operatorToken.kind <= ts.SyntaxKind.LastAssignment
  );
}

/** `++x`, `x++`, `--x`, `x--`. */
export function isIncrementOrDecrement(node: ts.Node): node is ts.PrefixUnaryExpression | ts.PostfixUnaryExpression {
  return (
    (ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) &&
    (node.operator === ts.SyntaxKind.PlusPlusToken || node.operator === ts.SyntaxKind.MinusMinusToken)
  );
}

/**
 * The variable at the start of a chain of property/element access:
 * `user.address.city`, `grid[1][0]` and `list!.head` all have the root `user`, `grid`, `list`.
 */
export function rootOf(expression: ts.Expression): ts.Expression {
  for (;;) {
    expression = skipParens(expression);
    if (
      ts.isPropertyAccessExpression(expression) ||
      ts.isElementAccessExpression(expression) ||
      ts.isNonNullExpression(expression)
    ) {
      expression = expression.expression;
    } else {
      return expression;
    }
  }
}

/** The nearest function or method around `node`, skipping arrow functions (they share `this`). */
export function enclosingFunction(node: ts.Node): ts.SignatureDeclaration | null {
  for (let n = node.parent; n; n = n.parent) {
    if (ts.isFunctionLike(n) && !ts.isArrowFunction(n)) return n;
  }
  return null;
}

/** True if the node was declared with `static`. */
export function isStatic(node: ts.Declaration): boolean {
  return !!(ts.getCombinedModifierFlags(node) & ts.ModifierFlags.Static);
}

/**
 * The name of a SyntaxKind for messages: `DebuggerStatement`.
 * `ts.SyntaxKind[kind]` isn't enough: several names share a number (`FirstStatement`,
 * `LastStatement` mark ranges), and the reverse lookup returns the last one. Enum names are
 * stored in declaration order, so the first name we meet for a number is the real one.
 */
const KIND_NAMES = new Map<number, string>();
for (const [name, value] of Object.entries(ts.SyntaxKind)) {
  if (typeof value === "number" && !KIND_NAMES.has(value)) KIND_NAMES.set(value, name);
}
export function syntaxKindName(kind: ts.SyntaxKind): string {
  return KIND_NAMES.get(kind) ?? String(kind);
}

/** True for `null` and for the identifier `undefined`. */
export function isNullLiteral(node: ts.Expression): boolean {
  return node.kind === ts.SyntaxKind.NullKeyword || (ts.isIdentifier(node) && node.text === "undefined");
}
