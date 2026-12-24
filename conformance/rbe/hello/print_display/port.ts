// A structure holding two numbers. TypeScript has no tuple structs, so it is a class.
class MinMax {
  constructor(public min: i64, public max: i64) {}
  toString(): string {
    return `(${this.min}, ${this.max})`;
  }
}

// A structure with named fields, printable with toString.
class Point2D {
  constructor(public x: f64, public y: f64) {}
  toString(): string {
    return `x: ${this.x}, y: ${this.y}`;
  }
}

function main() {
  const minmax = new MinMax(0, 14);

  console.log("Compare structures:");
  console.log(`Display: ${minmax}`);
  console.log("Debug:", minmax);

  const bigRange = new MinMax(-300, 300);
  const smallRange = new MinMax(-3, 3);

  console.log(`The big range is ${bigRange} and the small is ${smallRange}`);

  const point = new Point2D(3.3, 7.2);

  console.log("Compare points:");
  console.log(`Display: ${point}`);
  console.log("Debug:", point);
}
