# 3. Ownership and borrowing

This is the one big new idea in Rust. In TypeScript, objects are shared: pass one to a function and both of you hold the same object, and a garbage collector frees it later. Rust has no garbage collector. Every value has exactly one owner, and the memory is freed when the owner is done. When you pass a value to a function, you either **give it away** (the function owns it now) or **lend it** (the function borrows it and gives it back). Ferroscript lets you say which with the parameter type, and you call the function the same way in every case.

## The three kinds of parameter

| You write | Rust gets | Meaning |
|---|---|---|
| `user: User` | `user: User` | takes it for good |
| `user: Ref<User>` | `user: &User` | borrows it to read |
| `user: Mut<User>` | `user: &mut User` | borrows it to change |
| `clone(user)` | `user.clone()` | makes a full copy |

## What you write, what Rust gets

[`examples/03-ownership.ts`](examples/03-ownership.ts):

```ts
interface User { name: string; age: u32 }

function show(user: Ref<User>) {
  console.log(`${user.name} is ${user.age}`);
}

function birthday(user: Mut<User>) {
  user.age += 1;
}

function archive(user: User): string {
  return `archived ${user.name}`;
}

function addOne(n: Mut<i32>) {
  n += 1;
}

function main() {
  const asha: User = { name: "Asha", age: 30 };
  show(asha);
  birthday(asha);
  show(asha);

  console.log(archive(clone(asha)));
  show(asha);
  console.log(archive(asha));

  let count: i32 = 1;
  addOne(count);
  const copy = count;
  console.log(count, copy);
}
```

```rust
pub fn show(user: &User) {
    println!("{} is {}", user.name, user.age);
}

pub fn birthday(user: &mut User) {
    user.age += 1;
}

pub fn archive(user: User) -> String {
    format!("archived {}", user.name)
}

pub fn add_one(n: &mut i32) {
    *n += 1;
}

pub fn main() {
    let mut asha: User = User { name: "Asha".to_string(), age: 30 };
    show(&asha);
    birthday(&mut asha);
    show(&asha);
    println!("{}", archive(asha.clone()));
    show(&asha);
    println!("{}", archive(asha));
    let mut count: i32 = 1;
    add_one(&mut count);
    let copy = count;
    println!("{} {}", count, copy);
}
```

Output:

```
Asha is 30
Asha is 31
archived Asha
Asha is 31
archived Asha
2 2
```

What to notice:

- You wrote `show(asha)`. Rust got `show(&asha)` and `birthday(&mut asha)`. The `&` comes from the parameter type.
- `const asha` became `let mut asha`. In TypeScript `const` only stops you from reassigning. In Rust a value can't change at all unless it is `mut`. Ferroscript sees that `birthday` changes `asha` and adds `mut` for you.
- `archive(clone(asha))` gives away a copy, so `asha` is still yours. The last `archive(asha)` gives away the real thing. After that line, `asha` can't be used.
- `Mut<i32>` lets a function change a number you own. Inside, `n += 1` becomes `*n += 1`: change the value the borrow points at.
- `const copy = count` copies, and both stay usable. Numbers, booleans, `char` and simple enums are copied, not moved. Objects, arrays and strings are moved.

## Why Rust needs this

Think of a bug you have seen in TypeScript. One part of the code loops over an array while another part changes it, or two places both think they own an object and one of them resets it. Rust makes these bugs impossible with one rule: at any moment, a value has **either many readers or one writer**, never both. `Ref<T>` is a reader and `Mut<T>` is a writer.

Ownership is also how Rust frees memory without a garbage collector. There is always exactly one owner, so Rust knows the exact line where a value is no longer needed. No pauses, and no leaks from things you forgot about.

When the rules get in the way, `clone()` is the simple way out. It costs a copy, which for most programs is fine.

## A struct that borrows

A field can borrow too: `Ref<T>`, or `str` for text. Then the struct must not outlive what it borrows, and Rust wants that written down as a *lifetime*, `'a`. Ferroscript writes it for you.

[`examples/03-borrowing-struct.ts`](examples/03-borrowing-struct.ts):

```ts
interface Highlight {
  text: str;
  score: Ref<i32>;
}

function best(a: Ref<Highlight>, b: Ref<Highlight>): Ref<Highlight> {
  return a.score >= b.score ? a : b;
}

function main() {
  const title = "Rust for TypeScript developers";
  const votes: i32 = 42;
  const fewer: i32 = 7;
  const first: Highlight = { text: title, score: votes };
  const second: Highlight = { text: "Ferroscript", score: fewer };
  const top = best(first, second);
  console.log(top.text, top.score, first);
}
```

```rust
pub struct Highlight<'a> {
    pub text: &'a str,
    pub score: &'a i32,
}

pub fn best<'a>(a: &'a Highlight<'a>, b: &'a Highlight<'a>) -> &'a Highlight<'a> {
    if *a.score >= *b.score { a } else { b }
}

pub fn main() {
    let title = "Rust for TypeScript developers".to_string();
    let votes: i32 = 42;
    let fewer: i32 = 7;
    let first: Highlight<'_> = Highlight { text: &title, score: &votes };
    let second: Highlight<'_> = Highlight { text: "Ferroscript", score: &fewer };
    let top = best(&first, &second);
    println!("{} {} {:?}", top.text, *top.score, first);
}
```

