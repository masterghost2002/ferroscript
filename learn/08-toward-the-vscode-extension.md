# 8. Toward the VS Code extension

The goal: while you type a Ferroscript file in VS Code, its mistakes show up as red squiggles, Ferroscript's own errors as well as TypeScript's. *"`any` has no meaning in Rust"* should appear under the `any`, not only after you run `ferro`. This module is a design, not code. It explains the pieces and what `compile()` has to change first.

## The idea: piggyback on TypeScript's language server

VS Code doesn't type-check `.ts` files itself. It runs **tsserver**, TypeScript's language server, and asks it for completions, errors, hovers and so on. tsserver supports **plugins**: a plugin gets the real `LanguageService` and can wrap any of its methods.

So the cheapest Ferroscript extension is a tsserver plugin that wraps one method, `getSemanticDiagnostics(fileName)` (declared at `node_modules/typescript/lib/typescript.d.ts:10147`). That's the method VS Code calls to get the red squiggles for a file. The wrapper:

1. calls the original method and keeps TypeScript's own errors;
2. if there are none, asks the program for this file's `SourceFile` (`info.languageService.getProgram()`) and runs Ferroscript's analysis and emit on it;
3. turns each Ferroscript error into a `ts.Diagnostic` and appends it.

A plugin's `create(info)` receives a `ts.server.PluginCreateInfo` with `languageService`, `languageServiceHost`, `project` and a `config` object from the tsconfig (`typescript.d.ts:2835`). A VS Code extension ships the plugin and registers it under `contributes.typescriptServerPlugins` in its `package.json`, so users don't have to edit their tsconfig.

Why this design is good for us:
- **No second parser or checker.** tsserver already holds a fresh Program with the user's *unsaved* text. We reuse it.
- **Same settings.** The user's tsconfig extends `prelude/tsconfig.json`, so the editor's Program loads the prelude, just like `loadProgram` does.
- **Fast enough.** TypeScript's checking is the slow part of `compile()` (time it in module 1, exercise 3), and tsserver has already done it. Our own passes only walk the tree a few times.

rustc is different. It takes about a second, so it doesn't belong in the keystroke loop. It can run on save, in the extension, and its errors go through the same line map (module 7).

## What compile() has to change

**1. Take a Program, not a path.** Today `compile(file)` creates its own Program (`src/compiler/compile.ts:34`):

```ts
const loaded = loadProgram(file);
if (!loaded.sourceFile) return { errors: [{ line: 0, col: 0, msg: "File not found: " + file }] };
if (loaded.diagnostics.length) return { errors: loaded.diagnostics };
```

Split it in two. A `compileSourceFile(checker, sourceFile)` does analysis, emit and layout. `compile(path)` stays as a small wrapper that loads the file and calls it. The CLI and the tests keep using `compile`; the plugin calls `compileSourceFile` with tsserver's own checker.

**2. Report spans, not just line and column.** Editors place a squiggle with an offset and a length. A `ts.Diagnostic` needs `file`, `start`, `length`, `category`, `code` and `messageText`. Ours only has `line`, `col`, `msg`. The node is right there when the error happens, so it's cheap to keep: `node.getStart(file)` and `node.getWidth(file)`. Keep `line`/`col` too, since the CLI prints them.

**3. Give our errors an identity.** Set `source: "ferroscript"` and use our own code range (for example 9000 and up), so users can tell our errors from TypeScript's, and so future quick fixes can find them.

**4. No global state.** This already holds. Each call builds a fresh `cx`, so two files (or two runs on the same file) can't leak into each other. This is the payoff of the "pass `cx` everywhere" choice in module 6.

Later, the same plugin can offer more: a hover that shows the Rust for the line under the cursor (the line map in reverse), and quick fixes such as "wrap in clone()".

## Experiment

```
node learn/experiments/08-offsets.ts tests/fixtures/errors/borrowed.ts
```

It compiles a file with a known mistake, then turns each error's line and column into an offset with `sourceFile.getPositionOfLineAndCharacter(line - 1, col - 1)` and prints the text at that offset. That's the conversion a plugin would do today, and the one change 2 above makes unnecessary.

## Exercises

1. **Real gap: spans in our diagnostics.** Add `start` and `length` to `Diagnostic` in `src/compiler/diagnostics.ts` and fill them wherever a `CompileError` is caught: `emitStatement` in `src/emit/statements.ts` and `emitFile` in `src/emit/file.ts`. Then use them in the experiment instead of converting.
   *Check:* the experiment prints the same offsets. The snapshots store errors, so `pnpm test` will fail; run `pnpm test:update` and read the diff. Only the snapshots that have errors should change. This is a real contribution to the extension.

2. **Real gap: compile a SourceFile.** Do change 1 above: split `compile()` into `compile(path)` and `compileSourceFile(checker, sourceFile)`, and export the new function from `src/index.ts`.
   *Check:* `pnpm test` passes unchanged. Then write a scratch script that builds its own Program with `ts.createProgram([PRELUDE_PATH, file], options)` (export `COMPILER_OPTIONS` from `src/compiler/program.ts` to get the same settings) and calls `compileSourceFile`. It should print the same Rust as `ferro show`.

3. **Read the plugin API.** In `node_modules/typescript/lib/typescript.d.ts`, find `PluginCreateInfo`, `PluginModule` and `LanguageService.getSemanticDiagnostics`. Write down, in plain words, the 10 lines a plugin's `create(info)` would need. Don't build it yet. That's the first step of the extension.
