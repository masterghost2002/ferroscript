// Changing `this.nextCount` is not a change to `this.next`, so `this.next` is only borrowed to read.
class Chain {
  next: Option<Box<Chain>> = null;
  nextCount: i32 = 0;
  value: i32 = 1;

  show(): i32 { return this.value; }

  visit(): i32 {
    if (this.next !== null) {
      this.nextCount += 1;
      return this.show() + this.next.value;
    }
    return 0;
  }
}

function main() {
  const chain = new Chain();
  chain.next = new Chain();
  console.log(chain.visit(), chain.nextCount);
}
