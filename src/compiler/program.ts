/**
 * Step 1 of compiling: let TypeScript parse and type-check the user's file.
 *
 * TS compiler API used here:
 * - `ts.createProgram(files, options)` reads the files, parses each into a `ts.SourceFile`
 *   (the root of its syntax tree) and links them together.
 * - `program.getTypeChecker()` gives the `ts.TypeChecker`. It answers questions like
 *   "what type is this expression?" and "which declaration does this name point to?".
 * - `ts.getPreEmitDiagnostics(program)` collects every syntax and type error.
 * - `program.getSourceFiles()`: the files TypeScript loaded. Besides ours and the prelude, that
 *   is every file reached through an `import`, so we get the whole program from one file name.
 *
 * We load the prelude (prelude/rust.d.ts) instead of JavaScript's standard library, so
 * TypeScript itself flags anything that has no Rust meaning.
 */
import ts from "typescript";
import { fileURLToPath } from "node:url";
import { isDefinedOperatorError } from "../types/operator-methods.ts";
import { relativeName } from "./context.ts";
import type { Diagnostic } from "./diagnostics.ts";

/** The type declarations that describe Rust to TypeScript. */
export const PRELUDE_PATH = fileURLToPath(new URL("../../prelude/rust.d.ts", import.meta.url));

/** Must match prelude/tsconfig.json, so the editor shows the same errors as the compiler. */
const COMPILER_OPTIONS: ts.CompilerOptions = {
  strict: true,
  noLib: true,
  noEmit: true,
  target: ts.ScriptTarget.ES5,
  ignoreDeprecations: "5.0",
  types: [],
  moduleDetection: ts.ModuleDetectionKind.Force,
  // NestJS-style decorators (@Tuple, @Derive). The newer standard decorators need types
  // from JavaScript's library, which the prelude replaces.
  experimentalDecorators: true,
  // `import { x } from "./money.ts"` as well as "./money". Allowed because nothing is emitted.
  allowImportingTsExtensions: true,
};

/**
 * TypeScript errors that are fine in Ferroscript.
 * 2352: "Conversion of type X to type Y may be a mistake". `x as f64` is a normal Rust number cast.
 */
const IGNORED_TS_ERRORS = new Set([2352]);

export interface LoadedProgram {
  program: ts.Program;
  checker: ts.TypeChecker;
  /** Undefined when the file doesn't exist. */
  sourceFile: ts.SourceFile | undefined;
  /** The user's files: the main one first, then every file it imports (directly or not). */
  files: ts.SourceFile[];
  /** TypeScript's own errors, already moved to 1-based line/column. */
  diagnostics: Diagnostic[];
}

export function loadProgram(file: string): LoadedProgram {
  const program = ts.createProgram([PRELUDE_PATH, file], COMPILER_OPTIONS);
  const checker = program.getTypeChecker();
  const sourceFile = program.getSourceFile(file);
  const files = sourceFile ? [sourceFile, ...program.getSourceFiles().filter((f) => f !== sourceFile && !f.isDeclarationFile)] : [];
  const diagnostics: Diagnostic[] = [];
  for (const d of sourceFile ? ts.getPreEmitDiagnostics(program) : []) {
    if (IGNORED_TS_ERRORS.has(d.code)) continue;
    if (d.file && files.includes(d.file) && isDefinedOperatorError(checker, d.file, d)) continue; // `a + b` where a's class has add()
    const msg = ts.flattenDiagnosticMessageText(d.messageText, "\n");
    if (d.file && files.includes(d.file) && d.start !== undefined) {
      const p = d.file.getLineAndCharacterOfPosition(d.start);
      const where = { line: p.line + 1, col: p.character + 1, msg };
      diagnostics.push(d.file === sourceFile ? where : { ...where, file: relativeName(sourceFile!, d.file) });
    } else {
      diagnostics.push({ line: 0, col: 0, msg });
    }
  }
  return { program, checker, sourceFile, files, diagnostics };
}
