# 2. Numbers and text

TypeScript has one number type and one text type. Rust has several of each, because it wants to know exactly how much memory a value takes and who owns it. In Ferroscript, plain `number` still works and means a decimal number (`f64`). For whole numbers you pick a size, like `i32` or `u64`. For text, `string` is text you own and `str` is text you only borrow.

## Number types

| Type | Holds | Good for |
|---|---|---|
| `i32` | whole numbers, about ±2 billion | everyday counting |
| `i64` | much bigger whole numbers | money in cents, timestamps |
| `u8`, `u32`, `u64` | whole numbers, 0 and up (`u` = unsigned) | ages, counts, bytes |
| `usize` | whole numbers, 0 and up, machine sized | lengths and indexes |
| `number`, `f64` | decimals | prices, averages, measurements |
| `f32` | smaller decimals | rarely needed |

`i8`, `i16`, `u16`, `i128`, `u128` and `isize` exist too.

## What you write, what Rust gets

[`examples/02-numbers.ts`](examples/02-numbers.ts):

```ts
const TAX_RATE = 0.18;

function total(price: f64, qty: u32): f64 {
  return price * (qty as f64) * (1 + TAX_RATE);
}

function main() {
  const apples: i32 = 7;
  const people: i32 = 2;
  console.log("each gets", apples / people, "left over", apples % people);
  console.log("exact share", (apples as f64) / (people as f64));

  const price = 2.5; // plain number, so f64
  console.log("total", total(price, 4).toFixed(2));

  const big: u64 = 2 ** 40;
  console.log("big", big, "root", Math.sqrt(16), "max", Math.max(apples, 10));

  let score: u8 = 250;
  score += 5;
  console.log("score", score);
  console.log(`hex ${score.toString(16)}, bits ${(5 as u8).toString(2).padStart(8, "0")}`);
}
```

```rust
pub const TAX_RATE: f64 = 0.18;

pub fn total(price: f64, qty: u32) -> f64 {
    price * (qty as f64) * (1.0 + TAX_RATE)
}

pub fn main() {
    let apples: i32 = 7;
    let people: i32 = 2;
    println!("each gets {} left over {}", apples / people, apples % people);
    println!("exact share {}", (apples as f64) / (people as f64));
    let price = 2.5;
    println!("total {:.2}", total(price, 4));
    let big: u64 = 2_u64.pow(40);
    println!("big {} root {} max {}", big, 16.0_f64.sqrt(), apples.max(10));
    let mut score: u8 = 250;
    score += 5;
    println!("score {}", score);
    println!("hex {:x}, bits {:0>8b}", score, (5 as u8));
}
```

Output:

```
each gets 3 left over 1
exact share 3.5
total 11.80
big 1099511627776 root 4 max 10
score 255
hex ff, bits 00000101
```

What to notice:

- `apples / people` is `3`, not `3.5`. Dividing two whole numbers gives a whole number.
- `x as f64` converts. Rust never converts numbers for you, not even `u32` to `f64`.
- `**` and `Math` work. They become Rust's own versions.
- `toFixed(2)`, `toString(16)` (or 2, 8) and `padStart(8, "0")` / `padEnd` become a format like `{:0>8b}`. The width and digits must be written as numbers, and only whole number types print in base 2, 8 or 16.
- A top-level `const` becomes a Rust `const`.
- `score` is a `u8`, so it holds 0 to 255. One more and the program stops with `attempt to add with overflow` instead of quietly wrapping around.

## Text: `string` and `str`

[`examples/02-text.ts`](examples/02-text.ts):

```ts
function shout(word: str): string {
  return word.toUpperCase() + "!";
}

function longer(a: str, b: str): str {
  return a.length >= b.length ? a : b;
}

function main() {
  let name: string = "Asha";
  name += " Rao";
  console.log(shout(name), initials("Asha", "Rao"));

  const city = "Pune";
  console.log(city.length, "héllo".length, city.repeat(2), city.startsWith("Pu"));
  console.log(longer(city, "Mumbai"));
  // ... split, trim, replaceAll, includes: see the full file
}
```

