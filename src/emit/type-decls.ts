/**
 * Printing type declarations: enums, structs, traits and type aliases.
 * (Classes have their own module, classes.ts. What each declaration becomes was decided
 * in analysis/declarations.ts.)
 *
 *   enum Color { Red, Green = 5 }          → pub enum Color { Red, Green = 5 }
 *   type Dir = "up" | "down"               → pub enum Dir { Up, Down }
 *   type Shape = { kind: "circle"; r: f64 } | ...  → pub enum Shape { Circle { r: f64 }, ... }
 *   interface User { name: string }        → pub struct User { pub name: String }
 *   interface Greeter { greet(): string }  → pub trait Greeter { fn greet(&self) -> String; }
 *   type Id = u32                          → pub type Id = u32;
 */
import ts from "typescript";
import type { Ctx } from "../compiler/context.ts";
import { isTupleStruct } from "../analysis/declarations.ts";
import { fail } from "../compiler/diagnostics.ts";
import { nameText } from "../util/ast.ts";
import { pascal, snake } from "../util/names.ts";
import { deriveAttribute } from "./derives.ts";
import { emitFunction } from "./functions.ts";
import { lineMarker } from "./layout.ts";
import { fieldType, genericParams, rustType } from "./rust-types.ts";

/** Simple enums can derive everything, including Copy. */
const PLAIN_ENUM_DERIVES = "#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]\n";

export function emitTypeDeclaration(cx: Ctx, n: ts.InterfaceDeclaration | ts.TypeAliasDeclaration | ts.EnumDeclaration): string {
  const at = lineMarker(cx, n);
  const name = n.name.text;

  if (ts.isEnumDeclaration(n)) {
    const members = n.members.map((m) => {
      if (m.initializer && ts.isStringLiteral(m.initializer)) return nameText(m.name); // Rust enums have no string values
      return nameText(m.name) + (m.initializer ? ` = ${m.initializer.getText(cx.file)}` : "");
    });
    return `${at}${PLAIN_ENUM_DERIVES}pub enum ${name} { ${members.join(", ")} }\n\n`;
  }

  const generics = genericParams(cx, n);
  if (ts.isTypeAliasDeclaration(n)) {
    const e = cx.decls.enums.get(name);
    if (e?.kind === "literal") return `${at}${PLAIN_ENUM_DERIVES}pub enum ${name} { ${e.literals.map((l) => pascal(l)).join(", ")} }\n\n`;
    if (e) {
      const variants = e.variants.map((v) => {
        const fields = v.fields.map((f) => `${snake(nameText(f.name))}: ${fieldType(cx, f)}`);
        return v.rust + (fields.length ? ` { ${fields.join(", ")} }` : "") + ",\n";
      });
      return `${at}${deriveAttribute(cx, name, n)}pub enum ${name}${generics} {\n${variants.join("")}}\n\n`;
    }
    if (ts.isTypeLiteralNode(n.type)) return emitStruct(cx, n, n.type.members);
    return `${at}pub type ${name}${generics} = ${rustType(cx, n.type)};\n\n`;
  }

  // interface
  const parents = (n.heritageClauses ?? []).flatMap((h) => h.types);
  if (!cx.decls.traits.has(name)) {
    if (parents.length) fail(n, "Rust structs can't extend each other. Put one inside the other as a field.");
    return emitStruct(cx, n, n.members);
  }
  if (!n.members.every(ts.isMethodSignature)) {
    fail(n, "An interface with methods becomes a Rust trait, and traits can't have fields. Use a method instead.");
  }
  const supertraits = parents.length ? ": " + parents.map((h) => h.getText(cx.file)).join(" + ") : "";
  const methods = n.members.map((m) => emitFunction(cx, m as ts.MethodSignature, { self: true, pub: false }));
  return `${at}pub trait ${name}${generics}${supertraits} {\n${methods.join("")}}\n\n`;
}

/**
 * `pub struct Name<T> { pub field: Type, ... }` with its derives.
 * A `@Tuple` class has no field names in Rust: `pub struct Name(pub Type, ...);`.
 */
export function emitStruct(cx: Ctx, n: ts.InterfaceDeclaration | ts.TypeAliasDeclaration | ts.ClassDeclaration, fields: readonly ts.Node[]): string {
  const name = nameText(n.name);
  if (isTupleStruct(n)) {
    const types = fields.map((f) => `pub ${fieldType(cx, f)}`);
    return `${lineMarker(cx, n)}${deriveAttribute(cx, name, n)}pub struct ${name}${genericParams(cx, n)}(${types.join(", ")});\n\n`;
  }
  const lines = fields.map((f) => `${lineMarker(cx, f)}pub ${snake(nameText((f as ts.NamedDeclaration).name))}: ${fieldType(cx, f)},\n`);
  return `${lineMarker(cx, n)}${deriveAttribute(cx, name, n)}pub struct ${name}${genericParams(cx, n)} {\n${lines.join("")}}\n\n`;
}
