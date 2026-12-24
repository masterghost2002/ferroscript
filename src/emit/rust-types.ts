/**
 * Printing types: a TypeScript type annotation → the Rust type.
 *
 *   number → f64      string → String     boolean → bool     T[] → Vec<T>
 *   T | null → Option<T>     [A, B] → (A, B)     Ref<T> → &T     Mut<T> → &mut T
 *   (x: i32) => i32 → Box<dyn Fn(i32) -> i32>    Map<K, V> → std::collections::HashMap<K, V>
 *
 * We print from the type *node* (the annotation as written), not from the checker's `ts.Type`.
 * The written form keeps the user's names (`Shape`, `Ref<User>`), which is what Rust needs.
 *
 * A borrow kept inside a struct needs a lifetime, a name for "as long as the borrowed value
 * lives". Ferroscript uses one, `'a`, for every borrow in a struct's fields:
 *   class Borrowed { constructor(public value: Ref<i32>) {} }  → pub struct Borrowed<'a> { pub value: &'a i32 }
 * Elsewhere such a struct is printed `Borrowed<'_>`: "some lifetime, Rust, you work it out".
 * In a field, or in a function that ties its borrows together (functions.ts), `'_` becomes `'a`.
 */
import ts from "typescript";
import type { Ctx } from "../compiler/context.ts";
import { fail } from "../compiler/diagnostics.ts";
import { NUMBER_TYPES, TRAIT_PATHS, wrapperPath } from "../types/prelude.ts";
import { numberKind } from "../types/number-kinds.ts";
import {
  declarationOf, isBoolType, isBorrowType, isNullable, isNumberType, isTextType, isUserDeclaration, literalEnumOf, nonNull,
  rustMark, structDeclOf, symbolOf, typeOf, typeParts,
} from "../types/queries.ts";
import { nameText } from "../util/ast.ts";

/**
 * Where the type is used. It matters for traits and closures, which have no fixed size in Rust:
 * - "plain":  a variable or field. Needs a pointer: `Box<dyn Trait>`.
 * - "param":  a function parameter. Rust can take any matching type: `impl Trait`.
 * - "behind": already behind a pointer (`&`, `Box<...>`): `dyn Trait`.
 */
export type TypeSlot = "plain" | "param" | "behind";

/** The Rust text for a type annotation. A missing annotation means `()` (nothing). */
export function rustType(cx: Ctx, node: ts.TypeNode | undefined, slot: TypeSlot = "plain"): string {
  if (!node) return "()";
  switch (node.kind) {
    case ts.SyntaxKind.NumberKeyword: return "f64";
    case ts.SyntaxKind.StringKeyword: return "String";
    case ts.SyntaxKind.BooleanKeyword: return "bool";
    case ts.SyntaxKind.VoidKeyword: return "()";
    case ts.SyntaxKind.NeverKeyword: return "!";
    case ts.SyntaxKind.ThisType: return "Self";
    case ts.SyntaxKind.AnyKeyword:
    case ts.SyntaxKind.UnknownKeyword:
      fail(node, "`any` has no meaning in Rust. Give a real type.");
  }
  if (ts.isParenthesizedTypeNode(node) || ts.isTypeOperatorNode(node)) return rustType(cx, node.type, slot); // (T), readonly T[]
  if (ts.isArrayTypeNode(node)) return `Vec<${rustType(cx, node.elementType)}>`;
  if (ts.isTupleTypeNode(node)) {
    const items = node.elements.map((x) => rustType(cx, ts.isNamedTupleMember(x) ? x.type : x));
    return `(${items.join(", ")}${items.length === 1 ? "," : ""})`; // a 1-tuple needs the comma in Rust
  }
  if (ts.isUnionTypeNode(node)) return optionType(cx, node);
  if (ts.isFunctionTypeNode(node)) return closureType(cx, node, slot, "Fn");
  if (ts.isTypeReferenceNode(node)) return namedType(cx, node, slot);
  fail(node, `This type isn't supported yet: ${node.getText(cx.file)}`);
}

/** `T | null` and `T | undefined` → `Option<T>`. Any other union needs a name (it becomes an enum). */
function optionType(cx: Ctx, node: ts.UnionTypeNode): string {
  const rest = node.types.filter(
    (x) => !(x.kind === ts.SyntaxKind.UndefinedKeyword || (ts.isLiteralTypeNode(x) && x.literal.kind === ts.SyntaxKind.NullKeyword)),
  );
  if (rest.length !== 1) fail(node, "Give this union a name first: type Name = ... Rust needs a named enum.");
  return `Option<${rustType(cx, rest[0])}>`;
}

