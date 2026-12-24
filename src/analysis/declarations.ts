/**
 * Pass 1: find every type the user declared, and decide what each one becomes in Rust.
 *
 * TypeScript has many ways to describe a shape. Rust has a few fixed ones, so we sort them:
 *
 *   type Dir = "up" | "down"                         → literal enum   `enum Dir { Up, Down }`
 *   type Shape = { kind: "circle"; r: f64 }
 *              | { kind: "rect"; w: f64; h: f64 }    → tagged enum    `enum Shape { Circle { r }, Rect { w, h } }`
 *   interface User { name: string }                  → struct
 *   type Point = { x: i32; y: i32 }                  → struct
 *   class Person { ... }                             → struct + impl
 *   interface Greeter { greet(): string }            → trait (it has methods)
 *   abstract class Animal { ... }                    → trait
 *   enum Color { Red, Green }                        → plain enum (kept as is)
 *
 * Later passes look these tables up by name, or by node for the union members.
 */
import ts from "typescript";
import { nameText, walk } from "../util/ast.ts";
import { pascal } from "../util/names.ts";

/** `type Dir = "up" | "down"` */
export interface LiteralEnum {
  kind: "literal";
  name: string;
  node: ts.TypeAliasDeclaration;
  /** The strings, in order: ["up", "down"]. */
  literals: string[];
}

/** A union of object types that all share one string "tag" field, like `kind`. */
export interface TaggedEnum {
  kind: "tagged";
  name: string;
  node: ts.TypeAliasDeclaration;
  /** The field that tells the members apart, e.g. "kind". */
  tag: string;
  variants: Variant[];
}

export type EnumInfo = LiteralEnum | TaggedEnum;

/** One member of a tagged union: `{ kind: "circle"; radius: f64 }`. */
export interface Variant {
  owner: TaggedEnum;
  /** The tag's value in TS: "circle". */
  value: string;
  /** The variant name in Rust: `Circle`. */
  rust: string;
  /** Every member except the tag. */
  fields: ts.TypeElement[];
}

export type StructDecl = ts.InterfaceDeclaration | ts.ClassDeclaration | ts.TypeAliasDeclaration;
export type TraitDecl = ts.InterfaceDeclaration | ts.ClassDeclaration;

export interface Declarations {
  enums: Map<string, EnumInfo>;
  /** Tagged-union members, keyed by their `{ ... }` type literal node. */
  variants: Map<ts.Node, Variant>;
  structs: Map<string, StructDecl>;
  traits: Map<string, TraitDecl>;
  /** Names of TS `enum` declarations. They map to Rust enums one to one. */
  plainEnums: Set<string>;
}

/** The user's types in all of the program's files (by name, so two files can't share a type name). */
export function findDeclarations(files: readonly ts.SourceFile[]): Declarations {
  const found: Declarations = {
    enums: new Map(),
    variants: new Map(),
    structs: new Map(),
    traits: new Map(),
    plainEnums: new Set(),
  };

  for (const file of files) walk(file, (node) => {
    if (ts.isTypeAliasDeclaration(node) && ts.isUnionTypeNode(node.type)) {
      const members = node.type.types;
      if (members.every((m) => ts.isLiteralTypeNode(m) && ts.isStringLiteral(m.literal))) {
        const literals = members.map((m) => ((m as ts.LiteralTypeNode).literal as ts.StringLiteral).text);
        found.enums.set(node.name.text, { kind: "literal", name: node.name.text, node, literals });
      } else if (members.every(ts.isTypeLiteralNode)) {
        const tagged = taggedEnum(node, members as readonly ts.TypeLiteralNode[]);
        if (!tagged) return; // objects without a shared tag: not an enum Rust can express
        found.enums.set(tagged.name, tagged);
        tagged.variants.forEach((v, i) => found.variants.set(members[i], v));
      }
    }
    if (ts.isInterfaceDeclaration(node)) {
      const hasMethods = node.members.some((m) => ts.isMethodSignature(m));
      (hasMethods ? found.traits : found.structs).set(node.name.text, node);
    }
    if (ts.isClassDeclaration(node) && node.name) {
      const isAbstract = node.modifiers?.some((m) => m.kind === ts.SyntaxKind.AbstractKeyword);
      (isAbstract ? found.traits : found.structs).set(node.name.text, node);
    }
    if (ts.isTypeAliasDeclaration(node) && ts.isTypeLiteralNode(node.type)) found.structs.set(node.name.text, node);
    if (ts.isEnumDeclaration(node)) found.plainEnums.add(node.name.text);
  });
  return found;
}

