# 6. Option and Result

Rust has no `null` and no exceptions. A value that might be missing has its own type, `Option<T>`. A function that might fail returns `Result<T, E>`: either `Ok(value)` or `Err(error)`. Both are plain values, and Rust makes you look inside before you use them. In Ferroscript you keep writing `null`, `??`, `!` and `throw`, and they become the Rust versions.

## What becomes what

| You write | Rust gets |
|---|---|
| `T \| null`, `Option<T>`, `field?: T` | `Option<T>` |
| `null`, `undefined` | `None` |
| a value where an `Option` is expected | `Some(value)` |
| `if (x !== null) { ... }` | `if let Some(x) = x { ... }` |
| `if (x === null) return 0;` | `let Some(x) = x else { return 0; };` |
| `x` where TypeScript already knows it isn't null | `x.unwrap()`, which can't fail: the check came first |
| `x ?? other` | `x.unwrap_or(other)` or `x.unwrap_or_else(\|\| other)` |
| `x!` | `x.unwrap()`: stops the program if it is empty |
| `throw e` in a function that returns `Result` | `return Err(e)` |
| `Try(call())` | `call()?`: the value, or return the error |
| `match(r, { Ok: v => ..., Err: e => ... })` | `match r { Ok(v) => ..., Err(e) => ... }` |
| `parse<i32>(text)` | `text.parse::<i32>()`, with the error as a `string` |

`Result` also has `isOk()`, `isErr()`, `unwrap()`, `unwrapOr(d)`, `expect(msg)` and `ok()`.

## Option

[`examples/06-option.ts`](examples/06-option.ts), trimmed:

```ts
interface User { name: string; age: u32; email?: string }

function findUser(users: Ref<User[]>, name: str): Option<User> {
  for (const u of users) {
    if (u.name === name) return clone(u);
  }
  return null;
}

function greet(name: str, title?: string): string {
  return `Hello, ${title ?? "friend"} ${name}`;
}

function contact(u: Ref<User>): string {
  if (u.email !== undefined) return clone(u.email);
  return "no email";
}

function ageOf(users: Ref<User[]>, name: str): u32 {
  const found = findUser(users, name);
  if (found === null) return 0;
  return found.age;
}
```

```rust
pub struct User {
    pub name: String,
    pub age: u32,
    pub email: Option<String>,
}

pub fn find_user(users: &Vec<User>, name: &str) -> Option<User> {
    for u in users.iter() {
        if u.name == name {
            return Some(u.clone());
        }
    }
    None
}

pub fn greet(name: &str, title: Option<String>) -> String {
    format!("Hello, {} {}", title.unwrap_or_else(|| "friend".to_string()), name)
}

pub fn contact(u: &User) -> String {
    if let Some(email) = &u.email {
        return email.clone();
    }
    "no email".to_string()
}

pub fn age_of(users: &Vec<User>, name: &str) -> u32 {
    let found = find_user(users, name);
    let Some(found) = found else {
        return 0;
    };
    found.age
}
```

The `main` in the full file prints:

```
found Ravi
true None
Some("asha@example.com") asha@example.com no email
Hello, friend Asha / Hello, Dr. Ravi
30 0
Some(7) 14 -1
```

What to notice:

- `return clone(u)` became `Some(u.clone())`. You never write `Some`.
- An optional parameter (`title?: string`) becomes an `Option`, and callers pass `None` for you when they leave it out.
- After `if (found === null) return 0;`, `found` is a plain `User`, just like in TypeScript.
- `console.log` of an `Option` shows `Some(...)` or `None`.
- An optional field (`email?: string`) is `string | undefined` in TypeScript, so check it with `!== undefined`. For `Option<T>`, which is `T | null`, check with `!== null`.

### When TypeScript already knows

TypeScript follows your checks: after `x !== null &&`, in the `else` part of `x === null ? ... : ...`, inside `while (x !== null)`, or right after `x = 5`, it knows `x` isn't null. Ferroscript reads `x` there with `x.unwrap()`. That can't stop the program, because the check already ran ([`examples/06-narrowing.ts`](examples/06-narrowing.ts)):

```ts
function describe(n: Option<i32>): string {
  return n === null ? "none" : `got ${n}`;
}

function main() {
  const big = firstBig([3, 12, 40]);
  if (big !== null && big > 11) console.log("big one:", big);
  console.log(describe(big), describe(null));

  let countdown: Option<i32> = 3;
  while (countdown !== null) {
    console.log("tick", countdown);
    countdown = countdown > 1 ? countdown - 1 : null;
  }
}
```

```rust
pub fn describe(n: Option<i32>) -> String {
    if n.is_none() { "none".to_string() } else { format!("got {}", n.unwrap()) }
}

pub fn main() {
    let big = first_big(&vec![3, 12, 40]);
    if big.is_some() && big.unwrap() > 11 {
        println!("big one: {}", big.unwrap());
    }
    println!("{} {}", describe(big), describe(None));
    let mut countdown: Option<i32> = Some(3);
    while countdown.is_some() {
        println!("tick {}", countdown.unwrap());
        countdown = if countdown.unwrap() > 1 { Some(countdown.unwrap() - 1) } else { None };
    }
}
```

```
big one: 12
got 12 none
tick 3
tick 2
tick 1
```

Writing still works on the Option: `countdown = null` sets it to `None`. For bigger values (text, structs) the read borrows instead of copying: `food.as_ref().unwrap().name`.

