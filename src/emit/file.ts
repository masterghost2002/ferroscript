/**
 * Printing a whole file.
 *
 * A Rust program is a list of items (functions, structs, enums, traits, consts), and it starts
 * at `fn main()`. A TS file can also have loose statements at the top. So:
 *   - declarations and file-level constants become items,
 *   - rust`...` blocks that look like items (`use ...`, `fn ...`, `impl ...`) are pasted as items,
 *   - everything else goes into a generated `fn main()`.
 * If the file declares its own `function main()`, loose statements aren't allowed (only a
 * `main()` call, which we drop since Rust calls main itself).
 *
 * An imported file is a module (compiler/modules.ts): it starts with `pub mod` lines for the
 * modules inside it and `use` lines for its imports (imports.ts), and has only items, no main.
 */
import ts from "typescript";
import { positionOf, type Ctx } from "../compiler/context.ts";
import { CompileError, fail } from "../compiler/diagnostics.ts";
import { symbolOf } from "../types/queries.ts";
import { skipParens } from "../util/ast.ts";
import type { ModuleFile } from "../compiler/modules.ts";
import { constValue } from "./classes.ts";
import { rawRustCode } from "./expressions.ts";
import { addImport, addTraitImports, useLines, type Uses } from "./imports.ts";
import { lineMarker } from "./layout.ts";
import { constType } from "./rust-types.ts";
import { emitStatement } from "./statements.ts";

/** Lints that generated code trips over without anything being wrong. */
const ALLOWED_LINTS = "#![allow(dead_code, unused_mut, unused_parens, unused_variables, unused_assignments, unused_must_use)]";

/** rust`...` at the top level that starts like a Rust item. */
const RUST_ITEM = /^\s*(\/\/|#|use |pub |fn |struct |enum |impl|trait |mod |unsafe |static |const |macro_rules!|extern )/;

/** The Rust text of one file (`cx.file`), still with line markers (see layout.ts). */
export function emitFile(cx: Ctx, module: ModuleFile): string {
  const isRoot = module.path.length === 0;
  const statements = cx.file.statements;
  const hasMain = isRoot && statements.some((s) => ts.isFunctionDeclaration(s) && s.name?.text === "main");
  const uses: Uses = new Map();
  let items = "";
  let mainBody = "";

  for (const s of statements) {
    try {
      if (ts.isExportDeclaration(s)) continue; // `export { x }`: everything is `pub` already
      if (ts.isImportDeclaration(s)) {
        addImport(cx, uses, s);
        continue;
      }
      if (ts.isFunctionDeclaration(s) || ts.isClassDeclaration(s) || ts.isInterfaceDeclaration(s) || ts.isTypeAliasDeclaration(s) || ts.isEnumDeclaration(s)) {
        items += emitStatement(cx, s);
        continue;
      }
      if (ts.isVariableStatement(s) && s.declarationList.declarations.every((d) => cx.topConsts.has(symbolOf(cx, d.name)!))) {
        for (const d of s.declarationList.declarations) {
          items += `${lineMarker(cx, s)}pub const ${cx.topConsts.get(symbolOf(cx, d.name)!)}: ${constType(cx, d)} = ${constValue(cx, d)};\n\n`;
        }
        continue;
      }
      const e = ts.isExpressionStatement(s) ? skipParens(s.expression) : undefined;
      if (e && ts.isTaggedTemplateExpression(e) && RUST_ITEM.test(rawRustCode(cx, e))) {
        items += lineMarker(cx, s) + rawRustCode(cx, e) + "\n\n";
        continue;
      }
      if (hasMain && e && ts.isCallExpression(e) && e.expression.getText() === "main") continue;
      if (!isRoot) fail(s, "An imported file can only declare things: functions, types and constants. Move this into a function.");
      if (hasMain) fail(s, "Move this inside main().");
      mainBody += emitStatement(cx, s);
    } catch (error) {
      if (!(error instanceof CompileError)) throw error;
      cx.errors.push({ ...positionOf(cx, error.node), msg: error.message });
    }
  }

  addTraitImports(cx, uses);
  const head = moduleLines(module) + useLines(uses);
  let text = (isRoot ? ALLOWED_LINTS + "\n\n" : "") + (head ? head + "\n" : "") + items;
  if (isRoot && !hasMain) text += `fn main() {\n${mainBody}}\n`;
  return text;
}

/** `mod shop;` in the crate root, `pub mod money;` in a module, for the modules inside it. */
export function moduleLines(module: ModuleFile): string {
  return module.children.map((child) => `${module.path.length ? "pub " : ""}mod ${child};\n`).join("");
}
