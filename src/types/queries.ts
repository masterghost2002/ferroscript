/**
 * Questions we ask the TypeScript type checker.
 *
 * TS compiler API used here:
 * - `checker.getSymbolAtLocation(node)`: the `ts.Symbol` a name refers to. A symbol is "the thing
 *   that was declared"; every use of a variable shares one symbol, so it's a good Map key.
 * - `checker.getTypeAtLocation(node)`: the `ts.Type` of an expression (after narrowing).
 * - `type.flags` (`ts.TypeFlags`): bit flags for the basic kind: number, string, null, union...
 * - `type.isUnion()` / `type.isIntersection()`: the parts are in `type.types`.
 * - `checker.getPropertyOfType(type, "name")`: does this type have that property?
 *
 * How the prelude marks Rust ideas (see prelude/rust.d.ts):
 *   type i32 = number & { __rs?: "i32" }     a number type: `__rs` holds its Rust name
 *   type Ref<T> = T & { __ref?: true }       a borrow, and `__mut` for a mutable borrow
 *   type Box<T> = T & { __box?: true }       likewise `__rc`, `__arc`
 * The marks are optional properties, so a plain `5` still fits in an `i32`. TypeScript keeps
 * the marks on the type, and these helpers read them back to decide what Rust to print.
 */
import ts from "typescript";
import type { Ctx } from "../compiler/context.ts";
import { requestedDerives, type LiteralEnum, type StructDecl, type Variant } from "../analysis/declarations.ts";
import { nameText, skipParens } from "../util/ast.ts";
import { operatorCall } from "./operator-methods.ts";

const F = ts.TypeFlags;

// ---------------------------------------------------------------------------------------------
// Symbols and declarations
// ---------------------------------------------------------------------------------------------

/**
 * The symbol a name refers to, if any. An imported name points at the `import { x }` first
 * (an "alias" symbol); `checker.getAliasedSymbol` follows it to the real declaration.
 */
export function symbolOf(cx: Ctx, node: ts.Node): ts.Symbol | undefined {
  const s = cx.checker.getSymbolAtLocation(node);
  return s && s.flags & ts.SymbolFlags.Alias ? cx.checker.getAliasedSymbol(s) : s;
}

/** The type of an expression or type node, as TypeScript sees it at that spot. */
export function typeOf(cx: Ctx, node: ts.Node): ts.Type {
  const t = cx.checker.getTypeAtLocation(node);
  if (!(t.flags & ts.TypeFlags.Any) || !ts.isExpression(node)) return t;
  // TypeScript calls `a + b` on objects `any`. It is whatever the user's `a.add(b)` returns.
  const x = skipParens(node);
  return (ts.isBinaryExpression(x) && operatorCall(cx.checker, x)?.returns) || t;
}

/** Where the name was declared: `user` → the `const user = ...` node. */
export function declarationOf(cx: Ctx, node: ts.Node): ts.Declaration | undefined {
  const s = symbolOf(cx, node);
  return s && (s.valueDeclaration ?? s.declarations?.[0]);
}

/** True if the declaration is in one of the user's files, and not in the prelude. */
export function isUserDeclaration(cx: Ctx, decl: ts.Node | undefined): decl is ts.Declaration {
  return !!decl && cx.files.includes(decl.getSourceFile());
}

// ---------------------------------------------------------------------------------------------
// Null and markers
// ---------------------------------------------------------------------------------------------

/** `null` or `undefined` itself. */
export function isNullType(t: ts.Type): boolean {
  return !!(t.flags & (F.Null | F.Undefined));
}

/** A type that may be empty: `T | null`. In Rust this is an `Option<T>`. */
export function isNullable(t: ts.Type | undefined): boolean {
  return !!t && (isNullType(t) || (t.isUnion() && t.types.some(isNullType)));
}

/** `T | null` → `T`. */
export function nonNull(cx: Ctx, t: ts.Type): ts.Type {
  return cx.checker.getNonNullableType(t);
}

