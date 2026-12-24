/**
 * Printing `if`, including the checks that unpack an Option or a tagged union.
 *
 * TypeScript narrows types after a check; Rust needs a pattern that unpacks the value:
 *
 *   if (user !== null) { use(user) }        → if let Some(user) = user { use(user) }
 *   if (user === null) return; use(user)    → let Some(user) = user else { return; }; use(user)
 *   if (this.next !== null) { this.next.v } → if let Some(next) = &self.next { next.v }
 *   if (shape.kind === "circle") { shape.r }→ if let Shape::Circle { r: shape_r } = &shape { shape_r }
 *
 * Inside the block we record what was unpacked (cx.unwrappedVars, cx.scope.narrow), so that
 * reading `user` or `shape.r` there prints the unpacked binding instead of the Option.
 */
import ts from "typescript";
import type { Ctx } from "../compiler/context.ts";
import { withScope } from "../compiler/context.ts";
import { MUTATING_METHODS } from "../types/prelude.ts";
import { declarationOf, symbolOf } from "../types/queries.ts";
import type { Variant } from "../analysis/declarations.ts";
import { contains, isAssignment, isNullLiteral, nameText, rootOf, skipParens, walk } from "../util/ast.ts";
import { snake } from "../util/names.ts";
import { emitRaw } from "./expressions.ts";
import { emitCondition, tagTest } from "./operators.ts";
import { changesVariable, emitBlock, endsFlow } from "./statements.ts";
import { isBorrowed, isInsidePlace, keyOf } from "./value-state.ts";

export function emitIf(cx: Ctx, n: ts.IfStatement): string {
  const condition = skipParens(n.expression);
  const check = nullCheck(condition);
  const elsePart = (): string => {
    if (!n.elseStatement) return "";
    if (ts.isIfStatement(n.elseStatement)) return " else " + emitIf(cx, n.elseStatement);
    return ` else {\n${emitBlock(cx, n.elseStatement)}}`;
  };

  // A plain variable checked against null.
  if (check && ts.isIdentifier(check.value)) {
    const symbol = symbolOf(cx, check.value)!;
    const name = snake(check.value.text);
    const mut = (scope: ts.Node) => (changesVariable(cx, scope, symbol) ? "mut " : "");
    if (check.notNull) {
      return `if let Some(${mut(n.thenStatement)}${name}) = ${name} {\n${whileUnwrapped(cx, symbol, () => emitBlock(cx, n.thenStatement))}}${elsePart()}`;
    }
    if (n.elseStatement && !ts.isIfStatement(n.elseStatement)) {
      // if (x === null) { A } else { B }  → if let Some(x) = x { B } else { A }
      return `if let Some(${mut(n.elseStatement)}${name}) = ${name} {\n${whileUnwrapped(cx, symbol, () => emitBlock(cx, n.elseStatement!))}} else {\n${emitBlock(cx, n.thenStatement)}}`;
    }
    if (!n.elseStatement && endsFlow(n.thenStatement)) {
      // An early exit: the variable stays unpacked for the rest of the function.
      const code = `let Some(${cx.mutated.has(symbol) ? "mut " : ""}${name}) = ${name} else {\n${emitBlock(cx, n.thenStatement)}};`;
      cx.unwrappedVars.add(symbol);
      return code;
    }
  }

  // A field checked against null, and used inside: borrow what's in it.
  if (check && check.notNull && ts.isPropertyAccessExpression(check.value) && usesField(cx, n.thenStatement, check.value)) {
    const field = check.value;
    const ownerKey = keyOf(cx, field.expression);
    const binding = snake(field.name.text);
    const changed = changesField(cx, n.thenStatement, field);
    const target = emitRaw(cx, field);
    const narrow = new Map(cx.scope.narrow.get(ownerKey) ?? []).set(field.name.text, binding);
    const body = withNarrowing(cx, ownerKey, narrow, () => whileFieldUnwrapped(cx, symbolOf(cx, field.name)!, () => emitBlock(cx, n.thenStatement)));
    return `if let Some(${binding}) = &${changed ? "mut " : ""}${target} {\n${body}}${elsePart()}`;
  }

  // shape.kind === "circle", when the block reads the variant's fields.
  if (ts.isBinaryExpression(condition) && condition.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken) {
    const tag = tagTest(cx, skipParens(condition.left), skipParens(condition.right));
    if (tag) {
      const pattern = variantPattern(cx, tag.subject, tag.variant, n.thenStatement);
      if (pattern.fields.size) {
        const subject = matchSubject(cx, tag.subject, n.thenStatement);
        const body = withNarrowing(cx, pattern.key, pattern.fields, () => emitBlock(cx, n.thenStatement));
        return `if let ${pattern.text} = ${subject} {\n${body}}${elsePart()}`;
      }
    }
  }
  return `if ${emitCondition(cx, condition)} {\n${emitBlock(cx, n.thenStatement)}}${elsePart()}`;
}

export interface NullCheck {
  value: ts.Expression;
  notNull: boolean;
}

const EQUALS = new Set([ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.EqualsEqualsToken]);
const NOT_EQUALS = new Set([ts.SyntaxKind.ExclamationEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsToken]);

