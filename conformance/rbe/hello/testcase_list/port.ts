// A structure that wraps a list of numbers.
class List {
  constructor(public items: i32[]) {}

  toString(): string {
    let out = "[";
    // Add a comma before every element except the first.
    for (let index = 0; index < this.items.length; index++) {
      if (index !== 0) out += ", ";
      out += this.items[index];
    }
    return out + "]";
  }
}

function main() {
  const v = new List([1, 2, 3]);
  console.log(`${v}`);
}
