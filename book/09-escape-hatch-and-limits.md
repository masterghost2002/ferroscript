# 9. Escape hatch and limits

Ferroscript covers the TypeScript you write most days, not all of Rust. When you need something it doesn't cover, you can write Rust directly with `` rust`...` ``, and ask for extra derives with `@derive`. This chapter shows both, then lists what isn't supported yet and the small differences worth knowing.

## Raw Rust: `` rust`...` ``

It works in three places:

| Where | What it does |
|---|---|
| at the top of the file | adds Rust items: `fn`, `struct`, `impl`, `use`, ... |
| as a value: `` rust<i32>`...` `` | a Rust expression; the type tells TypeScript what it gives |
| as a statement | a line of Rust |

Inside, `${x}` puts in a TypeScript expression, written as Rust. `${mut(items)}` passes `&mut items` and also tells Ferroscript that `items` changes, so it gets `mut`. `${ref(x)}` passes `&x`.

Remember that names become `snake_case`. Your Rust code calls `first_word`, not `firstWord`, and a field `userName` is `user_name`.

## `@Derive` and `@derive`

Ferroscript adds the common derives for you (chapter 4). For more, put `@Derive(...)` on a class, or a comment above an interface or `type` (TypeScript doesn't allow decorators there):

```ts
@Derive(Copy, PartialOrd)
class Meters { constructor(public value: f64) {} }

/** @derive Copy */
interface Point { x: i32; y: i32 }
```

`Copy` makes a type copy instead of move, like a number. It only works when every field can be copied: numbers, booleans, `char`, simple enums and other `Copy` types, but not `string` or arrays. You can list several: `@Derive(Copy, Default)` or `/** @derive Copy, Default */`. `@Derive` accepts the traits Rust can derive: `Clone`, `Copy`, `Debug`, `Default`, `PartialEq`, `Eq`, `PartialOrd`, `Ord` and `Hash`.

## What you write, what Rust gets

[`examples/09-escape-hatch.ts`](examples/09-escape-hatch.ts):

```ts
/** @derive Copy */
interface Point { x: i32; y: i32 }

interface Item { name: string; price: f64 }

rust`
fn first_word(text: &str) -> &str {
    text.split(' ').next().unwrap_or("")
}

fn keep_cheap(items: &mut Vec<Item>) {
    items.retain(|i| i.price < 5.0);
}
`;

function main() {
  const word = rust<string>`first_word("hello world").to_string()`;
  const n: i32 = 7;
  const cube = rust<i32>`${n}.pow(3)`;
  console.log(word, cube);
  rust`println!("Rust can print too: {:>5}|", ${n})`;

  const p: Point = { x: 1, y: 2 };
  const q = p;
  console.log(p, q);

  const items: Item[] = [{ name: "pen", price: 2 }, { name: "book", price: 12 }, { name: "cup", price: 4 }];
  rust`keep_cheap(${mut(items)})`;
  console.log(items.map(i => clone(i.name)));
}
```

```rust
#[derive(Debug, Clone, PartialEq, Eq, Hash, Copy)]
pub struct Point {
    pub x: i32,
    pub y: i32,
}

fn first_word(text: &str) -> &str {
    text.split(' ').next().unwrap_or("")
}

fn keep_cheap(items: &mut Vec<Item>) {
    items.retain(|i| i.price < 5.0);
}

pub fn main() {
    let word = first_word("hello world").to_string();
    let n: i32 = 7;
    let cube = n.pow(3);
    println!("{} {}", word, cube);
    println!("Rust can print too: {:>5}|", n);
    let p: Point = Point { x: 1, y: 2 };
    let q = p;
    println!("{:?} {:?}", p, q);
    let mut items: Vec<Item> = vec![Item { name: "pen".to_string(), price: 2.0 }, Item { name: "book".to_string(), price: 12.0 }, Item { name: "cup".to_string(), price: 4.0 }];
    keep_cheap(&mut items);
    println!("{:?}", items.iter().map(|i| i.name.clone()).collect::<Vec<_>>());
}
```

Output:

```
hello 343
Rust can print too:     7|
Point { x: 1, y: 2 } Point { x: 1, y: 2 }
["pen", "cup"]
```

`first_word` returns a piece of the text it was given. Ferroscript's `split` makes new `string`s, so only raw Rust can hand back a slice of the original. `keep_cheap` uses Rust's `retain`, which removes items in place and has no Ferroscript method.

Without `@derive Copy`, `const q = p` would move `p` ([`errors/09-no-copy.ts`](examples/errors/09-no-copy.ts)):

```
error: borrow of moved value: `p` (value borrowed here after move)
  line 3: value moved here
  line 2: move occurs because `p` has type `Point`, which does not implement the `Copy` trait
  errors/09-no-copy.ts:4
    4 | console.log(p, q);
  fix: this value was given away earlier. Pass clone(x) the first time, or make the function take Ref<T> so it only borrows.
```

## Why Rust needs this

Ferroscript writes Rust you could have written, but Rust has ideas with no TypeScript shape, such as macros, `unsafe` and borrows with different lifetimes. Rather than invent TypeScript for each one, Ferroscript lets you drop down to Rust for the few lines that need it, and keeps the rest of your program in TypeScript.

## Not supported yet

- Packages from crates.io or npm (your own files work: chapter 10)
- `async` / `await`
- Macros and `unsafe`, except inside `` rust`...` ``
- More than one lifetime. Ferroscript ties every borrow in a function's result, or in a struct, to one lifetime `'a` (chapters 2 and 3)
- Associated types in traits

Here is what you see when you hit a limit, and what to do instead:

| You write | Ferroscript says | Instead |
|---|---|---|
| `import { random } from "rand";` | `Cannot find module 'rand' or its corresponding type declarations.` | write it yourself, or in `` rust`...` `` |
| `async function load(): Promise<string>` | `Cannot find name 'Promise'. Do you need to change your target library? Try changing the 'lib' compiler option to 'es2015' or later.` | use threads (chapter 8) |
| `function show(value: any)` | `` `any` has no meaning in Rust. Give a real type. `` | a real type, or a generic with a bound |
| `function sum(...nums: i32[])` | `Rust has no ...rest parameters. Take an array instead.` | `sum(nums: Ref<i32[]>)` |
| `set celsius(v: f64) { ... }` | `Setters aren't supported. Use a normal method.` | `setCelsius(v: f64)` |
| code at the top level next to `function main()` | `Move this inside main().` | put it in `main` |
| `class Dog extends Animal` | chapter 4 | an interface, or a field |
| `try { ... } catch` | chapter 6 | `Result` and `match` |

Each message comes from a file in [`examples/errors/`](examples/errors/): `09-import.ts`, `09-async.ts`, `09-any.ts`, `09-rest-params.ts`, `09-setter.ts` and `09-code-outside-main.ts`.

## Good to know

- `text.length` counts characters, not UTF-16 units like JavaScript.
- `7 / 2` is `3` for `i32` and `3.5` for `number`.
- Numbers that get too big stop the program (`attempt to add with overflow`) instead of wrapping around.
- A number literal with no type around it is a `number`, so `[4, 7]` is an `f64[]`.
- `===` on objects compares their contents, not whether they are the same object.
- A `Map` or `Set` doesn't keep the order you added things. Sort the keys when order matters.
- `console.log` of an object, array, `Option` or enum uses Rust's debug format: `Point { x: 1, y: 2 }`, `["a", "b"]`, `Some(5)`, `None`, `East`. Decimals inside it show as `2.0`.
- `x!`, `unwrap()` on an empty value or an `Err`, and `throw` outside a `Result` function all stop the program.
- `private` is checked by TypeScript only. In the Rust every field is `pub`.
- Array callbacks such as `filter` may copy items. For very hot loops, use `for`.

## Try it

1. Write a top-level `` rust`...` `` function `fn shout(s: &str) -> String` and call it from `main` with `` rust<string>`shout("hi")` ``.
2. Add a `z: i32` field to `Point` in `09-escape-hatch.ts`. Does `/** @derive Copy */` still work? Now add `label: string`.
3. Pick one line from the table above, write it, and read the message for yourself.
