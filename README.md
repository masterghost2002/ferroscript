# Ferroscript

Write TypeScript, get a real Rust program.

Ferroscript takes a `.ts` file, checks it with TypeScript, translates it to Rust, and compiles that with `rustc`. You write the TypeScript you already know, plus a few types for Rust ideas (`i32`, `Ref<T>`, `Result<T, E>`). Every error, including Rust's ownership errors, is reported on your TypeScript line.

```ts
type Shape =
  | { kind: "circle"; radius: f64 }
  | { kind: "rect"; width: f64; height: f64 }
  | { kind: "empty" };

function area(shape: Ref<Shape>): f64 {
  switch (shape.kind) {
    case "circle": return Math.PI * shape.radius ** 2;
    case "rect": return shape.width * shape.height;
    case "empty": return 0;
  }
}
```

becomes (from `ferro show examples/tour.ts`)

```rust
pub fn area(shape: &Shape) -> f64 {
    match shape {
        Shape::Circle { radius: shape_radius } => {
            return std::f64::consts::PI * (*shape_radius).powf(2.0);
        }
        Shape::Rect { width: shape_width, height: shape_height } => {
            return *shape_width * *shape_height;
        }
        Shape::Empty => {
            return 0.0;
        }
    }
}
```

## Start

You need Node.js 22.18 or newer, [pnpm](https://pnpm.io) and Rust ([rustup.rs](https://rustup.rs)).

```
pnpm install
pnpm link --global              # puts the `ferro` command on your path

ferro run examples/tour.ts      # build and run
ferro show examples/tour.ts     # only print the Rust code
ferro build examples/tour.ts    # save the .rs file and the program in out/
```

To get red lines in your editor, put your programs in a folder with this `tsconfig.json`:

```json
{ "extends": "<path to ferroscript>/prelude/tsconfig.json", "include": ["*.ts"] }
```

## Learn the language

**[The Ferroscript Book](book/README.md)** explains every feature for TypeScript developers: numbers and text, ownership, structs and traits, enums, Option and Result, collections, closures and threads, and the escape hatch for raw Rust. Every example in it is a real program that the tests run.

## Work on the compiler

The compiler is about 4,000 lines of commented TypeScript, split into small modules. There's no JavaScript in the repo: Node runs the `.ts` files directly.

```
src/
  compiler/   compile() pipeline, the shared context, diagnostics, loading the TS program
  analysis/   passes that run before printing: declarations, what needs `mut`, constants
  types/      questions for the type checker, number kinds, the prelude's names
  emit/       printing Rust: expressions, operators, calls, statements, loops, declarations
  cli/        the `ferro` command and rustc error mapping
  util/       AST and naming helpers
prelude/      rust.d.ts: Rust's ideas described as TypeScript types
book/         the user guide, with its example programs
learn/        modules for learning the TypeScript compiler API through this codebase
conformance/  Rust by Example ported to Ferroscript: the scoreboard for what's supported
tests/        snapshot tests (exact Rust output) and end-to-end tests (rustc + run)
```

```
pnpm test           # snapshot + end-to-end tests
pnpm test:update    # accept intended output changes, then review them in git diff
pnpm typecheck      # type-check the compiler itself
```

Start with [learn/README.md](learn/README.md) for a guided tour of the compiler.

## Status

Ferroscript is young. It follows your imports across files (each becomes a Rust module), with no crates, async or macros yet, and writes a single lifetime `'a` where borrows need one (raw `rust` blocks cover the gaps). The [conformance scoreboard](conformance/) shows how much of Rust by Example it can express today.
