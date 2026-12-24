# ts2rs

Write TypeScript, get a real Rust program.

## Start

You need Node.js and Rust (https://rustup.rs).

```
npm install
node src/cli.js run examples/tour.ts     # build and run
node src/cli.js show examples/tour.ts    # only print the Rust code
node src/cli.js build examples/tour.ts   # save the .rs file and the program in out/
npm test
```

Put your own `.ts` files in this folder so your editor picks up `rust.d.ts` (autocomplete and red lines).

## How it works

1. TypeScript reads your file and checks the types.
2. ts2rs turns it into Rust.
3. `rustc` compiles that and checks memory safety. Its errors are shown on your TypeScript lines.

## What becomes what

| You write | Rust gets |
|---|---|
| `interface` with only fields | `struct` |
| `interface` with methods, `abstract class` | `trait` |
| `class` | `struct` + `impl` |
| `{ kind: "a"; ... } \| { kind: "b"; ... }` | `enum` with data |
| `"up" \| "down"` | simple `enum` |
| `switch` | `match` |
| `T \| null` | `Option<T>` |
| `throw` in a function that returns `Result` | `return Err(...)` |
| `camelCase` | `snake_case` |

`mut`, `&self` and `&mut self` are worked out for you.

## New ideas to learn

**Ownership.** Passing an object or array to a function gives it away. You can't use it afterwards unless the function only borrows it.

```ts
function show(user: Ref<User>) {}   // borrows, only reads
function rename(user: Mut<User>) {} // borrows, can change
function store(user: User) {}       // takes it for good
store(clone(user));                 // give away a copy
```

You call all of them normally. The `&` is added for you.

**Number types.** `number` is `f64`. For whole numbers write `i32`, `u64`, `usize` and so on. Convert with `x as f64`.

**Errors.** There is no try/catch. Return `Result<T, E>` with `Ok(...)` or `Err(...)`. `Try(call())` gives the value or passes the error up. `match(r, { Ok: v => ..., Err: e => ... })` handles both.

**Text.** `string` owns its text, `str` is borrowed text and good for parameters.

**Sharing.** `Box`, `Rc`, `Arc`, `RefCell`, `Mutex` and `spawn` work like in Rust: `Arc.new(Mutex.new<i32>(0))`.

**Rust derives.** Common ones are added for you. For more, put `/** @derive Copy */` above the type.

**Anything else.** Write Rust directly:

```ts
const n = rust<i32>`some_rust_call()`;
```

## Not supported yet

- Several files, imports and crates from crates.io
- async/await
- Named lifetimes, macros and `unsafe`, except inside `rust` blocks
- Operators on your own types, and associated types in traits

## Good to know

- `text.length` counts characters, not UTF-16 units like JavaScript.
- `7 / 2` is `3` for `i32` and `3.5` for `number`.
- Numbers that get too big stop the program instead of wrapping around.
- Array callbacks such as `filter` may copy items. For very hot loops, use `for`.
