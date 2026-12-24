# 7. Collections and loops

Arrays, `Map` and `Set` work much like in TypeScript. An array becomes a Rust `Vec`, a `Map` becomes a `HashMap`, and a `Set` becomes a `HashSet`. Most array methods you know are there. The differences come from two Rust rules you have already met: every item in a collection has one type, and a loop borrows what it loops over.

## What becomes what

| You write | Rust gets |
|---|---|
| `i32[]`, `Vec<i32>` | `Vec<i32>` |
| `xs.length` | `xs.len()` (a `usize`) |
| `xs.push(x)`, `xs.pop()` | the same; `pop()` gives an `Option` |
| `xs.map(f)`, `filter(f)`, `reduce(f, start)` | `iter().map(f)`, `filter`, `fold` |
| `xs.find(f)`, `xs.indexOf(x)`, `xs.get(i)` | an `Option` instead of `undefined` or `-1` |
| `xs.some(f)`, `xs.every(f)` | `any`, `all` |
| `xs.sort()`, `xs.sort((a, b) => a.price - b.price)`, `xs.sort((a, b) => a.name.localeCompare(b.name))` | `sort()`, `sort_by(...)` |
| `xs.slice(1, 3)`, `[...xs, 9]`, `xs.join("-")` | a new `Vec`, a new `Vec`, a `String` |
| `new Map<K, V>()` | `HashMap<K, V>` |
| `m.get(k)`, `m.set(k, v)`, `m.has(k)`, `m.delete(k)`, `m.size` | `get` (an `Option`), `insert`, `contains_key`, `remove`, `len()` |
| `new Set<T>()`, `s.add(x)`, `s.has(x)` | `HashSet<T>`, `insert`, `contains` |
| `text.split(",")`, `text.chars()` | a `string[]`, a `char[]` |

Arrays also have `shift`, `unshift`, `insert`, `remove`, `clear`, `isEmpty`, `first`, `last`, `includes`, `concat`, `reverse`, `forEach` and `findIndex`. Text has `trim`, `toUpperCase`, `toLowerCase`, `repeat`, `includes`, `startsWith`, `endsWith`, `replaceAll` and `isEmpty`.

## Collections

[`examples/07-collections.ts`](examples/07-collections.ts), trimmed:

```ts
const nums: i32[] = [5, 3, 8, 1];
nums.push(4);
nums.sort();
console.log(nums, nums.length, nums[0], nums.includes(8), nums.indexOf(8));

const doubled = nums.map(n => n * 2);
const big = nums.filter(n => n > 3);
const total = nums.reduce((sum, n) => sum + n, 0);

items.sort((a, b) => a.price - b.price);
const names = items.map(i => clone(i.name));
items.sort((a, b) => a.name.localeCompare(b.name));

const stock = new Map<string, i32>();
stock.set("apple", 3);
stock.set("apple", (stock.get("apple") ?? 0) + 2);
```

```rust
let mut nums: Vec<i32> = vec![5, 3, 8, 1];
nums.push(4);
nums.sort();
println!("{:?} {} {} {} {:?}", nums, nums.len(), nums[0], nums.contains(&8), nums.iter().position(|it| it == &8));
let doubled = nums.iter().copied().map(|n| n * 2).collect::<Vec<_>>();
let big = nums.iter().copied().filter(|&n| n > 3).collect::<Vec<_>>();
let total = nums.iter().copied().fold(0_i32, |sum, n| sum + n);

items.sort_by(|a, b| a.price.partial_cmp(&b.price).unwrap());
let names = items.iter().map(|i| i.name.clone()).collect::<Vec<_>>();
items.sort_by(|a, b| a.name.cmp(&b.name));

let mut stock = std::collections::HashMap::<String, i32>::new();
stock.insert("apple".to_string(), 3);
stock.insert("apple".to_string(), (stock.get("apple").cloned().unwrap_or(0)) + 2);
```

The first line of output is `[1, 3, 4, 5, 8] 5 1 true Some(4)`. `indexOf` gave `Some(4)`, not `4`, and would give `None` instead of `-1`. The full program also counts words with a `Map` and uses a `Set`.

**A `Map` doesn't keep the order you added things.** JavaScript's `Map` does, Rust's `HashMap` doesn't, and the order can change from run to run. When order matters, sort the keys first:

```ts
const keys = words.keys();
keys.sort();
for (const k of keys) console.log(k, words.get(k) ?? 0);
```

## Loops

[`examples/07-loops.ts`](examples/07-loops.ts), trimmed:

```ts
for (let i = 0; i < 3; i++) console.log("i", i);
for (const n of range(1, 4)) console.log("n", n);
for (let d = 3; d >= 1; d--) console.log("down", d);

for (const x of marks) {
  if (x === 7) continue;
  if (x > 10) break;
  total += x;
}

do { tries -= 1; } while (tries > 3);

outer: for (let a = 1; a < 4; a++) {
  for (let b = 1; b < 4; b++) {
    if (a * b === 4) { console.log("found", a, b); break outer; }
  }
}

for (const ch of "héllo".chars()) {
  // ...
}
```

