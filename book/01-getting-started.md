# 1. Getting started

Ferroscript reads a `.ts` file, checks it with TypeScript, prints it as Rust, and hands that to the Rust compiler. You get a normal program, the same one you would get if you had written the Rust yourself. This chapter installs everything, runs a first program, and sets up your editor.

## What you need

- **Node.js 22.18 or newer.** From this version Node runs `.ts` files directly, which is how Ferroscript itself runs. Check with `node --version`.
- **Rust**, installed with [rustup](https://rustup.rs). Ferroscript calls `rustc` to build your program. Check with `rustc --version`.

## Install

In the Ferroscript folder:

```
pnpm install
pnpm link --global
```

`pnpm install` gets TypeScript. `pnpm link --global` puts the `ferro` command on your path, so it works from any folder. (No pnpm yet? `npm install -g pnpm`.)

## Three commands

```
ferro run hello.ts     # build it and run it
ferro show hello.ts    # only print the Rust code
ferro build hello.ts   # save the .rs file and the program in out/
```

`run` and `build` write to an `out/` folder next to your file: `out/hello.rs` and the program `out/hello`. The program doesn't need Node or Ferroscript. It runs on its own, like any program `rustc` builds.

## Your first program

[`examples/01-hello.ts`](examples/01-hello.ts):

```ts
function greet(name: str): string {
  return `Hello, ${name}!`;
}

function main() {
  console.log(greet("Ferroscript"));
  const year: i32 = 2026;
  console.log("next year is", year + 1);
}
```

`ferro run 01-hello.ts` prints:

```
Hello, Ferroscript!
next year is 2027
```

`ferro show 01-hello.ts` prints the Rust:

```rust
pub fn greet(name: &str) -> String {
    format!("Hello, {}!", name)
}

pub fn main() {
    println!("{}", greet("Ferroscript"));
    let year: i32 = 2026;
    println!("next year is {}", year + 1);
}
```

A few things already changed. `i32` is a Rust number type (chapter 2). `str` became `&str`, which is borrowed text (also chapter 2). The template string became `format!`, and `console.log` became `println!`. The last line of `greet` lost its `return`: in Rust, a function gives back its last expression.

The program starts at `function main()`. If your file has no `main`, the code at the top level becomes `main`. That is handy for small scripts.

## How it works

1. **TypeScript** reads your file and checks the types.
2. **Ferroscript** turns it into Rust.
3. **rustc** compiles the Rust and checks memory safety. Its errors are shown on your TypeScript lines, not on the Rust.

Each step can stop you, and each one has its own kind of message. A TypeScript error ([`errors/01-type-error.ts`](examples/errors/01-type-error.ts)):

```ts
const age: u32 = "thirty";
```

```
error: Type 'string' is not assignable to type 'u32'.
  Type 'string' is not assignable to type 'number'.
  errors/01-type-error.ts:1:7
    1 | const age: u32 = "thirty";
```

A Rust error, shown on your TypeScript line ([`errors/01-given-away.ts`](examples/errors/01-given-away.ts)):

```ts
function printAll(names: string[]) {
  for (const n of names) console.log(n);
}

const names = ["Asha", "Ravi"];
printAll(names);
printAll(names);
```

```
error: use of moved value: `names` (value used here after move)
  line 6: value moved here
  line 5: move occurs because `names` has type `Vec<String>`, which does not implement the `Copy` trait
  errors/01-given-away.ts:7
    7 | printAll(names);
  fix: this value was given away earlier. Pass clone(x) the first time, or make the function take Ref<T> so it only borrows.
```

This program is fine in TypeScript, but Rust rejects it. `printAll` takes the array for good, so the second call has nothing to use. Chapter 3 explains why. For now, notice the `fix:` line. Ferroscript adds one to the Rust errors you are most likely to hit.

The third kind comes from Ferroscript itself, when you write TypeScript that has no Rust version. Those messages say what to write instead. You will see many of them in later chapters.

## Editor setup

Your editor needs to know about `i32`, `Ref`, `Option` and the rest. They live in the prelude, `prelude/rust.d.ts`, which describes every Rust idea as TypeScript types. The prelude also **replaces** the normal JavaScript library. So anything Rust can't do, such as `Promise` or `JSON`, shows up as a red line while you type, not later.

Put a `tsconfig.json` in the folder with your programs:

```json
{ "extends": "<path to ferroscript>/prelude/tsconfig.json", "include": ["*.ts"] }
```

The book's own examples use [`examples/tsconfig.json`](examples/tsconfig.json):

```json
{ "extends": "../../prelude/tsconfig.json", "include": ["**/*.ts"] }
```

Open the folder in VS Code (or any editor that uses TypeScript) and you get autocomplete and red lines that match what Ferroscript checks.

## Try it

1. Add `function square(n: i32): i32` to `01-hello.ts` and print `square(12)`.
2. Run `ferro show` and find your function in the Rust.
3. Change `const year: i32 = 2026;` to `const year: i32 = "2026";`. Which of the three steps stops you?