/** True if the (non-null part of the) type has property `name`. Used to read the prelude's marks. */
export function hasMarker(cx: Ctx, t: ts.Type | undefined, name: string): boolean {
  return !!t && !(t.flags & F.Any) && !!cx.checker.getPropertyOfType(nonNull(cx, t), name);
}

/** `Ref<T>` or `Mut<T>`: a borrow. */
export function isBorrowType(cx: Ctx, t: ts.Type | undefined): boolean {
  return hasMarker(cx, t, "__ref") || hasMarker(cx, t, "__mut");
}

/**
 * The Rust name stored in the `__rs` mark: "i32", "usize", "str", "char"... or null.
 * Plain `number` has no mark (it means f64), and plain `string` has none either (it means String).
 */
export function rustMark(cx: Ctx, t: ts.Type | undefined): string | null {
  if (!t || !hasMarker(cx, t, "__rs")) return null;
  const mark = cx.checker.getPropertyOfType(nonNull(cx, t), "__rs");
  if (!mark) return null;
  const literal = typeParts(cx.checker.getTypeOfSymbol(mark)).find((x) => x.isStringLiteral());
  return literal ? (literal as ts.StringLiteralType).value : null;
}

// ---------------------------------------------------------------------------------------------
// Kinds of type
// ---------------------------------------------------------------------------------------------

/** Flatten unions and intersections: `(A & B) | C` → [A, B, C]. */
export function typeParts(t: ts.Type): ts.Type[] {
  return t.isUnion() || t.isIntersection() ? t.types.flatMap(typeParts) : [t];
}

/** True if any part of the non-null type has one of the flags. */
export function someFlag(cx: Ctx, t: ts.Type, flags: ts.TypeFlags): boolean {
  const parts = typeParts(nonNull(cx, t));
  return parts.length > 0 && parts.some((x) => x.flags & flags);
}

/** Any number type (`number`, `i32`, ...) but not a TS `enum`. */
export function isNumberType(cx: Ctx, t: ts.Type): boolean {
  return someFlag(cx, t, F.NumberLike) && !someFlag(cx, t, F.EnumLike);
}

export function isBoolType(cx: Ctx, t: ts.Type): boolean {
  return someFlag(cx, t, F.BooleanLike);
}

/** Any text type: `string`, `str`, `char`, a string literal, or a union of those that isn't an enum. */
export function isTextType(cx: Ctx, t: ts.Type): boolean {
  const v = nonNull(cx, t);
  return (
    !!(v.flags & F.StringLike) ||
    (v.isIntersection() && v.types.some((x) => !!(x.flags & F.StringLike))) ||
    (v.isUnion() && v.types.every((x) => isTextType(cx, x)) && !literalEnumOf(cx, v))
  );
}

export function isArrayType(cx: Ctx, t: ts.Type): boolean {
  return typeParts(nonNull(cx, t)).some((x) => cx.checker.isArrayType(x));
}

export function isTupleType(cx: Ctx, t: ts.Type): boolean {
  return typeParts(nonNull(cx, t)).some((x) => cx.checker.isTupleType(x));
}

/** True if the type is the prelude's `name` (Map, RefCell, Result...), not a user type with that name. */
export function isPreludeType(cx: Ctx, t: ts.Type, name: string): boolean {
  return typeParts(nonNull(cx, t)).some(
    (x) => x.symbol?.name === name && !isUserDeclaration(cx, x.symbol.declarations?.[0]),
  );
}

/** The item type of an array: `i32[]` → `i32`. */
export function elementType(cx: Ctx, t: ts.Type): ts.Type | undefined {
  return cx.checker.getIndexTypeOfType(nonNull(cx, t), ts.IndexKind.Number);
}

