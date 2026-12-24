# Ferroscript

A TypeScript dialect that compiles to Rust. The `ferro` CLI type-checks a `.ts` file with the TypeScript compiler API, prints Rust, runs `rustc`, and maps every error back to the TS line. (The folder is still named `ts2rs`, the old name.)

The owner is learning the TypeScript compiler API through this project. They review every change, so code must teach: explain the *idea* at the top of each module, name the TS API calls used, and keep functions small and well named.

## Commands

```
pnpm install                 # pnpm only, never npm or yarn
pnpm test                    # snapshot tests + end-to-end (rustc) tests, ~30s
pnpm test:update             # rewrite snapshots after an INTENDED output change; review git diff
pnpm typecheck               # tsc on the compiler source
node src/cli/main.ts show <file.ts>    # print the Rust (or: ferro show, after pnpm link --global)
node src/cli/main.ts run <file.ts>     # compile and run
```

## Rules

- **100% TypeScript, no JavaScript files.** Node (>= 22.18) runs `.ts` directly by stripping types, so only erasable syntax is allowed (`erasableSyntaxOnly`): no `enum`, no `namespace`, no constructor parameter properties. Relative imports end in `.ts`; type-only imports use `import type`.
- **No single file does everything.** Each module owns one concern (see the map below). If a file grows past ~300 lines or mixes concerns, split it.
- **Pass the context explicitly.** Translation functions take `cx: Ctx` (src/compiler/context.ts) as their first parameter. No module-level mutable state.
- **Comment the why and the idea.** Each module starts with a block comment: what it does, TS → Rust examples, and the TS compiler API it uses. Inline comments explain non-obvious decisions, not syntax.
- **User-facing messages** (`fail(node, "...")`) are short, plain English, and say what to write instead.
- **Every output change is deliberate.** Snapshot tests in tests/golden/ hold the exact Rust for every program. A refactor must leave them unchanged. A feature or fix updates them with `pnpm test:update`, and the diff gets reviewed.
- **Every book example is a test.** Programs in book/examples/ must run and match their `.expected.txt`; files in book/examples/errors/ must fail.
- **Git:** remote is the owner's personal GitHub, `git@github-personal:masterghost2002/ferroscript.git`, and the repo-local email is the noreply address (already configured). Work on a branch and commit only explicit paths; background agents never run git.

## Where things live

| Concern | Module |
|---|---|
| Pipeline (load → analyse → emit → layout) | src/compiler/compile.ts |
| Which file is which Rust module | src/compiler/modules.ts |
| Shared state, scopes | src/compiler/context.ts |
| User's types → enum/struct/trait | src/analysis/declarations.ts |
| What needs `mut` / `&mut self` | src/analysis/mutation.ts |
| Type checker questions, prelude markers | src/types/queries.ts |
| i32 vs f64 vs usize | src/types/number-kinds.ts |
| `a + b` on user types → their `add()` method | src/types/operator-methods.ts |
| Type annotations → Rust types | src/emit/rust-types.ts |
| Fitting a value into a slot (borrow, Some, Box, to_string) | src/emit/coerce.ts |
| Expressions / operators / literals / calls / std methods | src/emit/{expressions,operators,literals,calls,stdlib}.ts |
| Statements / if / loops / switch | src/emit/{statements,conditionals,loops,switch}.ts |
| `import` → `use` | src/emit/imports.ts |
| Functions / classes / type declarations / derives | src/emit/{functions,classes,type-decls,derives}.ts |
| Indentation and the TS line map | src/emit/layout.ts |
| CLI, rustc JSON errors, tips | src/cli/ |
| The dialect's types (what users can write) | prelude/rust.d.ts |

## Docs

- book/: user guide for TS developers. Every sample is real and verified.
- learn/: modules that teach the TS compiler API through this code.
- conformance/: Rust by Example programs ported to Ferroscript. The pass rate is the project's progress measure (goal: 98%).

Skills in .claude/skills/ hold the step-by-step workflows: add-language-feature, write-book-chapter, port-conformance-program, teach-compiler-concept.
