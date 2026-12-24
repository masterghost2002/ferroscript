// `printOne` takes a reference to an `i32`.
function printOne(x: Ref<i32>) {
  console.log(`\`print_one\`: x is ${x}`);
}

// Mutable references work the same way.
function addOne(x: Mut<i32>) {
  x += 1;
}

// Multiple elements with different lifetimes.
function printMulti(x: Ref<i32>, y: Ref<i32>) {
  console.log(`\`print_multi\`: x is ${x}, y is ${y}`);
}

// Returning references that have been passed in is acceptable.
function passX(x: Ref<i32>, _: Ref<i32>): Ref<i32> {
  return x;
}

function main() {
  const x: i32 = 7;
  const y: i32 = 9;

  printOne(x);
  printMulti(x, y);

  const z = passX(x, y);
  printOne(z);

  let t: i32 = 3;
  addOne(t);
  printOne(t);
}
