# 4. Structs, classes and traits

TypeScript uses interfaces and classes both for the shape of data and for shared behavior, and a class can extend another class. Rust keeps these apart. A **struct** holds data. An **impl** block adds methods to it. A **trait** describes behavior that many types share, like an interface with only methods. There is no inheritance. Ferroscript maps your interfaces and classes onto these, and works out the details such as which methods change `this`.

## What becomes what

| You write | Rust gets |
|---|---|
| `interface` with only fields | `struct` |
| `class` | `struct` + `impl` |
| `interface` with only methods | `trait` |
| `abstract class` | `trait` (methods with a body become default methods) |
| `class X implements Y` | `impl Y for X` |
| `function f<T extends Shape>` | `fn f<T: Shape>` |
| a `toString()` method | also `Display`, so `${x}` works |

## Structs and classes

[`examples/04-structs.ts`](examples/04-structs.ts):

```ts
interface Point { x: i32; y: i32 }

class Counter {
  static readonly STEP: i32 = 5;
  private count: i32 = 0;
  constructor(public label: string) {}

  static named(label: str): Counter {
    return new Counter(label);
  }
  tick() { this.count += Counter.STEP; }
  get value(): i32 { return this.count; }
  toString(): string { return `${this.label}=${this.count}`; }
  finish(this: Own<Counter>): string { return this.label; }
}

function main() {
  const p: Point = { x: 1, y: -2 };
  const q: Point = { ...clone(p), y: 5 };
  console.log(p, q, p === q, p === clone(p));

  const c = Counter.named("clicks");
  c.tick();
  c.tick();
  console.log(c.value, `${c}`);
  const label = c.finish();
  console.log("done with", label);
}
```

```rust
#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct Point {
    pub x: i32,
    pub y: i32,
}

#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct Counter {
    pub label: String,
    pub count: i32,
}

impl Counter {
    pub const STEP: i32 = 5;
    pub fn new(label: String) -> Self {
        let mut count: i32 = 0;
        Self { label, count }
    }

    pub fn named(label: &str) -> Counter {
        Counter::new(label.to_string())
    }

    pub fn tick(&mut self) {
        self.count += Counter::STEP;
    }

    pub fn value(&self) -> i32 {
        self.count
    }
    // ... to_string, and the Display impl that uses it

    pub fn finish(self) -> String {
        self.label
    }
}
```

Output:

```
Point { x: 1, y: -2 } Point { x: 1, y: 5 } false true
10 clicks=10
done with clicks
```

What to notice:

- The constructor becomes `new`, and `new Counter(...)` becomes `Counter::new(...)`. `public label` in the constructor becomes a field.
- `tick` changes `this`, so it gets `&mut self`. `value` only reads, so it gets `&self`. You never write these. Ferroscript looks at what each method does.
- `this: Own<Counter>` makes `finish` take `self`: it uses up the object. After `c.finish()`, `c` is gone (chapter 3).
- `static readonly` becomes a `const`, and a getter becomes a normal method.
- `{ ...clone(p), y: 5 }` works. The spread must come first.
- `private` is checked by TypeScript only. In the Rust every field is `pub`.
- `===` on objects compares the **contents**. In TypeScript it would compare identity, and `p === clone(p)` would be `false`.

## Traits and generics

[`examples/04-traits.ts`](examples/04-traits.ts), trimmed:

```ts
interface Shape {
  area(): f64;
  name(): string;
}

class Circle implements Shape {
  constructor(public radius: f64) {}
  area(): f64 { return Math.PI * this.radius * this.radius; }
  name(): string { return "circle"; }
}

abstract class Pet {
  abstract name(): string;
  greet(): string { return `${this.name()} says hi`; }
}

function report(s: Ref<Shape>) {
  console.log(s.name(), s.area().toFixed(1));
}

function totalArea<T extends Shape>(items: Ref<T[]>): f64 {
  let sum = 0;
  for (const it of items) sum += it.area();
  return sum;
}

// in main:
const shapes: Box<Shape>[] = [new Circle(2), new Square(2)];
for (const s of shapes) console.log(s.name(), "has area", s.area().toFixed(2));
```