## Result

[`examples/06-result.ts`](examples/06-result.ts), trimmed:

```ts
type AgeError =
  | { kind: "empty" }
  | { kind: "notNumber"; text: string }
  | { kind: "tooOld"; age: u32 };

function parseAge(text: str): Result<u32, AgeError> {
  if (text.isEmpty()) throw { kind: "empty" };
  const r = parse<u32>(text);
  if (r.isErr()) return Err({ kind: "notNumber", text });
  const age = r.unwrap();
  if (age > 150) return Err({ kind: "tooOld", age });
  return Ok(age);
}

function nextYear(text: str): Result<u32, AgeError> {
  const age = Try(parseAge(text));
  return Ok(age + 1);
}

function divide(a: i32, b: i32): Result<i32, string> {
  if (b === 0) throw new Error("can't divide by zero");
  return Ok(a / b);
}

// in main:
for (const t of ["41", "", "abc", "200"]) {
  const r = nextYear(t);
  console.log(match(r, { Ok: v => `next year you are ${v}`, Err: e => explain(e) }));
}
```

```rust
pub fn parse_age(text: &str) -> Result<u32, AgeError> {
    if text.is_empty() {
        return Err(AgeError::Empty);
    }
    let r = text.parse::<u32>().map_err(|e| e.to_string());
    if r.is_err() {
        return Err(AgeError::NotNumber { text: text.to_string() });
    }
    let age = r.unwrap();
    if age > 150 {
        return Err(AgeError::TooOld { age });
    }
    Ok(age)
}

pub fn next_year(text: &str) -> Result<u32, AgeError> {
    let age = parse_age(text)?;
    Ok(age + 1)
}

pub fn divide(a: i32, b: i32) -> Result<i32, String> {
    if b == 0 {
        return Err("can't divide by zero".to_string());
    }
    Ok(a / b)
}

// in main:
println!("{}", match r {
    Ok(v) => format!("next year you are {}", v),
    Err(e) => explain(&e),
});
```

Output:

```
next year you are 42
nothing was typed
"abc" is not a number
200 is too old
Ok(5) Err("can't divide by zero")
3 -1 true
5
```

What to notice:

- `throw` became `return Err(...)`. `throw new Error("...")` throws just the message, so the error type is `string`.
- The error type can be your own tagged union (chapter 5). Then `match` and `switch` tell the errors apart.
- `Try(...)` is Rust's `?`. If `parseAge` fails, `nextYear` returns the same error right away. It's like letting an exception bubble up, but visible in the code.
- `throw` in a function that does **not** return a `Result` stops the program with your message.

## Why Rust needs this

In TypeScript, any lookup might give `undefined`, and a missed check crashes later with "cannot read properties of undefined". Strict mode catches many of these. Rust catches all of them, because "maybe missing" is a different type. You can't use an `Option<User>` as a `User` until you have checked it.

Exceptions are invisible: nothing in `function divide(a: number, b: number): number` tells you it can throw. In Rust the error is part of the return type, so every caller sees it and has to handle it, or pass it up with `Try`.

## Common mistakes

**Using try/catch** ([`errors/06-try-catch.ts`](examples/errors/06-try-catch.ts)):

```ts
try {
  console.log(divide(1, 0).unwrap());
} catch (e) {
  console.log("failed");
}
```

```
error: Rust has no try/catch. Return a Result, then use Try(...) or match(...).
  errors/06-try-catch.ts:5:1
    5 | try {
```

Use `match(divide(1, 0), { Ok: v => ..., Err: e => ... })`.

**Try in a function that doesn't return a Result** ([`errors/06-try-outside-result.ts`](examples/errors/06-try-outside-result.ts)):

```ts
function half(n: i32): i32 {
  return Try(divide(n, 2));
}
```

```
error: the `?` operator can only be used in a function that returns `Result` or `Option` (or another type that implements `FromResidual`) (cannot use the `?` operator in a function that returns `i32`)
  line 5: this function should return `Result` or `Option` to accept `?`
  errors/06-try-outside-result.ts:6
    6 | return Try(divide(n, 2));
```

`Try` passes the error up, so the function needs somewhere to put it: return `Result<i32, string>` and `Ok(Try(divide(n, 2)))`.

**A default on a borrowed field** ([`errors/06-default-on-borrowed-field.ts`](examples/errors/06-default-on-borrowed-field.ts)):

```ts
function contact(u: Ref<User>): string { return u.email ?? "no email"; }
```

```
error: cannot move out of `u.email` which is behind a shared reference (help: consider calling `.as_ref()` or `.as_mut()` to borrow the type's contents)
  line 2: `u.email` moved due to this method call
  errors/06-default-on-borrowed-field.ts:2
    2 | function contact(u: Ref<User>): string { return u.email ?? "no email"; }
  fix: you can't take a value out of something borrowed. Use clone(...).
```

`??` takes the value out, and you only borrowed `u`. Check first and clone, like `contact` above: `if (u.email !== undefined) return clone(u.email);`.

## Try it

1. Write `parsePort(text: str): Result<u16, string>` that returns an error for `0`.
2. Write `address(host: str, port: str): Result<string, string>` that uses `Try(parsePort(port))`.
3. Print both results of `address("localhost", "8080")` and `address("localhost", "0")` with `match`.
