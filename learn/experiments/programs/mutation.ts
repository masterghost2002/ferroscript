// Used by learn/05. Nothing here says `mut`, yet the Rust needs it in three places.
class Counter {
  n: i32 = 0;
  tick() { this.n += 1; }
  twice() { this.tick(); this.tick(); }
}
const c = new Counter();
c.twice();
const items: i32[] = [];
items.push(c.n);
console.log(items);
