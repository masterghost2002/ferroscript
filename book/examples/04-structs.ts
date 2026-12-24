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