/**
 * `x !== null`, `x != undefined`, `x === null`... → which value, and whether it checks for "not null".
 * Only equality operators count: `x ?? null` also ends in null, but checks nothing.
 */
export function nullCheck(condition: ts.Expression): NullCheck | null {
  condition = skipParens(condition);
  if (!ts.isBinaryExpression(condition) || !isNullLiteral(skipParens(condition.right))) return null;
  const op = condition.operatorToken.kind;
  if (!EQUALS.has(op) && !NOT_EQUALS.has(op)) return null;
  return { value: skipParens(condition.left), notNull: NOT_EQUALS.has(op) };
}

function usesField(cx: Ctx, scope: ts.Node, field: ts.PropertyAccessExpression): boolean {
  const key = keyOf(cx, field);
  return contains(scope, (x) => ts.isPropertyAccessExpression(x) && keyOf(cx, x) === key);
}

/** True if `scope` changes something inside `field` (so we need `&mut` to borrow it). */
function changesField(cx: Ctx, scope: ts.Node, field: ts.PropertyAccessExpression): boolean {
  const key = keyOf(cx, field);
  return contains(scope, (q) => {
    if (isAssignment(q) && skipParens(q.left) !== field && isInsidePlace(cx, q.left, key)) return true;
    if (!ts.isCallExpression(q) || !ts.isPropertyAccessExpression(q.expression)) return false;
    const method = q.expression.name;
    return isInsidePlace(cx, q.expression.expression, key) && (MUTATING_METHODS.has(method.text) || cx.mutatingMethods.has(declarationOf(cx, method)!));
  });
}

export interface VariantPattern {
  /** The subject's source text, the key for cx.scope.narrow. */
  key: string;
  /** Field name → Rust binding, for the fields the code actually reads. */
  fields: Map<string, string>;
  /** `Shape::Circle { radius: shape_radius }`, with `..` when some fields are skipped. */
  text: string;
}

/** A pattern for one variant that binds only the fields used inside `scope`. */
export function variantPattern(cx: Ctx, subject: ts.Expression, variant: Variant, scope: ts.Node): VariantPattern {
  const key = keyOf(cx, subject);
  const inner = skipParens(subject);
  const prefix = ts.isIdentifier(inner) ? snake(inner.text) : "it";
  const fields = new Map<string, string>();
  walk(scope, (n) => {
    if (!ts.isPropertyAccessExpression(n) || keyOf(cx, n.expression) !== key) return;
    const name = n.name.text;
    if (name === variant.owner.tag || !variant.fields.some((f) => nameText(f.name) === name)) return;
    fields.set(name, `${prefix}_${name.replace(/([A-Z])/g, "_$1").toLowerCase()}`); // shape.radius → shape_radius
  });
  const bound = [...fields].map(([field, binding]) => `${snake(field)}: ${binding}`);
  const skipsSome = fields.size !== variant.fields.length;
  const path = `${variant.owner.name}::${variant.rust}`;
  const text = path + (variant.fields.length ? ` { ${bound.concat(skipsSome ? [".."] : []).join(", ")} }` : "");
  return { key, fields, text };
}

/** What to `match` on: borrowed (`&shape`), or `&mut` when the arms change it. */
export function matchSubject(cx: Ctx, subject: ts.Expression, scope: ts.Node): string {
  subject = skipParens(subject);
  const root = rootOf(subject);
  const rootKey = keyOf(cx, root);
  const changed = contains(scope, (q) => {
    if (isAssignment(q) && keyOf(cx, rootOf(q.left)) === rootKey) return true;
    return (
      ts.isCallExpression(q) &&
      ts.isPropertyAccessExpression(q.expression) &&
      keyOf(cx, rootOf(q.expression.expression)) === rootKey &&
      MUTATING_METHODS.has(q.expression.name.text) &&
      q.expression.expression !== root
    );
  });
  if (isBorrowed(cx, subject) && ts.isIdentifier(subject)) return changed ? `&mut *${emitRaw(cx, subject)}` : emitRaw(cx, subject);
  if (subject.kind === ts.SyntaxKind.ThisKeyword) return "self";
  return (changed ? "&mut " : "&") + emitRaw(cx, subject);
}

/** Run `body` with `fields` of the object `key` read through their pattern bindings. */
export function withNarrowing<T>(cx: Ctx, key: string, fields: Map<string, string>, body: () => T): T {
  return withScope(cx, { ...cx.scope, narrow: new Map(cx.scope.narrow).set(key, fields) }, body);
}

/** Run `body` while `symbol` is unpacked from its Option. */
export function whileUnwrapped<T>(cx: Ctx, symbol: ts.Symbol, body: () => T): T {
  cx.unwrappedVars.add(symbol);
  try {
    return body();
  } finally {
    cx.unwrappedVars.delete(symbol);
  }
}

function whileFieldUnwrapped<T>(cx: Ctx, symbol: ts.Symbol, body: () => T): T {
  cx.unwrappedFields.add(symbol);
  try {
    return body();
  } finally {
    cx.unwrappedFields.delete(symbol);
  }
}
