# 5. Enums and switch

In TypeScript you describe "one of these" with unions: `"north" | "south"`, or objects with a `kind` field. Rust has a real type for this, the **enum**, and each case of an enum can carry its own data. Rust's `match` is like `switch`, but it checks that you handled every case. Ferroscript turns your unions into enums and your `switch` statements into `match`.

## What becomes what

| You write | Rust gets |
|---|---|
| `type Direction = "north" \| "east"` | `enum Direction { North, East }` |
| `enum Level { Low, Mid = 5, High }` | the same enum |
| `{ kind: "circle"; radius: f64 } \| { kind: "rect"; ... }` | `enum Shape { Circle { radius: f64 }, Rect { ... } }` |
| `switch` | `match` |
| `if (s.kind === "circle")` | `if let Shape::Circle { .. } = s` |
| `case 0: case 6:` | `0 \| 6 =>` |

The tag doesn't have to be called `kind`. Any field works if every case has it with a fixed text.

## What you write, what Rust gets

[`examples/05-enums.ts`](examples/05-enums.ts), trimmed:

```ts
type Direction = "north" | "east" | "south" | "west";

type Shape =
  | { kind: "circle"; radius: f64 }
  | { kind: "rect"; width: f64; height: f64 }
  | { kind: "empty" };

type Expr =
  | { kind: "num"; value: i64 }
  | { kind: "add"; left: Box<Expr>; right: Box<Expr> };

function area(s: Ref<Shape>): f64 {
  switch (s.kind) {
    case "circle": return Math.PI * s.radius ** 2;
    case "rect": return s.width * s.height;
    case "empty": return 0;
  }
}

function describe(s: Ref<Shape>): string {
  if (s.kind === "circle") return `a circle of radius ${s.radius}`;
  return "not a circle";
}

function evaluate(e: Ref<Expr>): i64 {
  switch (e.kind) {
    case "num": return e.value;
    case "add": return evaluate(e.left) + evaluate(e.right);
  }
}
```

```rust
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum Direction { North, East, South, West }

#[derive(Debug, Clone, PartialEq)]
pub enum Shape {
    Circle { radius: f64 },
    Rect { width: f64, height: f64 },
    Empty,
}

#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub enum Expr {
    Num { value: i64 },
    Add { left: Box<Expr>, right: Box<Expr> },
}

pub fn area(s: &Shape) -> f64 {
    match s {
        Shape::Circle { radius: s_radius } => {
            return std::f64::consts::PI * (*s_radius).powf(2.0);
        }
        Shape::Rect { width: s_width, height: s_height } => {
            return *s_width * *s_height;
        }
        Shape::Empty => {
            return 0.0;
        }
    }
}

pub fn describe(s: &Shape) -> String {
    if let Shape::Circle { radius: s_radius } = s {
        return format!("a circle of radius {}", *s_radius);
    }
    "not a circle".to_string()
}
```

Output of the full program:

```
East true
6 true
3.14 a circle of radius 1
6.00 not a circle
0.00 not a circle
42 weekend weekday
Rect { width: 2.0, height: 3.0 }
```

What to notice:

- Each `case` unpacks the fields it uses. `s.radius` inside `case "circle"` reads the circle's radius. Outside that case there is no radius to read.
- The first line printed `East`, not `east`. `console.log` shows an enum value by its Rust name.
- `Level.High as i32` gives `6`, because `Mid = 5` and `High` comes next.
- `left: Box<Expr>` puts the inner expression behind a pointer. You still build it as a plain object: `{ kind: "add", left: { kind: "num", value: 2 }, ... }`. The `Box::new` is added for you.

## Why Rust needs this

In TypeScript, a tagged union is a habit, not a type: at runtime it is an object with a `kind` string, and nothing stops you from making `{ kind: "circle" }` with no radius. A Rust enum is a real type. Rust stores which case it is, plus only the fields of that case. You can only reach `radius` after you have checked that it is a circle.

`match` must handle every case. When you add a new kind of shape, the compiler points at every `match` that needs updating. TypeScript does part of this too: a function that switches without covering every case gets "Function lacks ending return statement".

`Box` is needed for types that contain themselves. Rust has to know how big a value is. An `Expr` that holds two `Expr`s directly would be infinitely big. A `Box` is a fixed-size pointer to a value stored elsewhere, so the size is known.

## Common mistakes

**Falling through** ([`errors/05-fall-through.ts`](examples/errors/05-fall-through.ts)):

```ts
switch (n) {
  case 1:
    label = "one";
  case 2:
    label = "two";
    break;
  default:
    label = "many";
}
```

```
error: Every case needs a break or return. Rust never falls through.
  errors/05-fall-through.ts:4:5
    4 | case 1:
```

Empty cases stacked together (`case 0: case 6:`) are fine. A case with code needs a `break` or `return`.

**Reading a field before checking the kind** ([`errors/05-unchecked-field.ts`](examples/errors/05-unchecked-field.ts)):

```ts
function radius(s: Ref<Shape>): f64 {
  return s.radius;
}
```

```
error: Property 'radius' does not exist on type 'Ref<Shape>'.
  Property 'radius' does not exist on type '{ kind: "rect"; width: f64; height: f64; } & { __ref?: true | undefined; }'.
  errors/05-unchecked-field.ts:3:12
    3 | return s.radius;
```

TypeScript catches this one. Check `s.kind` first.

**Checking with an early return** ([`errors/05-early-return.ts`](examples/errors/05-early-return.ts)):

```ts
function radius(s: Ref<Shape>): f64 {
  if (s.kind !== "circle") return 0;
  return s.radius;
}
```

```
error: Check s.kind with a switch or if before reading "radius".
  errors/05-early-return.ts:4:10
    4 | return s.radius;
```

TypeScript accepts this, but Ferroscript doesn't follow the early `return` yet. Read the field inside the check: `if (s.kind === "circle") return s.radius; return 0;`.

**A union without a name** ([`errors/05-unnamed-union.ts`](examples/errors/05-unnamed-union.ts)):

```ts
function show(x: i32 | string) {
```

```
error: Give this union a name first: type Name = ... Rust needs a named enum.
  errors/05-unnamed-union.ts:1:18
    1 | function show(x: i32 | string) {
```

Only `T | null` works without a name (chapter 6). For anything else, declare a tagged union: `type Value = { kind: "num"; n: i32 } | { kind: "text"; s: string }`.

**A type that contains itself** ([`errors/05-recursive-no-box.ts`](examples/errors/05-recursive-no-box.ts)):

```ts
type Expr = { kind: "num"; value: i64 } | { kind: "add"; left: Expr; right: Expr };
```

```
error: recursive type `Expr` has infinite size
  line 1: recursive without indirection
  errors/05-recursive-no-box.ts:1
    1 | type Expr = { kind: "num"; value: i64 } | { kind: "add"; left: Expr; right: Expr };

error: cycle detected when computing when `Expr` needs drop
  errors/05-recursive-no-box.ts:1
    1 | type Expr = { kind: "num"; value: i64 } | { kind: "add"; left: Expr; right: Expr };
```

Wrap the inner ones: `left: Box<Expr>; right: Box<Expr>`.

## Try it

1. Add `{ kind: "triangle"; base: f64; height: f64 }` to `Shape`. Run it and fix what TypeScript points at.
2. Add `{ kind: "mul"; left: Box<Expr>; right: Box<Expr> }` to `Expr` and compute `2 + 3 * 4`.
3. Write `opposite(d: Direction): Direction` with a `switch`, and print `opposite("east")`.
