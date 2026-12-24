# 1. The pipeline

Ferroscript doesn't parse TypeScript itself. It asks the real TypeScript compiler to do that, plus all the type checking, and then walks the result to print Rust. So the first thing to learn is what TypeScript hands back.

## The idea

`compile()` in `src/compiler/compile.ts` is the whole compiler in about 30 lines. It runs four steps in order:

1. **load**: TypeScript parses the file and checks its types.
2. **analyse**: look over the whole file once to find types, mutations and constants.
3. **emit**: print Rust, statement by statement.
4. **layout**: indent the Rust and build a map from Rust lines back to TS lines.

If a step finds errors, we stop there and return them.

## Program, SourceFile, TypeChecker

TypeScript gives you three objects. You'll meet them in every module.

- **`ts.Program`**: a set of files that were read, parsed and linked together. Linking matters: a name in one file can point at a declaration in another (our user file uses `i32` from the prelude).
- **`ts.SourceFile`**: the parsed form of one file. It's the root node of that file's syntax tree (module 2).
- **`ts.TypeChecker`**: the expert you ask questions. "What type is this?" "What does this name refer to?" (modules 3 and 4).

From `src/compiler/program.ts:48`:

```ts
const program = ts.createProgram([PRELUDE_PATH, file], COMPILER_OPTIONS);
const checker = program.getTypeChecker();
const sourceFile = program.getSourceFile(file);
```

`createProgram` gets two files: the prelude and the user's file. Parsing happens right away. Type checking is lazy: the checker works out a type when someone asks for it, or when you ask for the errors.

Errors come from `getPreEmitDiagnostics`, which runs the parser and checker checks together (`src/compiler/program.ts:53`):

```ts
for (const d of ts.getPreEmitDiagnostics(program)) {
  if (IGNORED_TS_ERRORS.has(d.code)) continue;
  const msg = ts.flattenDiagnosticMessageText(d.messageText, "\n");
```

`messageText` can be a chain ("X is not assignable to Y" with reasons nested under it). `flattenDiagnosticMessageText` turns the chain into indented lines. Error 2352 is skipped because `x as f64` is a fine number cast in Rust, even though TS thinks it looks odd.

## Why the prelude replaces lib.d.ts

Normally TypeScript loads `lib.d.ts`: `Array`, `String`, `Promise`, `JSON`, the DOM... We turn that off with `noLib: true` and load `prelude/rust.d.ts` instead. It's a small file that says, in TS types, what exists in Rust:

```ts
type i32 = number & { __rs?: "i32" }; type u32 = number & { __rs?: "u32" };   // prelude/rust.d.ts:7
```

This trick gives us two things for free:

1. **Red lines for anything Rust can't do.** `Promise` doesn't exist, so `async` code fails to type-check before Ferroscript even runs. `"x".trimStart()` is an error because the prelude's `String` doesn't list `trimStart`.
2. **Rust ideas the checker understands.** `i32`, `Ref<T>`, `Box<T>` are real TS types, so TS checks that you use them consistently. Module 3 shows how we read them back.

The editor uses the same settings through `prelude/tsconfig.json`, so you see the same red lines while typing.

The analyse and emit steps come from `src/compiler/compile.ts:54`:

```ts
analyzeMutation(cx);
collectFieldTypes(cx);
findTopConstants(cx);
```

Module 5 covers those passes and module 6 covers emitting.

## Experiment

```
node learn/experiments/01-pipeline.ts examples/tour.ts
```

It prints the files in the program (`rust.d.ts`, `tour.ts`, and nothing else, because there's no lib), the number of TS errors, and every top-level statement with its `SyntaxKind` and the type the checker gives its name. Try it on `tests/fixtures/errors/tsdiag.ts` to see an error counted. (A `const` line shows up as `FirstStatement`, not `VariableStatement`. Module 2 explains that odd name.)

## Exercises

1. **Add `trimStart()`.** Right now `console.log("  hi".trimStart())` fails with *Property 'trimStart' does not exist*. Add `trimStart(): string;` to the `String` interface in `prelude/rust.d.ts`. Run `show` again: now TS is happy, and Ferroscript says `.trimStart() isn't supported yet`. That's the second layer. Add a case to `textMethod` in `src/emit/stdlib.ts` that prints `.trim_start().to_string()`.
   *Check:* `node src/cli/main.ts run` on the one-liner prints `hi`.

2. **Real bug: `clone()` of an optional value** (book bug 8). This fails to type-check:
   ```ts
   interface U { email: Option<string> }
   const u: U = { email: "a@b" };
   const e = clone(u.email);
   ```
   The prelude says `clone<T>(x: Ref<T>): T`, and TS can't fit `string | null` into `T & { __ref?: true }`. *Hint:* add a second overload for `Option<T>` in the prelude. The emitter already prints `clone(x)` as `x.clone()`, which works on a Rust `Option`. *Check:* `run` prints `Some("a@b") Some("a@b")`. Add the program to `tests/fixtures/`. Fixing this is a real contribution.

3. **Count the time.** Wrap `loadProgram` and `emitFile` in `compile()` with `performance.now()` and print both for `examples/bank.ts`. Which step is slow: TypeScript, or our own code? (Remove the timing afterwards.)