```rust
for i in 0..3 {
    println!("i {}", i);
}
for n in (1..4) {
    println!("n {}", n);
}
for d in (1..=3).rev() {
    println!("down {}", d);
}
for x in marks.iter().copied() {
    if x == 7 {
        continue;
    }
    if x > 10 {
        break;
    }
    total += x;
}
loop {
    tries -= 1;
    if !(tries > 3) { break; }
}
'outer: for a in 1..4 {
    for b in 1..4 {
        if (a * b) == 4 {
            println!("found {} {}", a, b);
            break 'outer;
        }
    }
}
for ch in "héllo".to_string().chars() {
    // ...
}
```

- A simple counting `for` becomes a Rust range: `0..3` means 0, 1, 2. `range(1, 4)` is the same thing written directly.
- `for...of` over numbers copies each one out. Over objects, each item is borrowed (`.iter()`), and if you change items, mutably borrowed (`.iter_mut()`).
- `while (true)` and `do...while` both become `loop`. Labels work.

## Why Rust needs this

A Rust `Vec` stores its items side by side in memory, so every item must have the same type and size. That's why there are no mixed arrays, and why a list of different shapes needs `Box` (chapter 4).

Array callbacks get **borrowed** items. The array still owns them. You can read `i.name`, but to keep it in a new array you need `clone(i.name)`. Numbers are copied, so `nums.map(n => n * 2)` needs nothing extra.

## Common mistakes

**Numbers in an untyped array are `f64`** ([`errors/07-untyped-numbers.ts`](examples/errors/07-untyped-numbers.ts)):

```ts
let total: i32 = 0;
for (const x of [4, 7, 10]) {
  total += x;
}
```

```
error: cannot add-assign `{float}` to `i32` (no implementation for `i32 += {float}`)
  errors/07-untyped-numbers.ts:3
    3 | total += x;
  fix: these types don't work together. For numbers convert with `x as f64`; plain `number` means f64.
```

`[4, 7, 10]` is a `number[]`. Give it a type: `const marks: i32[] = [4, 7, 10];`.

**Keeping a field from a borrowed item** ([`errors/07-map-moves-field.ts`](examples/errors/07-map-moves-field.ts)):

```ts
const names = items.map(i => i.name);
```

```
error: cannot move out of `i.name` which is behind a shared reference (move occurs because `i.name` has type `String`, which does not implement the `Copy` trait)
  errors/07-map-moves-field.ts:3
    3 | const names = items.map(i => i.name);
  fix: you can't take a value out of something borrowed. Use clone(...).
```

Write `items.map(i => clone(i.name))`.

**Looping over text** ([`errors/07-loop-over-text.ts`](examples/errors/07-loop-over-text.ts)):

```ts
for (const ch of "hello") console.log(ch);
```

```
error: Use text.chars() to loop over text.
  errors/07-loop-over-text.ts:1:18
    1 | for (const ch of "hello") console.log(ch);
```

**Sorting by text** ([`errors/07-sort-by-text.ts`](examples/errors/07-sort-by-text.ts)):

```ts
items.sort((a, b) => a.name < b.name ? -1 : 1);
```

```
error: Write the sort like (a, b) => a.age - b.age, or (a, b) => a.name.localeCompare(b.name) for text.
  errors/07-sort-by-text.ts:3:12
    3 | items.sort((a, b) => a.name < b.name ? -1 : 1);
```

A comparator compares one field of `a` with the same field of `b`: `a.x - b.x` for numbers, `a.x.localeCompare(b.x)` for text. Swap `a` and `b` to sort the other way. A plain `string[]` sorts with `sort()`. Text sorts by character code, not by language rules like JavaScript's `localeCompare`, so `"Zoe"` comes before `"adam"`.

**`++` inside an expression** ([`errors/07-plus-plus-in-expression.ts`](examples/errors/07-plus-plus-in-expression.ts)):

```ts
const label = "count: " + count++;
```

```
error: Rust has no ++ or -- inside an expression. Put it on its own line.
  errors/07-plus-plus-in-expression.ts:2:27
    2 | const label = "count: " + count++;
```

**`continue` in `do...while`** ([`errors/07-continue-in-do-while.ts`](examples/errors/07-continue-in-do-while.ts)):

```
error: continue inside do/while isn't supported. Use while (true).
  errors/07-continue-in-do-while.ts:2:1
    2 | do {
```

## Try it

1. Count the words in `"the cat saw the dog and the bird"` with a `Map<string, i32>` and print the most common one.
2. Make a `Set<string>` of the words and print its `size`.
3. Write `average(xs: Ref<f64[]>): Option<f64>` that returns `null` for an empty array.
