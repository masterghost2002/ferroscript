// @Tuple makes a Rust tuple struct: fields are numbered (.0, .1), and Debug prints `Inches(12)`.
// @Derive(Copy, PartialOrd) adds derives, like `/** @derive Copy */` does on interfaces.
@Tuple
@Derive(Copy, PartialOrd)
class Inches {
  constructor(public value: i32) {}
  double(): Inches { return new Inches(this.value * 2); }
}

@Tuple()
class Pair {
  constructor(public left: i32, public right: string) {}
}

function main() {
  const foot = new Inches(12);
  const copy = foot; // Copy: `foot` is still usable after this
  console.log(foot, copy.value, foot.double());
  const pair = new Pair(1, "one");
  console.log(pair, pair.right);
}