/** The generic arguments: `Map<string, i32>` → [string, i32]. */
export function typeArguments(cx: Ctx, t: ts.Type | undefined): readonly ts.Type[] {
  if (!t) return [];
  const reference = typeParts(nonNull(cx, t)).find(
    (x) => (x as ts.ObjectType).objectFlags & ts.ObjectFlags.Reference,
  );
  return reference ? cx.checker.getTypeArguments(reference as ts.TypeReference) : [];
}

// ---------------------------------------------------------------------------------------------
// The user's own types (see analysis/declarations.ts)
// ---------------------------------------------------------------------------------------------

/**
 * The literal enum a string type belongs to: `"up" | "down"` → `Dir`.
 * Matches the alias name first, then any declared enum that contains all the strings.
 */
export function literalEnumOf(cx: Ctx, t: ts.Type): LiteralEnum | null {
  const strings = typeParts(t).filter((x) => !isNullType(x));
  if (!strings.length || !strings.every((x) => x.isStringLiteral())) return null;
  const values = strings.map((x) => (x as ts.StringLiteralType).value);
  const byAlias = t.aliasSymbol && cx.decls.enums.get(t.aliasSymbol.name);
  if (byAlias && byAlias.kind === "literal") return byAlias;
  if (strings.length < 2) return null;
  for (const e of cx.decls.enums.values()) {
    if (e.kind === "literal" && values.every((v) => e.literals.includes(v))) return e;
  }
  return null;
}

/** The tagged-union member a type was declared as, if any. */
export function variantOf(cx: Ctx, t: ts.Type): Variant | null {
  for (const part of typeParts(t)) {
    for (const d of part.symbol?.declarations ?? []) {
      const v = cx.decls.variants.get(d);
      if (v) return v;
    }
  }
  return null;
}

/** The user's struct declaration behind a type (interface, class or `type X = { ... }`). */
export function structDeclOf(cx: Ctx, t: ts.Type): StructDecl | null {
  for (const part of typeParts(nonNull(cx, t))) {
    const d = part.symbol?.declarations?.[0];
    if (!isUserDeclaration(cx, d)) continue;
    // For `type X = { ... }` the symbol points at the `{ ... }`; its parent is the alias.
    const owner = ts.isTypeLiteralNode(d) ? d.parent : d;
    const name = nameText((owner as ts.NamedDeclaration).name);
    if (cx.decls.structs.get(name) === owner) return owner as StructDecl;
  }
  return null;
}

/**
 * Copy types are duplicated on assignment instead of moved (numbers, bools, chars, enums,
 * and structs marked `@Derive(Copy)` / `@derive Copy`). Using one twice is fine in Rust.
 */
export function isCopyType(cx: Ctx, t: ts.Type): boolean {
  t = nonNull(cx, t);
  if (hasMarker(cx, t, "__box") || hasMarker(cx, t, "__rc") || hasMarker(cx, t, "__arc")) return false;
  const mark = rustMark(cx, t);
  if (
    isNumberType(cx, t) ||
    isBoolType(cx, t) ||
    mark === "char" ||
    mark === "str" ||
    literalEnumOf(cx, t) ||
    someFlag(cx, t, F.EnumLike)
  ) {
    return true;
  }
  const struct = structDeclOf(cx, t);
  return !!struct && requestedDerives(struct).includes("Copy");
}

/**
 * Small plain values (numbers, bools, chars, enums). Borrowing these is never worth it,
 * so we read through borrows with `*` and loop over them with `.iter().copied()`.
 */
export function isPlainValue(cx: Ctx, t: ts.Type): boolean {
  t = nonNull(cx, t);
  return (
    !hasMarker(cx, t, "__rc") &&
    !hasMarker(cx, t, "__arc") &&
    (isNumberType(cx, t) ||
      isBoolType(cx, t) ||
      rustMark(cx, t) === "char" ||
      !!literalEnumOf(cx, t) ||
      someFlag(cx, t, F.EnumLike))
  );
}
