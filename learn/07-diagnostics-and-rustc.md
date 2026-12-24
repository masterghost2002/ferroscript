# 7. Diagnostics and rustc

A user can make a mistake at three levels, and Ferroscript has to report all three on their own `.ts` lines:

1. **TypeScript** rejects the code (a type error, or something the prelude doesn't have).
2. **Ferroscript** can't express it in Rust (`any`, `try/catch`, a union without a name...).
3. **rustc** rejects the generated Rust (mostly ownership and borrowing).

This module follows each kind of error from where it starts to the message on screen.

## 1. TypeScript's diagnostics

A `ts.Diagnostic` has a `file`, a `start` offset, a `code` and a `messageText`. We convert each one to our own small `Diagnostic` (`{ line, col, msg }`, in `src/compiler/diagnostics.ts`) right after loading (`src/compiler/program.ts:56`):

```ts
for (const d of ts.getPreEmitDiagnostics(program)) {
  if (IGNORED_TS_ERRORS.has(d.code)) continue;
  const msg = ts.flattenDiagnosticMessageText(d.messageText, "\n");
```

If there are any, `compile()` stops before analysing anything. The rest of the compiler can then trust that the code type-checks.

## 2. Our own errors: fail and CompileError

Anywhere in the emitter, a problem is one call (`src/compiler/diagnostics.ts:28`):

```ts
export function fail(node: ts.Node, message: string): never {
  throw new CompileError(node, message);
}
```

The return type `never` tells TypeScript that code after `fail(...)` can't run. So `if (!struct) fail(n, "...")` narrows `struct` to non-null below it, just like a `throw`. The error carries the node, so the message can point at its exact line and column. Module 6 shows where it's caught.

Our messages follow one style: say what's wrong in TS terms, then what to write instead. *"Rust has no try/catch. Return a Result, then use Try(...) or match(...)."*

## 3. rustc's errors, mapped back

The CLI writes `out/<name>.rs` and runs rustc with `--error-format=json`. rustc then prints one JSON object per line on stderr. We keep the errors (`src/cli/rustc.ts:51`):

```ts
d = JSON.parse(line) as RustDiagnostic;
} catch {
  continue; // not a JSON line
}
if (d.level === "error" && d.spans.length) errors.push(d);
```

Each error has a `message`, a `code` (`E0382`...), and `spans`: places in the Rust file. One span is *primary* (where the error is); the others add context ("value moved here"). Every span has a Rust line, and the line map from module 6 turns it into a TS line (`src/cli/main.ts:59`):

```ts
const primary = d.spans.find((s) => s.is_primary)!;
const context = d.spans.filter((s) => !s.is_primary && s.label).map((s) => `line ${map[s.line_start - 1]}: ${s.label}`);
```

rustc's messages talk about Rust (`&T`, `move occurs because...`). So for the common error codes we add a **tip** in TS terms, from `src/cli/tips.ts`. Some tips only make sense in some cases, so `tipFor` checks the message first (`src/cli/tips.ts:26`):

```ts
if ((code === "E0308" || code === "E0277") && !NUMBER_WORDS.test(text)) return undefined;
```

## Experiment

```
node learn/experiments/07-rustc-json.ts examples/borrow_error.ts
```

It compiles the file, runs rustc into a temp folder, and prints every span of every error with its Rust line and the TS line it maps to. You'll see E0382 with three spans: where the value was moved, where it's used after the move, and where its type is declared. Then run `node src/cli/main.ts run examples/borrow_error.ts` and compare with what the user sees.

## Exercises

1. **Real bug: the number tip always says `as i32`** (book bug 11).
   ```ts
   function half(n: i32): f64 { return n / 2; }
   ```
   rustc says *mismatched types (expected `f64`, found `i32`)*, and our tip says *convert with `x as i32`*, which is the wrong way round. *Hint:* the primary span's `label` holds "expected `f64`, found `i32`". In `tipFor`, pull the expected type out with a regex and build the tip from it: *convert with `x as f64`*.
   *Check:* `run` on the program shows `x as f64` in the `fix:` line. This is a real contribution.

2. **Real bug: a tip that can't work** (book bug 9).
   ```ts
   const jobs = [spawn(() => 1), spawn(() => 2)];
   for (const j of jobs) console.log(j.join());
   ```
   rustc gives E0507 (*cannot move out of `*j` which is behind a shared reference*), and our tip says *Use clone(...)*. But a thread handle can't be cloned: `join()` uses it up. Two levels of fix:
   - the tip: in `tipFor`, when the E0507 message mentions `JoinHandle`, say what works instead. This works today: `while (jobs.length > 0) console.log(jobs.pop()!.join());`
   - the real fix (harder): a `for...of` whose body uses the item up should loop with `into_iter()`. Look at `emitForOf` in `src/emit/loops.ts`.
   *Check:* the tip shows up for the program above, or the program runs and prints `1` and `2`.

3. **Read the raw JSON.** Change the experiment to print `JSON.stringify(d, null, 2)` for the first error. Find `children` (rustc's notes and help) and `rendered` (rustc's own pretty message). Which of them could make our messages better without making them longer?
