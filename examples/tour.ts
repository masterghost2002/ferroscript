// Normal TypeScript. A union with a "kind" becomes a Rust enum, and switch becomes match.
type Shape =
  | { kind: "circle"; radius: f64 }
  | { kind: "rect"; width: f64; height: f64 }
  | { kind: "empty" };

function area(shape: Ref<Shape>): f64 {
  switch (shape.kind) {
    case "circle": return Math.PI * shape.radius ** 2;
    case "rect": return shape.width * shape.height;
    case "empty": return 0;
  }
}

type Level = "low" | "high";

interface User { name: string; age: u32; email?: string }

interface Greeter { greet(): string; rename(name: string): void }

class Person implements Greeter {
  private visits: i32 = 0;
  constructor(public user: User) {}
  greet(): string { return `Hi, I'm ${this.user.name}, ${this.user.age}`; }
  rename(name: string) { this.user.name = name; this.visits++; }
}

function sayHi(g: Ref<Greeter>) { console.log(g.greet()); }

function divide(a: i32, b: i32): Result<i32, string> {
  if (b === 0) throw new Error("can't divide by zero");
  return Ok(a / b);
}

function average(a: i32, b: i32, by: i32): Result<i32, string> {
  const total = Try(divide(a + b, by));
  return Ok(total + 1);
}

function addOne(n: Mut<i32>) { n += 1; }

function largest<T extends PartialOrd & Copy>(items: Ref<T[]>): Option<T> {
  if (items.isEmpty()) return null;
  let best = items[0];
  for (let i = 1; i < items.length; i++) {
    if (items[i] > best) best = items[i];
  }
  return best;
}

function level(n: i32): Level { return n > 10 ? "high" : "low"; }

function main() {
  const shapes: Shape[] = [{ kind: "circle", radius: 2 }, { kind: "rect", width: 3, height: 4 }, { kind: "empty" }];
  for (const s of shapes) console.log("area", area(s).toFixed(2));

  const p = new Person({ name: "Asha", age: 30 });
  sayHi(p);
  p.rename("Ravi");
  sayHi(p);
  console.log(p.user);

  console.log(average(10, 20, 3), average(1, 2, 0));
  console.log(match(divide(8, 2), { Ok: v => `got ${v}`, Err: e => `failed: ${e}` }));

  let count: i32 = 5;
  addOne(count);
  console.log(count);

  const nums: i32[] = [4, 8, 15, 16, 23, 42];
  const big = nums.filter(n => n > 10).map(n => n * 2);
  console.log(big, big[0] + 1, nums.reduce((a, b) => a + b, 0));

  const top = largest(nums);
  if (top !== null) console.log(`largest is ${top}, level ${level(top)}`);

  const words = new Map<string, i32>();
  for (const w of "the cat and the dog and the bird".split(" ")) words.set(clone(w), (words.get(w) ?? 0) + 1);
  const names = words.keys();
  names.sort();
  for (const n of names) console.log(n, words.get(n) ?? 0);
}
