/**
 * compile(): one TypeScript file in, Rust source out. When the file imports others, each of them
 * becomes a Rust module file too (compiler/modules.ts), returned in `modules`.
 *
 * The pipeline, in order:
 *   1. load      TypeScript parses and type-checks the files      compiler/program.ts
 *   2. analyse   find the user's types                            analysis/declarations.ts
 *                work out what needs `mut`                        analysis/mutation.ts
 *                note each struct's field types (for derives)     emit/derives.ts
 *                find file-level constants                        analysis/constants.ts
 *   3. emit      print Rust, file by file, statement by statement emit/file.ts (and the rest of emit/)
 *   4. layout    indent, and map Rust lines back to TS lines      emit/layout.ts
 *
 * Any step can add errors; if there are any after a step, we stop and return them.
 */
import { findDeclarations } from "../analysis/declarations.ts";
import { findTopConstants } from "../analysis/constants.ts";
import { analyzeMutation } from "../analysis/mutation.ts";
import { collectFieldTypes } from "../emit/derives.ts";
import { emitFile, moduleLines } from "../emit/file.ts";
import { layoutRust } from "../emit/layout.ts";
import { emptyScope, type Ctx } from "./context.ts";
import { relativeName } from "./context.ts";
import type { Diagnostic } from "./diagnostics.ts";
import { moduleFiles } from "./modules.ts";
import { loadProgram } from "./program.ts";

export interface CompileResult {
  /** The Rust program. Missing when there are errors. */
  rust?: string;
  /** `map[i]` = the TypeScript line that Rust line i + 1 came from. */
  map?: number[];
  /** The other Rust files, when the program imports other .ts files. Missing for one file. */
  modules?: RustModule[];
  errors: Diagnostic[];
}

/** One more Rust file, for an imported .ts file (or a folder of them). */
export interface RustModule {
  /** Where it goes, next to the main .rs file: `shop/money.rs`. */
  path: string;
  rust: string;
  map: number[];
  /** The .ts file it came from, relative to the main file's folder. Missing for a bare folder. */
  source?: string;
}

export function compile(file: string): CompileResult {
  const loaded = loadProgram(file);
  if (!loaded.sourceFile) return { errors: [{ line: 0, col: 0, msg: "File not found: " + file }] };
  if (loaded.diagnostics.length) return { errors: loaded.diagnostics };

  const cx: Ctx = {
    checker: loaded.checker,
    files: loaded.files,
    file: loaded.sourceFile,
    decls: findDeclarations(loaded.files),
    mutated: new Set(),
    mutatingMethods: new Set(),
    fieldTypeText: new Map(),
    topConsts: new Map(),
    borrowedVars: new Set(),
    unwrappedVars: new Set(),
    unwrappedFields: new Set(),
    counterKinds: new Map(),
    scope: emptyScope(),
    labelCount: 0,
    errors: [],
  };
  analyzeMutation(cx);
  collectFieldTypes(cx);
  findTopConstants(cx);

  const printed = moduleFiles(loaded.files).map((m) => ({
    module: m,
    // Each file is printed with its own `file`; everything the analysis found is shared.
    ...layoutRust(m.source ? emitFile({ ...cx, file: m.source }, m) : moduleLines(m)),
  }));
  if (cx.errors.length) return { errors: cx.errors };
  const [root, ...rest] = printed;
  const result: CompileResult = { rust: root.rust, map: root.map, errors: [] };
  if (rest.length) {
    result.modules = rest.map(({ module, rust, map }) => ({
      path: module.path.join("/") + ".rs",
      rust,
      map,
      ...(module.source && { source: relativeName(loaded.sourceFile!, module.source) }),
    }));
  }
  return result;
}
