/**
 * Errors that Ferroscript reports on the user's TypeScript code.
 *
 * When a translation step meets something Rust can't express, it calls `fail(node, message)`.
 * That throws a `CompileError` carrying the node, so the error can point at the exact
 * line and column. Statement-level code catches it, records it, and moves on to the next
 * statement, so one run reports as many problems as possible.
 */
import type ts from "typescript";

/** One problem, located in the user's .ts file. `line` 0 means "no particular line". */
export interface Diagnostic {
  line: number;
  col: number;
  msg: string;
  /** The imported .ts file it's in, relative to the main file's folder. Missing for the main file. */
  file?: string;
}

export class CompileError extends Error {
  readonly node: ts.Node;

  constructor(node: ts.Node, message: string) {
    super(message);
    this.node = node;
  }
}

/** Stop translating this statement and report `message` at `node`. */
export function fail(node: ts.Node, message: string): never {
  throw new CompileError(node, message);
}

/** The message for a crash inside Ferroscript itself (not the user's fault). */
export function internalErrorMessage(error: unknown): string {
  const detail = error instanceof Error ? error.message : String(error);
  return "Ferroscript itself broke on this line, so this is a bug in the compiler: " + detail;
}