Output:

```
Rust for TypeScript developers 42 Highlight { text: "Rust for TypeScript developers", score: 42 }
```

What to notice:

- `Highlight<'a>` reads "a Highlight that may live only as long as `'a`". `first` borrows `title` and `votes`, so it can't outlive them.
- `best` returns one of two borrows, so it gets `'a` like `longer` in chapter 2. `Highlight<'_>` in `main` means "Rust, work the lifetime out yourself".
- `score: votes` became `score: &votes`: the field borrows, so Ferroscript adds the `&`.

## Cleanup when a value goes away

Since Rust knows the line where each value is no longer needed, it can run code there: close a file, release a lock, print a message. You write that code in TypeScript's cleanup method, `[Symbol.dispose]()`. It becomes Rust's `Drop`.

[`examples/03-cleanup.ts`](examples/03-cleanup.ts):

```ts
class Connection {
  constructor(public name: string) {}

  [Symbol.dispose]() {
    console.log("closing", this.name);
  }
}

function main() {
  using db = new Connection("db");
  {
    using cache = new Connection("cache");
    console.log("using", cache.name);
  }
  const log = new Connection("log");
  drop(log);
  console.log("end of main", db.name);
}
```

```rust
impl Drop for Connection {
    fn drop(&mut self) {
        println!("closing {}", self.name);
    }
}

pub fn main() {
    let db = Connection::new("db".to_string());
    {
        let cache = Connection::new("cache".to_string());
        println!("using {}", cache.name);
    }
    let log = Connection::new("log".to_string());
    drop(log);
    println!("end of main {}", db.name);
}
```

Output:

```
using cache
closing cache
closing log
end of main db
closing db
```

What to notice:

- `cache` is closed at the `}` of its block, and `db` at the end of `main`. When several values end together, the newest goes first, just like `using` in TypeScript.
- `log` has no `using`, and it is still cleaned up. In Rust every value is, so `using` is only a note for the reader. In TypeScript, a `const` would never be disposed.
- `drop(log)` ends a value early. After it, `log` can't be used, as if you had given it away.

## Common mistakes

**Using a value after giving it away** ([`errors/03-moved-value.ts`](examples/errors/03-moved-value.ts)):

```ts
let a: string = "hi";
const b = a;
console.log(a, b);
```

```
error: borrow of moved value: `a` (value borrowed here after move)
  line 2: value moved here
  line 1: move occurs because `a` has type `String`, which does not implement the `Copy` trait
  errors/03-moved-value.ts:3
    3 | console.log(a, b);
  fix: this value was given away earlier. Pass clone(x) the first time, or make the function take Ref<T> so it only borrows.
```

`const b = a` moves the text into `b`. Write `const b = clone(a);` if you need both.

**Taking an item out of an array** ([`errors/03-move-out-of-array.ts`](examples/errors/03-move-out-of-array.ts)):

```ts
const names: string[] = ["Asha", "Ravi"];
const first = names[0];
```

```
error: cannot move out of index of `Vec<String>` (move occurs because value has type `String`, which does not implement the `Copy` trait)
  errors/03-move-out-of-array.ts:2
    2 | const first = names[0];
  fix: you can't take a value out of something borrowed. Use clone(...).
```

The array owns its items. You can't take one out and leave a hole. Write `const first = clone(names[0]);`.

**Changing an array while looping over it** ([`errors/03-change-while-looping.ts`](examples/errors/03-change-while-looping.ts)):

```ts
const scores: i32[] = [1, 2, 3];
for (const s of scores) {
  if (s === 2) scores.push(4);
}
```

```
error: cannot borrow `scores` as mutable because it is also borrowed as immutable (mutable borrow occurs here)
  line 2: immutable borrow occurs here
  line 2: immutable borrow later used here
  errors/03-change-while-looping.ts:3
    3 | if (s === 2) scores.push(4);
  fix: something is still reading this value while you change it. Finish reading first, or clone() what you need.
```

The loop is a reader, and `push` is a writer. Collect the new items in a second array, then add them after the loop.

**Changing something you only borrowed to read** ([`errors/03-change-borrowed.ts`](examples/errors/03-change-borrowed.ts)):

```ts
function rename(u: Ref<User>) {
  u.name = "x";
}
```

```
error: cannot assign to `u.name`, which is behind a `&` reference (`u` is a `&` reference, so the data it refers to cannot be written)
  errors/03-change-borrowed.ts:3
    3 | u.name = "x";
```

Use `Mut<User>`.

**Returning something you only borrowed** ([`errors/03-borrowed-not-owned.ts`](examples/errors/03-borrowed-not-owned.ts)):

```ts
function keep(u: Ref<User>): User {
  return u;
}
```

```
error: "u" is only borrowed here, but this place needs to own it. Use clone(u).
  errors/03-borrowed-not-owned.ts:3:10
    3 | return u;
```

You can't give away what you borrowed. Return `clone(u)`.

## Try it

1. Add `rename(user: Mut<User>, name: str)` to `03-ownership.ts` and call it on `asha`.
2. Change `Mut` to `Ref` in `rename`. Read the error, then change it back.
3. Add `show(asha)` as the very last line of `main`. Why does Rust refuse? Fix it two ways: with `clone`, and by making `archive` take `Ref<User>`.
