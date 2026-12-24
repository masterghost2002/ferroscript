/**
 * compile(): one TypeScript file in, Rust source out.
 *
 * The pipeline, in order:
 *   1. load      TypeScript parses and type-checks the file       compiler/program.ts
 *   2. analyse   find the user's types                            analysis/declarations.ts
 *                work out what needs `mut`                        analysis/mutation.ts
 *                note each struct's field types (for derives)     emit/derives.ts
 *                find file-level constants                        analysis/constants.ts
 *   3. emit      print Rust, statement by statement               emit/file.ts (and the rest of emit/)
 *   4. layout    indent, and map Rust lines back to TS lines      emit/layout.ts
 *
 * Any step can add errors; if there are any after a step, we stop and return them.
 */
import { findDeclarations } from "../analysis/declarations.ts";
import { findTopConstants } from "../analysis/constants.ts";
import { analyzeMutation } from "../analysis/mutation.ts";
import { collectFieldTypes } from "../emit/derives.ts";
import { emitFile } from "../emit/file.ts";
import { layoutRust } from "../emit/layout.ts";
import { emptyScope, type Ctx } from "./context.ts";
import type { Diagnostic } from "./diagnostics.ts";
import { loadProgram } from "./program.ts";

export interface CompileResult {
  /** The Rust program. Missing when there are errors. */
  rust?: string;
  /** `map[i]` = the TypeScript line that Rust line i + 1 came from. */
  map?: number[];
  errors: Diagnostic[];
}

export function compile(file: string): CompileResult {
  const loaded = loadProgram(file);
  if (!loaded.sourceFile) return { errors: [{ line: 0, col: 0, msg: "File not found: " + file }] };
  if (loaded.diagnostics.length) return { errors: loaded.diagnostics };

  const cx: Ctx = {
    checker: loaded.checker,
    file: loaded.sourceFile,
    decls: findDeclarations(loaded.sourceFile),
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

  const text = emitFile(cx);
  if (cx.errors.length) return { errors: cx.errors };
  const { rust, map } = layoutRust(text);
  return { rust, map, errors: [] };
}
