/**
 * Choosing `#[derive(...)]` for structs and enums.
 *
 * A derive asks Rust to write a standard trait implementation for us:
 *   Debug      → can be printed with {:?}            Clone → can be copied with .clone()
 *   PartialEq  → can be compared with ==             Eq, Hash → can be a Map key / Set item
 *
 * We add as many as the field types allow. A field can block one: closures (`dyn Fn`) can't be
 * printed or cloned, a Mutex can't be cloned, floats can't be Eq (NaN != NaN), a HashMap can't
 * be hashed. Fields can contain other user types, so we follow those too ("reach").
 * Users can add more: `@Derive(Copy)` on a class, or the JSDoc tag `/** @derive Copy *\/` elsewhere.
 */
import ts from "typescript";
import type { Ctx } from "../compiler/context.ts";
import { CompileError } from "../compiler/diagnostics.ts";
import { requestedDerives } from "../analysis/declarations.ts";
import { walk } from "../util/ast.ts";
import { classFields } from "./classes.ts";
import { fieldType } from "./rust-types.ts";

/** Pass 3: record the Rust text of every struct's and enum's field types in `cx.fieldTypeText`. */
export function collectFieldTypes(cx: Ctx): void {
  for (const file of cx.files) walk(file, (n) => {
    try {
      const text = fieldTypesOf(cx, n);
      if (text) cx.fieldTypeText.set(text.name, text.types);
    } catch (error) {
      // A bad field type is reported later, when the declaration itself is printed.
      if (!(error instanceof CompileError)) throw error;
    }
  });
}

function fieldTypesOf(cx: Ctx, n: ts.Node): { name: string; types: string } | null {
  const join = (members: readonly ts.Node[]) => members.map((m) => fieldType(cx, m)).join(" ");
  if (ts.isTypeAliasDeclaration(n)) {
    const e = cx.decls.enums.get(n.name.text);
    if (e) return { name: e.name, types: e.kind === "literal" ? "" : e.variants.flatMap((v) => v.fields.map((f) => fieldType(cx, f))).join(" ") };
    if (ts.isTypeLiteralNode(n.type)) return { name: n.name.text, types: join(n.type.members) };
  } else if (ts.isInterfaceDeclaration(n) && cx.decls.structs.has(n.name.text)) {
    return { name: n.name.text, types: join(n.members) };
  } else if (ts.isClassDeclaration(n) && n.name && cx.decls.structs.has(n.name.text)) {
    return { name: n.name.text, types: join(classFields(n)) };
  }
  return null;
}

/** The `#[derive(...)]` line for the type `name`, or "" if nothing can be derived. */
export function deriveAttribute(cx: Ctx, name: string, node: ts.Node): string {
  const types = reachableFieldTypes(cx, name, new Set());
  const derives: string[] = [];
  if (!/\bdyn\b|Mutex|JoinHandle|&mut /.test(types)) derives.push("Debug", "Clone", "PartialEq");
  else if (!/dyn|JoinHandle/.test(types)) derives.push("Debug");
  if (derives.length > 1 && !/\bf(32|64)\b|HashMap|HashSet|RefCell/.test(types)) derives.push("Eq", "Hash");
  for (const extra of requestedDerives(node)) if (!derives.includes(extra)) derives.push(extra);
  return derives.length ? `#[derive(${derives.join(", ")})]\n` : "";
}

/** The field types of `name`, plus those of every user type mentioned in them (recursively). */
function reachableFieldTypes(cx: Ctx, name: string, seen: Set<string>): string {
  if (seen.has(name)) return "";
  seen.add(name);
  const own = cx.fieldTypeText.get(name) ?? "";
  const nested = [...cx.fieldTypeText.keys()]
    .filter((other) => other !== name && new RegExp(`\\b${other}\\b`).test(own))
    .map((other) => reachableFieldTypes(cx, other, seen));
  return own + " " + nested.join(" ");
}