/** A name with optional type arguments: `i32`, `Ref<User>`, `Map<string, i32>`, `Shape`. */
function namedType(cx: Ctx, node: ts.TypeReferenceNode, slot: TypeSlot): string {
  const name = node.typeName.getText(cx.file);
  const args = node.typeArguments ?? [];
  if (NUMBER_TYPES.has(name) || name === "char") return name;
  if (name === "str") return "&str";
  if (name === "Ref" || name === "Mut") {
    const inner = args[0];
    if (inner.kind === ts.SyntaxKind.StringKeyword && name === "Ref") return "&str"; // Ref<string> reads best as &str
    if (ts.isTypeReferenceNode(inner) && nameText(inner.typeName) === "Option") {
      fail(node, "Ref<Option<T>> isn't supported yet. Use Option<Ref<T>>.");
    }
    return (name === "Mut" ? "&mut " : "&") + rustType(cx, inner, "behind");
  }
  if (name === "FnMut") {
    const fn = ts.isParenthesizedTypeNode(args[0]) ? args[0].type : args[0];
    return closureType(cx, fn as ts.FunctionTypeNode, slot, "FnMut");
  }
  if (name === "Option") return `Option<${rustType(cx, args[0])}>`;
  if (name === "Result") return `Result<${rustType(cx, args[0])}, ${rustType(cx, args[1])}>`;
  if (name === "Vec" || name === "Array") return `Vec<${rustType(cx, args[0])}>`;

  const wrapper = wrapperPath(name);
  if (wrapper && !cx.decls.structs.has(name)) return `${wrapper}<${args.map((x) => rustType(cx, x, "behind")).join(", ")}>`;

  const printed = args.map((x) => rustType(cx, x));
  const decl = declarationOf(cx, node.typeName);
  if (decl && holdsBorrow(cx, decl)) printed.unshift("'_");
  const full = name + (printed.length ? `<${printed.join(", ")}>` : "");
  if (cx.decls.traits.has(name)) {
    if (slot === "behind") return "dyn " + full;
    if (slot === "param") return "impl " + full;
    fail(node, `"${name}" can be many different types, so Rust needs a pointer here. Use Box<${name}>.`);
  }
  return full;
}

/**
 * A function type → a Rust closure type. Rust has three closure traits:
 * `Fn` (only reads what it captured), `FnMut` (changes it), `FnOnce` (uses it up).
 */
function closureType(cx: Ctx, node: ts.FunctionTypeNode, slot: TypeSlot, kind: "Fn" | "FnMut"): string {
  const returns = node.type.kind === ts.SyntaxKind.VoidKeyword ? "" : " -> " + rustType(cx, node.type);
  const signature = `${kind}(${node.parameters.map((p) => rustType(cx, p.type)).join(", ")})${returns}`;
  if (slot === "param") return "impl " + signature;
  if (slot === "behind") return "dyn " + signature;
  return `Box<dyn ${signature}>`;
}

/**
 * A return type nobody wrote down: print it from what TypeScript inferred.
 * Only simple cases are safe to guess; for the rest we ask the user to write it.
 */
export function inferredReturnType(cx: Ctx, t: ts.Type, at: ts.Node): string {
  if (t.flags & ts.TypeFlags.Void) return "()";
  if (isNullable(t)) return `Option<${inferredReturnType(cx, nonNull(cx, t), at)}>`;
  if (isBorrowType(cx, t)) fail(at, "Write the return type here.");
  if (isNumberType(cx, t)) return rustMark(cx, t) || fail(at, "Write the return type here (i32, f64, ...).");
  if (isBoolType(cx, t)) return "bool";
  const literalEnum = literalEnumOf(cx, t);
  if (literalEnum) return literalEnum.name;
  if (isTextType(cx, t)) {
    const mark = rustMark(cx, t);
    return mark === "str" ? "&str" : mark || "String";
  }
  const struct = structDeclOf(cx, t);
  if (struct && !struct.typeParameters) return nameText(struct.name);
  fail(at, "Write the return type here.");
}

/** The type of a value without an annotation, from its initial value: `count = 0` → `f64`. */
export function typeFromValue(cx: Ctx, e: ts.Expression): string {
  const t = typeOf(cx, e);
  if (isNumberType(cx, t)) return numberKind(cx, e) || "f64";
  if (isBoolType(cx, t)) return "bool";
  if (isTextType(cx, t)) return "String";
  if (ts.isNewExpression(e)) {
    const name = nameText(e.expression);
    const wrapper = wrapperPath(name);
    if (wrapper || cx.decls.structs.has(name)) {
      const args = e.typeArguments ? `<${e.typeArguments.map((x) => rustType(cx, x)).join(", ")}>` : "";
      return (wrapper || name) + args;
    }
  }
  fail(e, "Write the type here.");
}

