/** @derive Copy */
interface P2 { x: i32; y: i32 }
interface Item { name: string; price: f64; tag?: string }
enum Color { Red, Green = 5, Blue }
type Dir = "up" | "down" | "left";
const LIMIT: i32 = 3;
const greeting = "hey";

class Node2 {
  next?: Box<Node2>;
  constructor(public value: i32) {}
}
class List {
  head: Option<Box<Node2>> = null;
  count: i32 = 0;
  add(v: i32) {
    const n = new Node2(v);
    this.count += 1;
    if (this.head !== null) { this.head.value += 100; }
    if (this.count === 1) this.head = n;
  }
}
class Counter {
  static readonly STEP: i32 = 2;
  n: i32;
  constructor(start: i32 = 10) { const twice = start * 2; this.n = twice; }
  static zero(): Counter { return new Counter(0); }
  tick() { this.n += Counter.STEP; }
  twice() { this.tick(); this.tick(); }
  finish(this: Own<Counter>): i32 { return this.n; }
}
function turn(d: Dir): Dir { switch (d) { case "up": return "down"; case "down": return "up"; default: return d; } }
function weekday(n: i32): string { switch (n) { case 0: case 6: return "weekend"; case 1: { return "monday"; } default: return "work"; } }
function parseCmd(s: str): i32 { switch (s) { case "go": return 1; case "stop": return 0; } return -1; }
function pair(): [i32, string] { return [7, "seven"]; }
function hello(name: str, times: usize = 2, end?: string): string { return greeting + " " + name.repeat(times) + (end ?? "!"); }
function each(f: FnMut<(n: i32) => void>) { for (let i: i32 = 0; i < LIMIT; i++) f(i); }
function first(xs: Ref<i32[]>): i32 { const f = xs.first(); if (f === null) return -1; return f * 2; }
function adder(n: i32): Box<(x: i32) => i32> { return move((x: i32) => x + n); }
function bump(ps: Mut<P2[]>) { for (const p of ps) p.x += 1; ps.push({ x: 0, y: 0 }); }
function grow(s: Mut<string>) { s += "..."; }

console.log(turn("up") === "down", turn("left"), Color.Green as i32, Color.Red as i32);
console.log(weekday(6), weekday(1), weekday(3), parseCmd("go"), parseCmd("x"));
const [num, word] = pair(); console.log(num, word);
console.log(hello("ab"), hello("x", 3, "?"), hello("x", 1));
let total: i32 = 0; each(n => { total += n; }); console.log(total);
console.log(first([4]), first([]), adder(3)(4));
const ps: P2[] = [{ x: 1, y: 2 }]; bump(ps); console.log(ps, ps.length);
let str1 = "a"; grow(str1); str1 += "b" + 1; console.log(str1, str1.length, str1.toUpperCase());
const base: Item = { name: "pen", price: 2, tag: "new" }; const other: Item = { ...clone(base), price: 3.5 }; console.log(other.price + 1, other.tag, base === other, base.tag === null);
const items: Item[] = [{ name: "b", price: 9 }, { name: "a", price: 1.5 }, other];
items.sort((a, b) => a.price - b.price); console.log(items.map(i => clone(i.name)).join(","));
const cheap = items.find(i => i.price < 2); if (cheap !== null) console.log(cheap.name);
const pricey = items.filter(i => i.price > 3); console.log(pricey.length, items.some(i => i.name === "pen"), items.every(i => i.price > 0));
console.log(items.reduce((s, i) => s + i.price, 0));
const l = new List(); l.add(1); l.add(2); console.log(l.count, l.head?.value);
const c = new Counter(); c.twice(); console.log(c.n, Counter.zero().n); console.log(c.finish());
let i: i32 = 10; while (i > 0) { i -= 3; if (i === 4) continue; if (i < 2) break; } console.log(i);
for (let a: i32 = 0, k: i32 = 9; a < k; a += 2) { if (a === 2) continue; if (a > 5) break; console.log("a", a, k); }
for (let d = 3; d >= 0; d--) console.log(d);
let q: i32 = 0; do { q++; } while (q < 5); console.log(q, 10 - (4 - 1), (2 + 3) * 4, 7 / 2, 2 ** 10, -(q + 1), 17 % 5);
const avg = (q as f64) / 2; console.log(avg, Math.max(q, 3), Math.sqrt(16), Math.floor(2.7), Math.abs(-3));
const cell = Rc.new(RefCell.new<i32[]>([1])); const cell2 = Rc.clone(cell); cell2.borrowMut().push(2); console.log(cell.borrow().length, Rc.strongCount(cell));
const seen = new Set<string>(); seen.add("a"); seen.add("a"); console.log(seen.size, seen.has("a"), seen.has("b"));
const ages = new Map<string, i32>(); ages.set("z", 1); for (const [k, v] of ages.entries()) console.log(k, v + 1); ages.delete("z"); console.log(ages.has("z"), ages.size);
const parsed = parse<i32>("42"), bad = parse<i32>("4x"); console.log(parsed.unwrap() + 1, bad.isErr(), parse<f64>("1.5").unwrapOr(0));
const grid: i32[][] = [[1, 2], [3, 4]]; grid[1][0] = 9; let sum: i32 = 0; for (const row of grid) for (const v of row) sum += v; console.log(sum, grid);
const nested: Option<i32>[] = [1, null]; console.log(nested); console.log("{braces} \"quotes\"", `x{${sum}}`);
for (const ch of "hi".chars()) console.log(ch, ch === "h");
const xs: i32[] = [3, 1, 2]; xs.sort(); xs.reverse(); console.log(xs, xs.includes(3), xs.indexOf(1), xs.slice(1), [...xs, 5]); xs.map((v, i) => v + (i as i32)).forEach(v => console.log(v));
let maybe: Option<i32> = null; if (maybe === null) maybe = 5; console.log(maybe, maybe! + 1);
const flag = !(sum > 3 && q < 2) || sum === 0; console.log(flag, 5 & 3 | 8, 1 << 4);
