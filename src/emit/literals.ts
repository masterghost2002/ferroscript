/**
 * Printing values built in place: arrays `[...]`, objects `{ ... }` and `new X(...)`.
 *
 *   [1, 2, 3]                     → vec![1, 2, 3]          (or a tuple, if a tuple is expected)
 *   [...a, 4]                     → a block that builds the Vec step by step
 *   { x: 1, y: 2 } as a Point     → Point { x: 1, y: 2 }
 *   { kind: "circle", radius: 2 } → Shape::Circle { radius: 2.0 }
 *   { ...base, price: 3 }         → Item { price: 3.0, ..base }
 *   new Map<string, i32>()        → std::collections::HashMap::<String, i32>::new()
 *
 * A Rust struct literal needs the struct's name, and TS object literals have none. So we
 * use the type TypeScript expects at that spot (the contextual type) to find it.
 */
import ts from "typescript";
import type { Ctx } from "../compiler/context.ts";
import { fail } from "../compiler/diagnostics.ts";
import { elementKind } from "../types/number-kinds.ts";
import { WRAPPER_PATHS } from "../types/prelude.ts";
import {
  declarationOf, elementType, hasMarker, isBorrowType, isNullable, isNumberType, isPlainValue, isTextType, isTupleType,
  isUserDeclaration, nonNull, rustMark, structDeclOf, typeOf, typeParts, variantOf,
} from "../types/queries.ts";
import { nameText, skipParens } from "../util/ast.ts";
import { snake } from "../util/names.ts";
import { emitArgs } from "./calls.ts";
import { coerce, receiver, valueFor } from "./coerce.ts";
import { emitExpr } from "./expressions.ts";
import { rustType } from "./rust-types.ts";
import { expectedType } from "./value-state.ts";

/** `[a, b]` → `vec![a, b]`, or `(a, b)` where a tuple is expected. */
export function emitArray(cx: Ctx, e: ts.ArrayLiteralExpression, slot?: ts.Type): string {
  const t = slot === undefined ? expectedType(cx, e) : slot;
  if (t && isTupleType(cx, t)) {
    const items = e.elements.map((x) => valueFor(cx, x));
    return `(${items.join(", ")}${items.length === 1 ? "," : ""})`;
  }
  const kind = elementKind(cx, e);
  const itemType = t && elementType(cx, t);
  const item = (x: ts.Expression) =>
    isNumberType(cx, typeOf(cx, x)) && !(itemType && isNullable(itemType))
      ? emitExpr(cx, x, (itemType && rustMark(cx, itemType)) || kind)
      : coerce(cx, x, itemType || typeOf(cx, x));

  if (!e.elements.some(ts.isSpreadElement)) return `vec![${e.elements.map(item).join(", ")}]`;
  const steps = e.elements.map((x) =>
    ts.isSpreadElement(x) ? `list.extend(${receiver(cx, x.expression)}.iter().cloned());` : `list.push(${item(x)});`,
  );
  return `{ let mut list = Vec::new(); ${steps.join(" ")} list }`;
}

