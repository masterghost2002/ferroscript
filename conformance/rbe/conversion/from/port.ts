class Number {
  constructor(public value: i32) {}

  static from(item: i32): Number {
    return new Number(item);
  }
}

function main() {
  const num = Number.from(30);
  console.log(`My number is ${num}`);
}