/** A member like `kind: "circle"`: a property whose type is one string literal. */
function isTagMember(m: ts.TypeElement): m is ts.PropertySignature {
  return !!(
    ts.isPropertySignature(m) &&
    m.type &&
    ts.isLiteralTypeNode(m.type) &&
    ts.isStringLiteral(m.type.literal)
  );
}

/** Find the tag field shared by every member, then describe each member as a variant. */
function taggedEnum(node: ts.TypeAliasDeclaration, members: readonly ts.TypeLiteralNode[]): TaggedEnum | null {
  const tag = members[0].members
    .filter(isTagMember)
    .map((m) => nameText(m.name))
    .find((name) => members.every((v) => v.members.some((m) => isTagMember(m) && nameText(m.name) === name)));
  if (!tag) return null;

  const result: TaggedEnum = { kind: "tagged", name: node.name.text, node, tag, variants: [] };
  for (const member of members) {
    const tagMember = member.members.find((m) => nameText(m.name) === tag) as ts.PropertySignature;
    const value = ((tagMember.type as ts.LiteralTypeNode).literal as ts.StringLiteral).text;
    result.variants.push({
      owner: result,
      value,
      rust: pascal(value),
      fields: member.members.filter((m) => nameText(m.name) !== tag),
    });
  }
  return result;
}

/**
 * Extra Rust derives the user asked for: `@Derive(Copy, PartialOrd)` on a class, or the JSDoc
 * tag `/** @derive Copy *\/` (interfaces and type aliases can't have decorators).
 */
export function requestedDerives(node: ts.Node): string[] {
  const fromJsDoc = ts
    .getJSDocTags(node)
    .filter((t) => t.tagName.text === "derive")
    .flatMap((t) => (typeof t.comment === "string" ? t.comment : "").split(/[\s,]+/).filter(Boolean));
  const fromDecorator = decoratorsOf(node)
    .filter((d) => d.name === "Derive")
    .flatMap((d) => d.args.map((a) => a.getText()));
  return [...fromJsDoc, ...fromDecorator];
}

/**
 * The decorators on a node: `@Tuple` → { name: "Tuple", args: [] },
 * `@Derive(Copy)` → { name: "Derive", args: [Copy] }. Ferroscript uses NestJS-style decorators
 * as Rust attributes; TS API: `ts.getDecorators(node)` lists them (since TS 4.8).
 */
export function decoratorsOf(node: ts.Node): { decorator: ts.Decorator; name: string; args: readonly ts.Expression[] }[] {
  const decorators = ts.canHaveDecorators(node) ? (ts.getDecorators(node) ?? []) : [];
  return decorators.map((decorator) => {
    const e = decorator.expression;
    return ts.isCallExpression(e)
      ? { decorator, name: nameText(e.expression), args: e.arguments }
      : { decorator, name: nameText(e), args: [] };
  });
}

/** A class marked `@Tuple`: a Rust tuple struct, whose fields have positions instead of names. */
/**
 * `[Symbol.dispose]() { ... }`: TypeScript's cleanup method (the one `using` calls). It becomes
 * `impl Drop`, which Rust runs whenever the value goes away. The name is a computed property
 * name (`ts.ComputedPropertyName`) whose expression is `Symbol.dispose`.
 */
export function isDisposeMethod(node: ts.Node): node is ts.MethodDeclaration {
  if (!ts.isMethodDeclaration(node) || !ts.isComputedPropertyName(node.name)) return false;
  const e = node.name.expression;
  return ts.isPropertyAccessExpression(e) && ts.isIdentifier(e.expression) && e.expression.text === "Symbol" && e.name.text === "dispose";
}

export function isTupleStruct(node: ts.Node): boolean {
  return decoratorsOf(node).some((d) => d.name === "Tuple");
}