/** `{ ... }` → a struct literal or an enum variant, named from the expected type. */
export function emitObject(cx: Ctx, e: ts.ObjectLiteralExpression, expected: ts.Type | undefined): string {
  if (!expected) fail(e, "Say what type this object is, like const p: Point = { ... }");
  const t = nonNull(cx, expected);
  const property = (name: string) => e.properties.find((p) => nameText(p.name) === name);

  // Work out the Rust name and the declared fields.
  let rustName: string;
  let fields: readonly ts.Node[];
  const someVariant = variantOf(cx, t);
  if (someVariant) {
    const tag = someVariant.owner.tag;
    const tagProperty = property(tag);
    const tagValue = tagProperty && ts.isPropertyAssignment(tagProperty) ? (skipParens(tagProperty.initializer) as ts.StringLiteral).text : undefined;
    const variant = someVariant.owner.variants.find((v) => v.value === tagValue);
    if (!variant) fail(e, `Set "${tag}" to a fixed text.`);
    rustName = `${someVariant.owner.name}::${variant.rust}`;
    fields = variant.fields;
    if (!fields.length) return rustName; // a variant without data: Shape::Empty
  } else {
    const decl = structDeclOf(cx, t);
    if (!decl) fail(e, "Give this object a named type (an interface).");
    if (ts.isClassDeclaration(decl)) fail(e, `Use new ${nameText(decl.name)}(...) here.`);
    rustName = nameText(decl.name);
    fields = ts.isTypeAliasDeclaration(decl) ? (decl.type as ts.TypeLiteralNode).members : decl.members;
  }

  const spreads = e.properties.filter(ts.isSpreadAssignment);
  if (spreads.length && (spreads.length > 1 || e.properties[0] !== spreads[0])) fail(e, "Put one ...spread first.");

  const out: string[] = [];
  for (const p of e.properties) {
    if (ts.isSpreadAssignment(p)) continue;
    const name = nameText(p.name);
    if (someVariant && name === someVariant.owner.tag) continue; // the tag became the variant name
    const value = ts.isShorthandPropertyAssignment(p)
      ? shorthandValue(cx, p, propertyType(cx, t, name))
      : coerce(cx, (p as ts.PropertyAssignment).initializer, cx.checker.getContextualType((p as ts.PropertyAssignment).initializer));
    out.push(value === snake(name) ? value : `${snake(name)}: ${value}`); // Rust has the same { name } shorthand
  }
  // Rust has no optional fields: every missing `name?:` must be written as None.
  if (!spreads.length) {
    for (const f of fields as readonly ts.PropertySignature[]) {
      if (f.questionToken && !property(nameText(f.name))) out.push(`${snake(nameText(f.name))}: None`);
    }
  }
  if (spreads.length) out.push(`..${emitExpr(cx, spreads[0].expression)}`); // Rust puts the spread last
  return `${rustName} { ${out.join(", ")} }`;
}

function propertyType(cx: Ctx, t: ts.Type, name: string): ts.Type | undefined {
  for (const part of typeParts(t)) {
    const symbol = cx.checker.getPropertyOfType(part, name);
    if (symbol) return cx.checker.getTypeOfSymbol(symbol);
  }
  return undefined;
}

/** `{ name }`: the variable is both the field name and the value, but may still need wrapping. */
function shorthandValue(cx: Ctx, p: ts.ShorthandPropertyAssignment, fieldType: ts.Type | undefined): string {
  const symbol = cx.checker.getShorthandAssignmentValueSymbol(p)!;
  const valueType = cx.checker.getTypeOfSymbol(symbol);
  const name = snake(p.name.text);
  if (isNullable(fieldType) && !isNullable(valueType)) return `Some(${name})`;
  if (hasMarker(cx, fieldType, "__box") && !hasMarker(cx, valueType, "__box")) return `Box::new(${name})`;
  if (isBorrowType(cx, fieldType) && !isBorrowType(cx, valueType) && !cx.borrowedVars.has(symbol)) {
    return (hasMarker(cx, fieldType, "__mut") ? "&mut " : "&") + name; // a field that borrows: { x } → { x: &x }
  }
  if (isTextType(cx, fieldType!) && !rustMark(cx, fieldType) && (rustMark(cx, valueType) === "str" || isBorrowType(cx, valueType))) {
    return name + ".to_string()";
  }
  if (isPlainValue(cx, valueType) && (cx.borrowedVars.has(symbol) || isBorrowType(cx, valueType)) && !isBorrowType(cx, fieldType)) {
    return "*" + name;
  }
  return name;
}

/** `new Point(1, 2)` → `Point::new(1, 2)`. `new Map()` / `new Set()` → the Rust collection. */
export function emitNew(cx: Ctx, e: ts.NewExpression): string {
  const name = e.expression.getText(cx.file);
  if (name === "Map" || name === "Set") {
    const args = e.typeArguments ? `<${e.typeArguments.map((x) => rustType(cx, x)).join(", ")}>::` : "";
    return `${WRAPPER_PATHS[name]}::${args}new()`;
  }
  if (!isUserDeclaration(cx, declarationOf(cx, e.expression))) fail(e, `new ${name}() isn't supported.`);
  return `${name}::new(${emitArgs(cx, e)})`;
}
