function main() {
  const color = "green";

  // A closure to print `color` which immediately borrows `color`
  const print = () => console.log(`\`color\`: ${color}`);

  // Call the closure using the borrow.
  print();

  // `color` can be borrowed immutably again
  const _reborrow = ref(color);
  print();

  // A move or reborrow is allowed after the final use of `print`
  const _colorMoved = color;

  let count: i32 = 0;
  // A closure to increment `count` borrows it mutably.
  const inc = () => {
    count += 1;
    console.log(`\`count\`: ${count}`);
  };

  // Call the closure.
  inc();
  inc();

  // The closure no longer needs to borrow `count`.
  const _countReborrowed = mut(count);

  // A non-copy type.
  const movable = Box.new<i32>(3);

  // `drop` takes ownership, so the closure takes `movable` by value.
  const consume = () => {
    console.log(`\`movable\`: ${movable}`);
    drop(movable);
  };

  // `consume` consumes the variable so this can only be called once.
  consume();
}