```rust
pub trait Shape {
    fn area(&self) -> f64;
    fn name(&self) -> String;
}

impl Shape for Circle {
    fn area(&self) -> f64 {
        std::f64::consts::PI * self.radius * self.radius
    }

    fn name(&self) -> String {
        "circle".to_string()
    }
}

pub trait Pet {
    fn name(&self) -> String;
    fn greet(&self) -> String {
        format!("{} says hi", self.name())
    }
}

pub fn report(s: &dyn Shape) {
    println!("{} {}", s.name(), format!("{:.1}", s.area()));
}

pub fn total_area<T: Shape>(items: &Vec<T>) -> f64 {
    let mut sum = 0.0;
    for it in items.iter() {
        sum += it.area();
    }
    sum
}

// in main:
let shapes: Vec<Box<dyn Shape>> = vec![Box::new(Circle::new(2.0)), Box::new(Square::new(2.0))];
```

- `Ref<Shape>` becomes `&dyn Shape`: a borrow of any type that has the trait.
- `Box<Shape>[]` is a list of different shapes. Each item lives in a `Box`, a pointer.
- `T extends Shape` becomes `T: Shape`. You can also use Rust's built-in traits as bounds: `T extends PartialOrd & Copy` lets you compare with `>` and copy items. See `biggest` in the full file.
- An `abstract class` with only methods becomes a trait, and its methods with a body become default methods.

## Derives

Look at the `#[derive(...)]` lines above. A derive asks Rust to write standard code for a type. Ferroscript adds `Debug` (so `console.log` can print it), `Clone` (so `clone()` works) and `PartialEq` (so `===` works). When no field is a decimal, a `Map` or a `Set`, it adds `Eq` and `Hash` too, so the type can be a `Map` key. To ask for more, see `@derive` in chapter 9.

## Why Rust needs this

Rust has to know the exact size of every value when it compiles, so it can place it in memory without a garbage collector. A `Circle` and a `Square` have different sizes. When you want "any shape", Rust can't make room for an unknown size, so it uses a pointer: `&dyn Shape` when borrowing, `Box<dyn Shape>` when owning.

Inheritance is left out on purpose. With traits, each type says exactly which behavior it has, and there is no chain of parent classes to read through.

## Common mistakes

**Extending a class** ([`errors/04-class-inheritance.ts`](examples/errors/04-class-inheritance.ts)):

```ts
class Animal {
  constructor(public name: string) {}
}
class Dog extends Animal {
  bark(): string { return "woof"; }
}
```

```
error: Rust has no class inheritance. Make "Animal" an interface or abstract class, or keep it as a field.
  errors/04-class-inheritance.ts:4:19
    4 | class Dog extends Animal {
```

`extends` works only with an `abstract class` that has only methods. Otherwise give `Dog` an `animal: Animal` field.

**Fields in a trait** ([`errors/04-fields-in-trait.ts`](examples/errors/04-fields-in-trait.ts)):

```ts
interface Shape {
  sides: u32;
  area(): f64;
}
```

```
error: An interface with methods becomes a Rust trait, and traits can't have fields. Use a method instead.
  errors/04-fields-in-trait.ts:1:1
    1 | interface Shape {
```

Write `sides(): u32;` instead.

**Using a trait as a plain type** ([`errors/04-trait-as-value.ts`](examples/errors/04-trait-as-value.ts)):

```ts
const s: Shape = new Square(2);
```

```
error: "Shape" can be many different types, so Rust needs a pointer here. Use Box<Shape>.
  errors/04-trait-as-value.ts:6:10
    6 | const s: Shape = new Square(2);
```

Write `const s: Box<Shape> = new Square(2);`, or just `const s = new Square(2);`.

**A generic with no bound** ([`errors/04-generic-no-bound.ts`](examples/errors/04-generic-no-bound.ts)):

```ts
function show<T>(x: T) {
  console.log(`${x}`);
}
```

```
error: `T` doesn't implement `Debug` (`T` cannot be formatted using `{:?}` because it doesn't implement `Debug`)
  line 2: required by this formatting parameter
  errors/04-generic-no-bound.ts:2
    2 | console.log(`${x}`);
```

Rust only lets you do what the bound promises. Write `function show<T extends Display>(x: T)`.

**An object with no type** ([`errors/04-untyped-object.ts`](examples/errors/04-untyped-object.ts)):

```ts
const p = { x: 1, y: 2 };
```

```
error: Say what type this object is, like const p: Point = { ... }
  errors/04-untyped-object.ts:1:11
    1 | const p = { x: 1, y: 2 };
```

Every Rust struct has a name. Declare `interface Point { x: i32; y: i32 }` and write `const p: Point = ...`.

## Try it

1. Add a `Triangle` class that implements `Shape` and put one in the `shapes` list.
2. Add `perimeter(): f64` to `Shape`. Let TypeScript show you every class that now needs it.
3. Give `Counter` a `reset()` method. Run `ferro show` and check that it got `&mut self`.
