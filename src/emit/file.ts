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
 */
import ts from "typescript";
import { positionOf, type Ctx } from "../compiler/context.ts";
import { CompileError, fail } from "../compiler/diagnostics.ts";
import { symbolOf } from "../types/queries.ts";
import { skipParens } from "../util/ast.ts";
import { constValue } from "./classes.ts";
import { rawRustCode } from "./expressions.ts";
import { lineMarker } from "./layout.ts";
import { constType } from "./rust-types.ts";
import { emitStatement } from "./statements.ts";

/** Lints that generated code trips over without anything being wrong. */
const ALLOWED_LINTS = "#![allow(dead_code, unused_mut, unused_parens, unused_variables, unused_assignments, unused_must_use)]";

/** rust`...` at the top level that starts like a Rust item. */
const RUST_ITEM = /^\s*(\/\/|#|use |pub |fn |struct |enum |impl|trait |mod |unsafe |static |const |macro_rules!|extern )/;

/** The Rust text of the whole file, still with line markers (see layout.ts). */
export function emitFile(cx: Ctx): string {
  const statements = cx.file.statements;
  const hasMain = statements.some((s) => ts.isFunctionDeclaration(s) && s.name?.text === "main");
  let items = "";
  let mainBody = "";

  for (const s of statements) {
    try {
      if (ts.isExportDeclaration(s)) continue;
      if (ts.isImportDeclaration(s)) fail(s, "Imports aren't supported yet. Keep the program in one file.");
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
      if (hasMain && e && ts.isCallExpression(e) && e.expression.getText(cx.file) === "main") continue;
      if (hasMain) fail(s, "Move this inside main().");
      mainBody += emitStatement(cx, s);
    } catch (error) {
      if (!(error instanceof CompileError)) throw error;
      cx.errors.push({ ...positionOf(cx, error.node), msg: error.message });
    }
  }

  let text = ALLOWED_LINTS + "\n\n" + items;
  if (!hasMain) text += `fn main() {\n${mainBody}}\n`;
  return text;
}