```rust
pub fn shout(word: &str) -> String {
    format!("{}!", word.to_uppercase())
}

pub fn longer<'a>(a: &'a str, b: &'a str) -> &'a str {
    if a.chars().count() >= b.chars().count() { a } else { b }
}

pub fn main() {
    let mut name: String = "Asha".to_string();
    name.push_str(" Rao");
    println!("{} {}", shout(&name), initials("Asha", "Rao"));
    let city = "Pune".to_string();
    println!("{} {} {} {}", city.chars().count(), "héllo".to_string().chars().count(), city.repeat(2), city.starts_with("Pu"));
    println!("{}", longer(&city, "Mumbai"));
    // ...
}
```

- `string` becomes `String`: text you own and can change. `+=` becomes `push_str`.
- `str` becomes `&str`: borrowed text you can only read. Use it for parameters. Callers can pass a literal or a `string`, and the `&` is added for you.
- A function can return `str` when the result is one of its `str` parameters, like `longer`. Rust needs to know how long the result stays valid, so it gets `'a`, a *lifetime*: "as long as `a` and `b` are both alive". With a single `str` parameter, Rust works that out without `'a`.
- `.length` counts characters, so `"héllo".length` is `5`. In JavaScript it counts UTF-16 units.
- A single character has the type `char`. `word.chars()` gives a `char[]`.

## Why Rust needs this

JavaScript stores every number as a 64-bit decimal. That is why `0.1 + 0.2` is odd, and why whole numbers above 2^53 lose precision. Rust lets you say what you mean: a count is an `i32`, an index is a `usize`, a price is an `f64`. Then it can store each one in the least memory and catch the bugs. Mixing an `i32` with an `f64` is often a mistake, so Rust makes you write `as`.

Text is about ownership (chapter 3). A `String` owns its memory, and when its owner is done, the memory is freed. A `&str` is a view into text someone else owns. A function that only reads text should borrow it, so the caller keeps it.

## Common mistakes

**Mixing number types** ([`errors/02-mixed-numbers.ts`](examples/errors/02-mixed-numbers.ts)):

```ts
const price = 2.5;
const qty: i32 = 3;
console.log(price * qty);
```

```
error: cannot multiply `f64` by `i32` (no implementation for `f64 * i32`)
  errors/02-mixed-numbers.ts:3
    3 | console.log(price * qty);
  fix: these types don't work together. For numbers convert with `x as f64`; plain `number` means f64.
```

Fix: `price * (qty as f64)`.

**Returning the wrong number type** ([`errors/02-wrong-number-type.ts`](examples/errors/02-wrong-number-type.ts)):

```ts
function half(n: i32): f64 {
  return n / 2;
}
```

```
error: mismatched types (expected `f64`, found `i32`)
  line 1: expected `f64` because of return type
  errors/02-wrong-number-type.ts:2
    2 | return n / 2;
  fix: two different types meet here. For numbers convert with `x as i32`; plain `number` means f64.
```

The tip names `as i32`, but here you want the other way: `return (n as f64) / 2;`. `n / 2` on an `i32` is whole-number division, so convert first.

**Indexing text** ([`errors/02-index-text.ts`](examples/errors/02-index-text.ts)):

```ts
const word = "hello";
console.log(word[0]);
```

```
error: Element implicitly has an 'any' type because expression of type '0' can't be used to index type 'String'.
  Property '0' does not exist on type 'String'.
  errors/02-index-text.ts:2:13
    2 | console.log(word[0]);
```

Rust text can't be indexed, because one character can take several bytes. Use `word.chars()[0]`.

**Returning `str` made inside the function** ([`errors/02-return-str.ts`](examples/errors/02-return-str.ts)):

```ts
function greeting(name: str): str {
  const text = "hi " + name;
  return text;
}
```

```
error: cannot return reference to local variable `text` (returns a reference to data owned by the current function)
  errors/02-return-str.ts:3
    3 | return text;
  fix: this value is made inside the function and goes away when it returns, so it can't be lent out. Return string (or T) instead of str (or Ref<T>).
```

A `str` is borrowed from somewhere. `text` belongs to `greeting` and is freed when it returns, so nothing can borrow it after that. Return `string` instead: `function greeting(name: str): string`.

## Try it

1. Write `celsius(f: f64): f64` and print `celsius(98.6).toFixed(1)`.
2. Write `isLeapYear(year: u32): boolean` and test 2024 and 1900.
3. In `02-numbers.ts`, change `score += 5` to `score += 6` and run it. Read the message.