/** Anything with a name, an optional type, an optional initial value and maybe a `?`. */
interface FieldLike {
  type?: ts.TypeNode;
  initializer?: ts.Expression;
  questionToken?: ts.QuestionToken;
}

/** The Rust type of a struct field (or class property). `name?: T` becomes `Option<T>`. */
export function fieldType(cx: Ctx, member: ts.Node): string {
  const field = member as FieldLike;
  if (!field.type && !field.initializer) fail(member, "Write the type of this field.");
  const t = withLifetime(field.type ? rustType(cx, field.type) : typeFromValue(cx, field.initializer!));
  return field.questionToken ? `Option<${t}>` : t;
}

/** The type of a Rust `const`. Text constants are borrowed for the whole program: `&'static str`. */
export function constType(cx: Ctx, d: ts.VariableDeclaration | ts.PropertyDeclaration): string {
  if (d.type) return d.type.kind === ts.SyntaxKind.StringKeyword ? "&'static str" : rustType(cx, d.type).replace("&str", "&'static str");
  return isTextType(cx, typeOf(cx, d)) ? "&'static str" : typeFromValue(cx, d.initializer!);
}

/**
 * Generic parameters: `<T extends PartialOrd & Copy>` → `<T: PartialOrd + Copy>`.
 * With `bare`, only the names (`<T>`), as needed after `impl<T> Name` in `impl<T: Bound> Name<T>`.
 */
export function genericParams(cx: Ctx, node: ts.DeclarationWithTypeParameterChildren, bare = false): string {
  const printed = (node.typeParameters ?? []).map((p) => {
    if (bare || !p.constraint) return p.name.text;
    const bounds = ts.isIntersectionTypeNode(p.constraint) ? p.constraint.types : [p.constraint];
    return p.name.text + ": " + bounds.map((b) => traitPath(b.getText(cx.file))).join(" + ");
  });
  if (holdsBorrow(cx, node)) printed.unshift(LIFETIME);
  return printed.length ? "<" + printed.join(", ") + ">" : "";
}

/** The one lifetime Ferroscript writes. */
export const LIFETIME = "'a";

/** `&T` → `&'a T`, `&mut T` → `&'a mut T`, `Borrowed<'_>` → `Borrowed<'a>`. `&'static` stays. */
export function withLifetime(rust: string): string {
  return rust.replace(/&(?!')/g, `&${LIFETIME} `).replaceAll("'_", LIFETIME);
}

/**
 * A struct or enum with a borrowed field: it needs `<'a>`, and so does every `impl` for it.
 * TS API: `checker.getDeclaredTypeOfSymbol(symbol)` is the type a declaration declares (a class's
 * instance type, an alias's union), and `checker.getPropertiesOfType(type)` lists its fields.
 */
export function holdsBorrow(cx: Ctx, node: ts.Node, seen = new Set<ts.Node>()): boolean {
  if (!(ts.isClassDeclaration(node) || ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) || !node.name) return false;
  if (seen.has(node)) return false; // a type that contains itself
  seen.add(node);
  const symbol = symbolOf(cx, node.name);
  if (!symbol) return false;
  return typeParts(cx.checker.getDeclaredTypeOfSymbol(symbol)).some((t) =>
    cx.checker.getPropertiesOfType(t).some((p) => borrows(cx, cx.checker.getTypeOfSymbol(p), seen)));
}

/** A field type that borrows: `Ref<T>`, `Mut<T>`, `str`, or a struct or enum that holds a borrow. */
function borrows(cx: Ctx, t: ts.Type, seen: Set<ts.Node>): boolean {
  if (isBorrowType(cx, t) || rustMark(cx, t) === "str") return true;
  // shortcut: only direct fields (and `| null`); a Vec or Box of a borrowing struct isn't seen.
  const symbols = [t.aliasSymbol, ...typeParts(nonNull(cx, t)).map((part) => part.symbol)];
  return symbols.some((s) => {
    const d = s?.declarations?.[0];
    const owner = d && ts.isTypeLiteralNode(d) ? ts.findAncestor(d, ts.isTypeAliasDeclaration) : d;
    return !!owner && isUserDeclaration(cx, owner) && holdsBorrow(cx, owner, seen);
  });
}

function traitPath(name: string): string {
  return Object.hasOwn(TRAIT_PATHS, name) ? TRAIT_PATHS[name] : name;
}
