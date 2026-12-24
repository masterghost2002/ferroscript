/**
 * Ferroscript as a library: `import { compile } from "ferroscript"`.
 * The CLI (src/cli) and, later, the VS Code extension both build on this.
 */
export { compile, type CompileResult } from "./compiler/compile.ts";
export type { Diagnostic } from "./compiler/diagnostics.ts";
export { PRELUDE_PATH } from "./compiler/program.ts";
