/**
 * `import` → `use`.
 *
 *   import { total, Money } from "./shop/money";   → use crate::shop::money::{total, Money};
 *   import { totalPrice as sum } from "./money";   → use crate::money::total_price as sum;
 *
 * The Rust path comes from the file where each name is *declared*, not the file named in the
 * import. So a name passed on by another file (`export { total } from "./money"`) still works.
 * Names follow Rust style, as everywhere: functions snake_case, constants SHOUTING_CASE.
 *
 * Rust has one rule TypeScript doesn't: a trait's methods can only be called where the trait is
 * imported. `person.greet()` needs `use crate::people::Greeter;` even if the file never names
 * Greeter. So we add a `use` for each trait from another file whose methods this file calls.
 *
 * TS compiler API used here:
 * - `ts.ImportDeclaration`: `importClause.name` is a default import (`import x from`), and
 *   `importClause.namedBindings` is either `{ a, b }` (`ts.NamedImports`) or `* as m`
 *   (`ts.NamespaceImport`). Each `ts.ImportSpecifier` has `name` (the local name) and, for
 *   `a as b`, `propertyName` (the exported name).
 * - `checker.getAliasedSymbol` (inside symbolOf): from an imported name to its declaration.
 */
import ts from "typescript";
import type { Ctx } from "../compiler/context.ts";
import { fail } from "../compiler/diagnostics.ts";
import { modulePath } from "../compiler/modules.ts";
import { declarationOf, isUserDeclaration, symbolOf } from "../types/queries.ts";
import { nameText, walk } from "../util/ast.ts";
import { snake } from "../util/names.ts";

/** The `use` lines of one file: Rust path → the names taken from it. */
export type Uses = Map<string, string[]>;

/** Add the names of one `import { ... } from "..."` to `uses`. */
export function addImport(cx: Ctx, uses: Uses, s: ts.ImportDeclaration): void {
  const from = s.moduleSpecifier.getText();
  const clause = s.importClause;
  if (!clause) fail(s, `Name what you use: import { name } from ${from}. Rust has no imports just for their side effects.`);
  if (clause.name) fail(clause.name, "Rust has no default export. Write export function name, then import { name } from " + from + ".");
  const bindings = clause.namedBindings;
  if (bindings && ts.isNamespaceImport(bindings)) fail(bindings, `Import the names you use: import { a, b } from ${from}.`);
  for (const spec of bindings?.elements ?? []) {
    const decl = declarationOf(cx, spec.name);
    if (!isUserDeclaration(cx, decl)) fail(spec, "Only your own .ts files can be imported.");
    use(cx, uses, decl, rustImportName(cx, spec, decl), s.moduleSpecifier);
  }
}

/** Add the traits from other files whose methods this file calls. */
export function addTraitImports(cx: Ctx, uses: Uses): void {
  walk(cx.file, (n) => {
    if (!ts.isCallExpression(n) || !ts.isPropertyAccessExpression(n.expression)) return;
    const trait = traitOf(cx, declarationOf(cx, n.expression.name));
    if (trait && trait.getSourceFile() !== cx.file) use(cx, uses, trait, nameText(trait.name), n);
  });
}

/** `use crate::shop::money::{total, Money};`, one line per path. */
export function useLines(uses: Uses): string {
  return [...uses].map(([from, names]) => `use ${from}::${names.length === 1 ? names[0] : `{${names.join(", ")}}`};\n`).join("");
}

function use(cx: Ctx, uses: Uses, decl: ts.Declaration, name: string, at: ts.Node): void {
  const where = modulePath(cx.files[0], decl.getSourceFile());
  if (!where) fail(at, "Keep imported files in the main file's folder, or in folders below it.");
  const from = ["crate", ...where].join("::");
  const names = uses.get(from) ?? [];
  if (!names.includes(name)) names.push(name); // Rust rejects the same name imported twice
  uses.set(from, names);
}

/** The Rust name an import brings in. */
function rustImportName(cx: Ctx, spec: ts.ImportSpecifier, decl: ts.Declaration): string {
  const local = spec.name.text;
  const exported = nameText(spec.propertyName ?? spec.name);
  if (ts.isFunctionDeclaration(decl)) return local === exported ? snake(exported) : `${snake(exported)} as ${snake(local)}`;
  if (ts.isClassDeclaration(decl) || ts.isInterfaceDeclaration(decl) || ts.isTypeAliasDeclaration(decl) || ts.isEnumDeclaration(decl)) {
    if (local !== exported) fail(spec, `Import ${exported} under its own name. The Rust code uses a type's own name in places TypeScript doesn't show.`);
    return exported;
  }
  // The code refers to a constant by its own SHOUTING_CASE name, even under an `as` name.
  const constant = cx.topConsts.get(symbolOf(cx, spec.name)!);
  if (constant) return constant;
  fail(spec, `Only functions, types and fixed constants can be shared between files. Make ${exported} a function, or a const with a fixed value.`);
}

/**
 * The trait a called method belongs to: the method of a trait itself (`shape.area()` on a
 * `Ref<Shape>`), or a class method that implements one, which is printed in `impl Trait for Class`.
 */
function traitOf(cx: Ctx, method: ts.Declaration | undefined): ts.InterfaceDeclaration | ts.ClassDeclaration | undefined {
  const owner = method?.parent;
  if (!owner || !(ts.isClassDeclaration(owner) || ts.isInterfaceDeclaration(owner)) || !owner.name) return undefined;
  if (cx.decls.traits.get(owner.name.text) === owner) return owner;
  const name = nameText((method as ts.NamedDeclaration).name);
  for (const parent of owner.heritageClauses?.flatMap((h) => h.types) ?? []) {
    const trait = cx.decls.traits.get(parent.expression.getText(owner.getSourceFile()));
    if (trait && (trait.members as readonly ts.NamedDeclaration[]).some((m) => nameText(m.name) === name)) return trait;
  }
  return undefined;
}
