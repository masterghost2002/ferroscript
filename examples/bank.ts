interface Account { id: u32; owner: string; balance: i64 }
type TxError = { kind: "notFound"; id: u32 } | { kind: "tooPoor"; need: i64; have: i64 } | { kind: "same" };
class Bank {
  accounts = new Map<u32, Account>();
  log: string[] = [];
  private nextId: u32 = 1;
  open(owner: string, balance: i64): u32 {
    const id = this.nextId;
    this.accounts.set(id, { id, owner, balance });
    this.nextId += 1;
    this.log.push(`opened ${id}`);
    return id;
  }
  balance(id: u32): Result<i64, TxError> {
    const a = this.accounts.get(id);
    if (a === null) return Err({ kind: "notFound", id });
    return Ok(a.balance);
  }
  transfer(from: u32, to: u32, amount: i64): Result<void, TxError> {
    if (from === to) throw { kind: "same" };
    const have = Try(this.balance(from));
    Try(this.balance(to));
    if (have < amount) return Err({ kind: "tooPoor", need: amount, have });
    const a = this.accounts.get(from)!;
    this.accounts.set(from, { ...a, balance: have - amount });
    const b = this.accounts.get(to)!;
    this.accounts.set(to, { ...b, balance: b.balance + amount });
    return Ok();
  }
}
function describe(e: Ref<TxError>): string {
  if (e.kind === "tooPoor") return `need ${e.need} but have ${e.have}`;
  switch (e.kind) { case "notFound": return "no account " + e.id; case "same": return "same account"; default: return "other"; }
}
type Tree = { kind: "leaf" } | { kind: "node"; left: Box<Tree>; value: i32; right: Box<Tree> };
function insert(t: Tree, v: i32): Tree {
  return rust<Tree>`match t { Tree::Leaf => Tree::Node { left: Box::new(Tree::Leaf), value: v, right: Box::new(Tree::Leaf) }, n => n }`;
}
function total(t: Ref<Tree>): i32 { if (t.kind === "node") { return total(t.left) + t.value + total(t.right); } return 0; }
interface HasArea { area(): f64 }
class Sq implements HasArea { constructor(public s: f64) {} area(): f64 { return this.s * this.s; } }
function sum<T extends HasArea>(xs: Ref<T[]>): f64 { let t = 0; for (const x of xs) t += x.area(); return t; }
class Grid { cells: i32[][]; constructor(w: usize, h: usize) { this.cells = []; for (let y = 0; y < h; y++) { const row: i32[] = []; for (let x = 0; x < w; x++) row.push((x * y) as i32); this.cells.push(row); } } }
function isPrime(n: u32): boolean { if (n < 2) return false; for (let i = 2; i * i <= n; i++) if (n % i === 0) return false; return true; }
function fib(n: u32): u64 { return n < 2 ? n as u64 : fib(n - 1) + fib(n - 2); }
function main() {
  const bank = new Bank(); const a = bank.open("Asha", 100), b = bank.open("Ravi", 5);
  console.log(bank.transfer(a, b, 30).isOk(), bank.balance(a), bank.balance(b));
  const r = bank.transfer(a, b, 300);
  console.log(match(r, { Ok: () => "fine", Err: e => describe(e) }));
  console.log(total(insert({ kind: "leaf" }, 5)), sum([new Sq(2), new Sq(3)]));
  console.log(new Grid(3, 3).cells);
  let primes: u32[] = []; for (let i: u32 = 0; i < 30; i++) if (isPrime(i)) primes.push(i); console.log(primes, fib(20));
  const shared = Rc.new(RefCell.new(new Sq(1))); shared.borrowMut().s = 4; console.log(shared.borrow().area());
  const evens = range(0, 10).filter(n => n % 2 === 0).map(n => n * n); console.log(evens);
  let s = ""; for (const w of ["x", "y"]) { s += w; s += ","; } console.log(s);
}
