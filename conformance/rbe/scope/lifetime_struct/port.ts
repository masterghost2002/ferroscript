// A type `Borrowed` which houses a reference to an `i32`.
@Tuple
class Borrowed {
  constructor(public value: Ref<i32>) {}
}

// Similarly, both references here must outlive this structure.
interface NamedBorrowed {
  x: Ref<i32>;
  y: Ref<i32>;
}

// A union which is either an `i32` or a reference to one.
type Either =
  | { kind: "num"; value: i32 }
  | { kind: "ref"; value: Ref<i32> };

function main() {
  const x: i32 = 18;
  const y: i32 = 15;

  const single = new Borrowed(x);
  const double: NamedBorrowed = { x, y };
  const reference: Either = { kind: "ref", value: x };
  const number: Either = { kind: "num", value: y };

  console.log("x is borrowed in", single);
  console.log("x and y are borrowed in", double);
  console.log("x is borrowed in", reference);
  console.log("y is *not* borrowed in", number);
}
