# 6. Printing Rust

The `src/emit/` folder turns the tree into Rust text. It's the biggest part of the compiler, but it's built from a few simple patterns. Once you know them, every file in `emit/` reads the same way.

## The idea: one function per kind, returning a string

Each printer takes a node and returns Rust text. Bigger printers call smaller ones and glue the results with template strings. `emitExpr` in `src/emit/expressions.ts` is the dispatcher for expressions: one `switch` on `e.kind`, with big cases handed to their own module (`operators.ts`, `literals.ts`, `calls.ts`, `format.ts`). `statement()` in `src/emit/statements.ts` does the same for statements, handing control flow to `conditionals.ts`, `loops.ts` and `switch.ts`.

There's no Rust syntax tree in between. We print text directly. That keeps things short, at the cost of having to think about brackets (`parenthesize` in `src/emit/coerce.ts`) and indentation (see the layout section below).

## The `cx` context

Every printer takes `cx: Ctx` first (defined in `src/compiler/context.ts`). It holds:
- what TypeScript gave us: `checker`, `file`;
- what the analysis passes found (module 5): `decls`, `mutated`, `mutatingMethods`, `topConsts`...;
- what printing has found so far: `borrowedVars` (loop items are borrows), `unwrappedVars` (unpacked by `if let`), `counterKinds`;
- `scope`: where we are right now. That's the function being printed (for `return`), the loops around us (for `break`), and the fields unpacked by a pattern (`narrow`).

The scope changes as we go in and out of functions and loops. `withScope` swaps it in, and always puts the old one back, even when an error is thrown (`src/compiler/context.ts:82`):

```ts
const saved = cx.scope;
cx.scope = scope;
try {
  return body();
} finally {
  cx.scope = saved;
```

A function body gets a fresh scope (`src/emit/functions.ts:77`):

```ts
return withScope(cx, { fn: n, ownThis: !!ownThis, ctor: null, loops: [], narrow: new Map() }, () => `${head} {\n${prologue.join("")}${emitBody(cx, body)}}\n\n`);
```

Passing `cx` everywhere makes each function's needs visible in its signature. TypeScript's own checker does the opposite: it's one giant closure over shared variables. Both work; ours is easier to read one file at a time.

## Line markers and layout

rustc reports errors by Rust line. To show them on the user's TS line, every statement starts with an invisible marker holding its TS line (`src/emit/layout.ts:16`):

```ts
export function lineMarker(cx: Ctx, node: ts.Node): string {
  return `\u0001${positionOf(cx, node).line}\u0002`;
}
```

At the very end, `layoutRust` walks the text line by line. It reads and strips the markers, keeps the last TS line seen for each Rust line (that's the line map), and indents by counting brackets. So no printer ever tracks how deep it is.

## Error recovery

Printers report problems with `fail(node, message)`, which throws a `CompileError`. `emitStatement` catches it, records it, prints nothing for that statement, and returns, so the next statement still gets printed (`src/emit/statements.ts:38`):

```ts
try {
  return statement(cx, n, isLast);
} catch (error) {
  const at = error instanceof CompileError ? error.node : n;
```

That's why one run can list several mistakes. Any other exception is a crash inside Ferroscript itself. It's reported as a compiler bug on that line, not as the user's fault.

## Experiment

```
node learn/experiments/06-layout.ts
```

It feeds `layoutRust` a few unindented lines with markers and prints each Rust line next to the TS line it maps to. Then run `node src/cli/main.ts show examples/tour.ts` and find `lineMarker` calls in `src/emit/statements.ts` for three of the lines you see.

## Exercises

1. **Support `??=`.** `a ??= 3` on an `Option<i32>` fails with *??= isn't supported.* In `assignment()` in `src/emit/statements.ts`, print it as Rust's `a.get_or_insert(3)`. The value must fit the type *inside* the Option, so coerce it to `nonNull(cx, declaredType(cx, left))`.
   *Check:* `let a: Option<i32> = null; a ??= 3; console.log(a);` prints `Some(3)`. (The mutation pass already marks `a` as changed, because `??=` is an assignment.)

2. **Real bug: narrowing a tagged union with an early return** (book bug 4). This is a harder one.
   ```ts
   function r(s: Ref<Shape>): f64 { if (s.kind !== "circle") return 0; return s.radius; }
   ```
   It fails with *Check s.kind with a switch or if before reading "radius".* Ferroscript already handles the same idea for null: `if (x === null) return;` becomes `let Some(x) = x else { return; };` (see the `endsFlow` case in `emitIf`, `src/emit/conditionals.ts`). Do the same for a tag test with `!==`: print `let Shape::Circle { radius: s_radius } = s else { return 0.0; };`. Then make the binding visible for the *rest of the block*, not just inside the `if`. *Hints:* `variantPattern` finds the fields to bind by walking a scope node; walk the statements after the `if` instead. `withNarrowing` only lasts for one callback, so think about where the narrowing should be stored so later statements see it.
   *Check:* `r({ kind: "circle", radius: 2 })` prints `2`. Add the program to `tests/fixtures/`. This is a real contribution.

3. **Feel the recovery.** Save this as a scratch file and `show` it. Two errors are listed:
   ```ts
   function main() {
     let a: i32 = 1;
     const b = a++;
     try { console.log(1); } catch (e) { console.log(2); }
   }
   ```
   Now make `emitStatement` rethrow instead of recording (`throw error;` as the first line of its `catch`). Run it again: only the `++` error is left. The throw escaped the whole function and was caught one level up, in `emitFile`, which has its own catch per top-level statement. (Move the two bad lines out of `main()` and you get both errors again. Why?) Put `emitStatement` back.
