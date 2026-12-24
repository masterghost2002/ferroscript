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
| `@Tuple class X` | a tuple struct `struct X(...)`; fields are `.0`, `.1`... |
| `@Derive(Copy, PartialOrd) class X` | more derives: `#[derive(..., Copy, PartialOrd)]` |
| `debug(x)` / `debug(x, true)` | `format!("{:?}", x)` / `format!("{:#?}", x)` |
| an `add(other)` method, then `a + b` | `impl std::ops::Add` (also `sub`, `mul`, `div`, `rem` for `-` `*` `/` `%`) |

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
    println!("{} {:.1}", s.name(), s.area());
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

Look at the `#[derive(...)]` lines above. A derive asks Rust to write standard code for a type. Ferroscript adds `Debug` (so `console.log` can print it), `Clone` (so `clone()` works) and `PartialEq` (so `===` works). When no field is a decimal, a `Map` or a `Set`, it adds `Eq` and `Hash` too, so the type can be a `Map` key. To ask for more, put `@Derive(...)` on a class (see chapter 9).

## Tuple structs, `@Derive` and Debug text

Ferroscript uses decorators, the `@Name` lines you may know from NestJS, for Rust attributes on a class. `@Tuple` makes a **tuple struct**: a struct whose fields have positions instead of names. You still write and read the fields by name in TypeScript; Rust numbers them `.0`, `.1`, ... Tuple structs are common for small wrapper types, and they print short: `Meters(5.5)` instead of `Meters { value: 5.5 }`. `@Derive(...)` asks for more derives, and `debug(x)` gives a value's Debug text, the same text `console.log` prints for structs. `debug(x, true)` gives the pretty form, one field per line ([`examples/04-tuple-structs.ts`](examples/04-tuple-structs.ts)):

```ts
@Tuple
@Derive(Copy, PartialOrd)
class Meters {
  constructor(public value: f64) {}

  plus(other: Meters): Meters {
    return new Meters(this.value + other.value);
  }
}

@Tuple
class Rgb {
  constructor(public red: u8, public green: u8, public blue: u8) {}
}

function main() {
  const run = new Meters(5.5);
  const total = run.plus(run);
  console.log(run, total.value);

  const sky = new Rgb(135, 206, 235);
  console.log(sky, sky.blue);

  const peter: Person = { name: "Peter", age: 27 };
  console.log(`one line: ${debug(peter)}`);
  console.log(debug(peter, true));
}
```

```rust
#[derive(Debug, Clone, PartialEq, Copy, PartialOrd)]
pub struct Meters(pub f64);

impl Meters {
    pub fn new(value: f64) -> Self {
        Self(value)
    }

    pub fn plus(&self, other: Meters) -> Meters {
        Meters::new(self.0 + other.0)
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct Rgb(pub u8, pub u8, pub u8);

pub fn main() {
    let run = Meters::new(5.5);
    let total = run.plus(run);
    println!("{:?} {}", run, total.0);
    let sky = Rgb::new(135, 206, 235);
    println!("{:?} {}", sky, sky.2);
    let peter: Person = Person { name: "Peter".to_string(), age: 27 };
    println!("one line: {:?}", peter);
    println!("{:#?}", peter);
}
```

```
Meters(5.5) 11
Rgb(135, 206, 235) 235
one line: Person { name: "Peter", age: 27 }
Person {
    name: "Peter",
    age: 27,
}
```

`run.plus(run)` works, and `run` is still usable afterwards, because `@Derive(Copy)` makes `Meters` copy like a number (chapter 3). `JSON.stringify(x)` also works and means the same as `debug(x)`, with an indent meaning `debug(x, true)`. Keep in mind that the text is Rust's Debug format, not JSON. Decorators only work on classes; TypeScript doesn't allow them on interfaces.

## Operators on your own types

TypeScript has no way to make `+` work on a class. Ferroscript adds one: give the class an `add` method, and `a + b` calls it. `sub`, `mul`, `div` and `rem` do the same for `-`, `*`, `/` and `%`. These are the names Rust uses for its operator traits.

[`examples/04-operators.ts`](examples/04-operators.ts):

```ts
@Derive(Copy)
class Money {
  constructor(public cents: i64) {}

  add(other: Money): Money {
    return new Money(this.cents + other.cents);
  }

  mul(times: i64): Money {
    return new Money(this.cents * times);
  }

  toString(): string {
    return `$${this.cents / 100}.${(this.cents % 100).toString().padStart(2, "0")}`;
  }
}

function main() {
  const price = new Money(1250);
  const tip = new Money(205);
  const total: Money = price + tip;
  console.log(`total ${total}, three meals ${price * 3}`);
  console.log(price.add(tip).cents, price.cents);
}
```

```rust
impl std::ops::Add<Money> for Money {
    type Output = Money;
    fn add(self, rhs: Money) -> Money {
        Money::add(&self, rhs)
    }
}

impl std::ops::Mul<i64> for Money {
    type Output = Money;
    fn mul(self, rhs: i64) -> Money {
        Money::mul(&self, rhs)
    }
}

pub fn main() {
    let price = Money::new(1250);
    let tip = Money::new(205);
    let total: Money = price + tip;
    println!("total {}, three meals {}", total, price * 3);
    println!("{} {}", price.add(tip).cents, price.cents);
}
```

```
total $14.55, three meals $37.50
1455 1250
```

What to notice:

- The right side can be any type: `price * 3` multiplies `Money` by an `i64`.
- `const total: Money` has its type written. TypeScript doesn't know what `price + tip` gives, so without the type Ferroscript stops and asks for it. Inside `console.log` or as an argument, no type is needed.
- `a + b` gives both sides away, like passing them to a function. `Money` is `@Derive(Copy)`, so `price` is still usable. Without `Copy`, write `clone(a) + b` when you need `a` again.
- `price.add(tip)` still works as a normal method call.
- Your editor underlines `price + tip`, because to TypeScript it is an error. Ferroscript checks the `add` method instead, and reports a real mistake if there is one.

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
