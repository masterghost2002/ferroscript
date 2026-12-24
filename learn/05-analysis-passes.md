# 5. Analysis passes

Some decisions can't be made while printing a line, because the answer depends on code that comes later. Before printing anything, Ferroscript reads the whole file a few times and writes down what it learns. Those are the *analysis passes*.

## The idea: why look first, print later

Take this:

```ts
let total = 0;          // must print `let mut total`...
for (const x of xs) total += x;   // ...because of this line, further down
```

When the printer reaches `let total`, it needs to know whether `total` changes *anywhere* later. Same for methods: `fn tick(&self)` or `fn tick(&mut self)` depends on the method body, but also on every method it calls. Callers that come earlier in the file need to know too. And a struct's `#[derive(...)]` depends on its field types, including fields of other structs it contains.

So `compile()` runs four passes over the whole file first, and each fills a table in `cx` (`src/compiler/compile.ts:41` and `:54`):

| Pass | File | Fills | Used for |
|---|---|---|---|
| declarations | `src/analysis/declarations.ts` | `cx.decls` | what each type becomes: struct, enum, trait |
| mutation | `src/analysis/mutation.ts` | `cx.mutated`, `cx.mutatingMethods` | `let mut`, `&mut self` |
| field types | `src/emit/derives.ts` | `cx.fieldTypeText` | `#[derive(...)]` |
| constants | `src/analysis/constants.ts` | `cx.topConsts` | file-level `pub const` |

The printers then only *read* these tables.

## Declarations: sorting the user's types

TypeScript has many ways to write a shape. Rust has a few fixed ones. The first pass sorts them. An interface with a method is a trait, any other interface is a struct (`src/analysis/declarations.ts:90`):

```ts
const hasMethods = node.members.some((m) => ts.isMethodSignature(m));
(hasMethods ? found.traits : found.structs).set(node.name.text, node);
```

Unions of string literals become simple enums. Unions of objects that share one string "tag" field (like `kind`) become enums with data. The tag search is in `taggedEnum` in the same file.

## Mutation: a fixed point

Changes spread. If `tick()` changes `this`, then `twice()`, which calls `tick()`, changes `this` too. A variable you call `twice()` on changes. If that variable is a loop item, the list changes. Changing a loop item `p.x += 1` marks the list as changed (`src/analysis/mutation.ts:88`):

```ts
const loop = decl && ts.isVariableDeclaration(decl) && ts.isForOfStatement(decl.parent.parent) ? decl.parent.parent : null;
if (loop && decl && !isPlainValue(cx, typeOf(cx, decl))) markChanged(cx, loop.expression);
```

One walk over the file can miss a link: if `twice()` is written *above* `tick()`, the walk reaches `twice` before it knows `tick` changes anything. So we walk again and again until nothing new is found (`src/analysis/mutation.ts:29`):

```ts
for (let before = -1; before !== size(); ) {
  before = size();
  walk(cx.file, (n) => findChanges(cx, n));
  shareAcrossImplementations(cx, instanceMethods);
```

Compilers call this a **fixed point**. It always stops: the sets only grow, and a file only has so many names. You'll see the same pattern in type inference, dead-code analysis and borrow checkers.

## Derives and constants

`deriveAttribute` (`src/emit/derives.ts:49`) starts from "derive everything" and drops what a field type forbids (`src/emit/derives.ts:52`):

```ts
if (!/\bdyn\b|Mutex|JoinHandle|&mut /.test(types)) derives.push("Debug", "Clone", "PartialEq");
else if (!/dyn|JoinHandle/.test(types)) derives.push("Debug");
if (derives.length > 1 && !/\bf(32|64)\b|HashMap|HashSet|RefCell/.test(types)) derives.push("Eq", "Hash");
```

It works on the *printed* Rust types, which is why that pass lives in `emit/`. Floats block `Eq` (NaN isn't equal to itself), and closures block printing and cloning.

`findTopConstants` keeps a file-level `const` only when its value is known while compiling: literals, operators and earlier constants.

## Experiment

```
node src/cli/main.ts show learn/experiments/programs/mutation.ts
```

The source has no `mut` anywhere. The Rust has `tick(&mut self)` (changes `this`), `twice(&mut self)` (calls `tick`), `let mut c` (we call `twice` on it), and `let mut items` (we `push` to it). (The `let mut n` inside `new()` is always printed that way; the constructor builds fields as locals.) Then swap the order of `tick` and `twice` in the class and run it again. The same four `mut`s appear: the fixed point catches it.

## Exercises

1. **See the fixed point matter.** In `analyzeMutation`, make the loop run only once (add a counter). Run the experiment with `twice` written above `tick`. rustc now fails with *cannot borrow `*self` as mutable*. Put the loop back.
   *Check:* `pnpm test` passes again.

2. **Real bug: generic `Copy` items are borrowed** (book bug 2).
   ```ts
   function largest<T extends PartialOrd & Copy>(items: Ref<T[]>): T {
     let best = items[0];
     for (const x of items) if (x > best) best = x;
     return best;
   }
   console.log(largest([3, 9, 2]));
   ```
   The loop prints `for x in items.iter()`, so `x` is a `&T` and `x > best` fails. Because `T` is `Copy`, it should be `.iter().copied()`. `isPlainValue` in `src/types/queries.ts` doesn't know that a type parameter with a `Copy` bound is a plain value. *Hint:* when a part of the type has the `TypeParameter` flag, read `part.symbol.declarations[0]` (a `TypeParameterDeclaration`) and look at its `constraint` (`PartialOrd & Copy`).
   *Check:* `run` prints `9`, and `pnpm test` passes. This is a real contribution.

3. **Trace a derive.** Add a field `price: f64` to a struct in a scratch program and `show` it. `Eq, Hash` disappear. Then give a struct a field of another struct type that has an `f64`. Find the code that makes the outer struct lose `Eq` too (`reachableFieldTypes`).
