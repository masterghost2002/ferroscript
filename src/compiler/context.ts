/**
 * The compilation context: everything the translation steps share while compiling one file.
 *
 * Almost every function in the compiler takes it as its first parameter, named `cx`.
 * Passing it explicitly (instead of hiding it in module-level variables) means a function's
 * signature tells you what it depends on, and two compilations can never mix their state.
 * (TypeScript's own checker does the opposite: it is one giant closure. Both work.)
 *
 * A program can be several files (`import`). The analysis passes look at all of them at once,
 * then each file is printed with its own copy of the context whose `file` is that file.
 *
 * The fields are filled in order by compile():
 *   1. checker, files, file      from TypeScript              (compiler/program.ts)
 *   2. decls                     the user's types             (analysis/declarations.ts)
 *   3. mutated, mutatingMethods  what needs `mut`             (analysis/mutation.ts)
 *   4. fieldTypeText             input for #[derive(...)]     (analysis/derives.ts)
 *   5. topConsts                 file-level constants         (analysis/constants.ts)
 *   6. everything else           state while printing Rust    (emit/*)
 */
import path from "node:path";
import type ts from "typescript";
import type { Declarations } from "../analysis/declarations.ts";
import type { Diagnostic } from "./diagnostics.ts";

/** A loop being printed. Labels are set when `continue` needs Rust's labelled-block trick. */
export interface LoopFrame {
  breakLabel?: string;
  continueLabel?: string;
}

/** What `break` would leave: a loop, or a `switch` (Rust's `match` has no `break`). */
export type BreakTarget = LoopFrame | "switch";

/** Where we are inside the code being printed. Swapped with withScope(). */
export interface Scope {
  /** The function whose body is being printed. Return statements read its return type. */
  fn: ts.SignatureDeclaration | null;
  /** True in a method declared `this: Own<Self>`: there `self` is owned, not borrowed. */
  ownThis: boolean;
  /** Inside a constructor: the fields already given a value (they're plain local variables there). */
  ctor: Set<string> | null;
  /** The loops (and switches) around the current statement, innermost last. */
  loops: BreakTarget[];
  /**
   * Fields unpacked by an `if let` / `match` pattern.
   * Key: the object's source text (`shape`, `this.head`). Value: field name → Rust binding.
   * Inside `case "circle":` the field `shape.radius` is read through the binding `shape_radius`.
   */
  narrow: Map<string, Map<string, string>>;
}

export interface Ctx {
  readonly checker: ts.TypeChecker;
  /** Every file of the user's program: the main file first, then the ones it imports. */
  readonly files: readonly ts.SourceFile[];
  /** The file being printed. */
  readonly file: ts.SourceFile;
  readonly decls: Declarations;

  /** Variables that are changed after they're declared, so they need `let mut`. */
  readonly mutated: Set<ts.Symbol>;
  /** Methods that change `this`, so they take `&mut self` instead of `&self`. */
  readonly mutatingMethods: Set<ts.Node>;
  /** Struct/enum name → the Rust text of all its field types. Decides the derives. */
  readonly fieldTypeText: Map<string, string>;
  /** File-level `const`s that become Rust `const` items → their SHOUTING_CASE name. */
  readonly topConsts: Map<ts.Symbol, string>;

  /** Variables that hold a borrow although their TS type doesn't say so (loop items, callback params). */
  readonly borrowedVars: Set<ts.Symbol>;
  /** `T | null` variables already unpacked by `if let Some(x) = x`, so they're plain `T` here. */
  readonly unwrappedVars: Set<ts.Symbol>;
  /** The same for fields: `if (this.next !== null)` unpacks `this.next` inside the block. */
  readonly unwrappedFields: Set<ts.Symbol>;
  /** `for (let i = 0; ...)` counters → the number type picked for them. */
  readonly counterKinds: Map<ts.Symbol, string>;

  scope: Scope;
  /** Counter for unique loop labels ('loop1, 'step1, ...). */
  labelCount: number;
  readonly errors: Diagnostic[];
}

export function emptyScope(): Scope {
  return { fn: null, ownThis: false, ctor: null, loops: [], narrow: new Map() };
}

/** Run `body` with `scope` as the current scope, then put the old one back (even on error). */
export function withScope<T>(cx: Ctx, scope: Scope, body: () => T): T {
  const saved = cx.scope;
  cx.scope = scope;
  try {
    return body();
  } finally {
    cx.scope = saved;
  }
}

/**
 * 1-based line and column of a node (or a raw text offset in the file being printed), plus the
 * file when it isn't the main one. Spread it into a Diagnostic: `{ ...positionOf(cx, node), msg }`.
 */
export function positionOf(cx: Ctx, at: ts.Node | number): { line: number; col: number; file?: string } {
  const file = typeof at === "number" ? cx.file : at.getSourceFile();
  const offset = typeof at === "number" ? at : at.getStart(file);
  const p = file.getLineAndCharacterOfPosition(offset);
  const where = { line: p.line + 1, col: p.character + 1 };
  return file === cx.files[0] ? where : { ...where, file: relativeName(cx.files[0], file) };
}

/** `shop/money.ts`: a file's path from the main file's folder, with `/` on every system. */
export function relativeName(main: ts.SourceFile, file: ts.SourceFile): string {
  return path.relative(path.dirname(main.fileName), file.fileName).split(path.sep).join("/");
}
