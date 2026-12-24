# Learning the TypeScript compiler with Ferroscript

These modules teach the TypeScript compiler API by walking through Ferroscript's own code. Each one takes one idea (syntax trees, symbols, contextual types...) and shows where Ferroscript uses it, then has you change something real.

You don't need to know compilers. You need to know TypeScript.

## Reading order

| # | Module | You learn | Main files |
|---|---|---|---|
| 1 | [The pipeline](01-the-pipeline.md) | Program, SourceFile, TypeChecker, and why the prelude replaces lib.d.ts | `src/compiler/compile.ts`, `src/compiler/program.ts` |
| 2 | [Syntax trees](02-syntax-trees.md) | Node, SyntaxKind, type guards, walking, positions | `src/util/ast.ts` |
| 3 | [Symbols and types](03-symbols-and-types.md) | Symbol vs Type, TypeFlags, unions, the prelude's marks | `src/types/queries.ts`, `src/types/number-kinds.ts` |
| 4 | [Context and signatures](04-context-and-signatures.md) | contextual types, resolved signatures, narrowing | `src/emit/coerce.ts`, `src/emit/value-state.ts`, `src/emit/calls.ts` |
| 5 | [Analysis passes](05-analysis-passes.md) | looking at the whole file before printing, fixed points | `src/analysis/*`, `src/emit/derives.ts` |
| 6 | [Printing Rust](06-printing-rust.md) | the emit layer, the `cx` context, line markers, error recovery | `src/emit/*` |
| 7 | [Diagnostics and rustc](07-diagnostics-and-rustc.md) | TS errors, our errors, rustc's JSON, mapping lines back | `src/compiler/diagnostics.ts`, `src/cli/*` |
| 8 | [Toward the VS Code extension](08-toward-the-vscode-extension.md) | language-service plugins, what `compile()` needs to change | design only |

Modules 1 to 3 are the base. After that, any order works.

## How to use a module

1. Read it with the files it names open next to it. Every snippet says where it comes from, like `src/types/queries.ts:84`.
2. Run the experiment. They live in [`experiments/`](experiments/) and run straight from the repo root:
   ```
   node learn/experiments/03-symbols-and-types.ts
   ```
3. Do an exercise. Each one says how to check your change. The usual tools:
   ```
   node src/cli/main.ts show some-file.ts   # print the Rust Ferroscript makes
   node src/cli/main.ts run some-file.ts    # build and run it
   pnpm test                                # snapshots + every example, end to end
   pnpm typecheck                           # the compiler's own types
   ```
4. If your change alters the Rust for an existing example on purpose, refresh the snapshots with `pnpm test:update` and read the diff in `git diff tests/golden`. That diff is the best review of what you changed.

Exercises marked **real bug** are open problems found while writing the book. Fixing one is a real contribution: add a small program that shows the bug to `tests/fixtures/` (with a `.expected.txt` for its output) so it stays fixed.

## Words used everywhere

- **AST** (syntax tree): the code as a tree of nodes. `a + b` is a BinaryExpression with two children.
- **Checker**: the part of TypeScript that knows types. Ferroscript asks it questions all the time.
- **Emit**: printing the output language. For us that's Rust text.
- **`cx`**: the compilation context. Almost every function takes it first. See module 6.
