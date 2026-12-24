// Boxes, shared state, threads, default methods, closures and raw Rust.
type Expr =
  | { kind: "num"; value: i64 }
  | { kind: "add"; left: Box<Expr>; right: Box<Expr> }
  | { kind: "mul"; left: Box<Expr>; right: Box<Expr> };

function evaluate(e: Ref<Expr>): i64 {
  switch (e.kind) {
    case "num": return e.value;
    case "add": return evaluate(e.left) + evaluate(e.right);
    case "mul": return evaluate(e.left) * evaluate(e.right);
  }
}

abstract class Animal {
  abstract name(): string;
  speak(): string { return `${this.name()} makes a sound`; }
}
class Dog extends Animal {
  constructor(private title: string) { super(); }
  name(): string { return clone(this.title); }
}
class Cat extends Animal {
  name(): string { return "Cat"; }
  speak(): string { return "Meow"; }
}

class Stack<T> {
  items: T[] = [];
  push(x: T) { this.items.push(x); }
  pop(): Option<T> { return this.items.pop(); }
  get size(): usize { return this.items.length; }
}

class Point {
  constructor(public x: i32, public y: i32) {}
  toString(): string { return `(${this.x}, ${this.y})`; }
}

function apply(f: (n: i32) => i32, n: i32): i32 { return f(n); }

rust`
fn first_word<'a>(text: &'a str) -> &'a str {
    text.split(' ').next().unwrap_or("")
}
`;

function main() {
  const e: Expr = { kind: "add", left: { kind: "num", value: 2 }, right: { kind: "mul", left: { kind: "num", value: 3 }, right: { kind: "num", value: 4 } } };
  console.log("2 + 3 * 4 =", evaluate(e));

  const zoo: Box<Animal>[] = [new Dog("Rex"), new Cat()];
  for (const a of zoo) console.log(a.speak());

  const s = new Stack<i32>();
  for (let i = 0; i < 5; i++) { if (i === 3) continue; s.push(i); }
  let x: Option<i32>;
  while ((x = s.pop()) !== null) console.log("popped", x, "left", s.size);

  const counter = Arc.new(Mutex.new<i32>(0));
  const jobs: JoinHandle<void>[] = [];
  for (const id of range(0, 4)) {
    const mine = Arc.clone(counter);
    jobs.push(spawn(move(() => { let n = mine.lock(); n += 10; })));
  }
  while (true) { const j = jobs.pop(); if (j === null) break; j.join(); }
  console.log("threads counted to", counter.lock());

  const add: i32 = 7;
  console.log(apply(n => n + add, 1), `point ${new Point(1, -2)}`);

  const word = rust<string>`first_word("hello world").to_string()`;
  console.log(word);
}
