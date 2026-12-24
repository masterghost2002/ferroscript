// A generator that yields the Fibonacci sequence, forever.
function* fibonacci(): Generator<u32> {
  let curr: u32 = 0;
  let next: u32 = 1;
  while (true) {
    const current = curr;
    curr = next;
    next = current + next;
    yield current;
  }
}

function main() {
  // An iterator over 0, 1 and 2.
  const sequence = range(0, 3).values();

  // `next` gives the next item, or nothing at the end.
  console.log("Four consecutive `next` calls on 0..3");
  console.log(">", sequence.next());
  console.log(">", sequence.next());
  console.log(">", sequence.next());
  console.log(">", sequence.next());

  // `for` works through an iterator until it is done.
  console.log("Iterate through 0..3 using `for`");
  for (const i of range(0, 3)) {
    console.log(">", i);
  }

  // The `take(n)` method reduces an iterator to its first `n` terms.
  console.log("The first four terms of the Fibonacci sequence are: ");
  for (const i of fibonacci().take(4)) {
    console.log(">", i);
  }

  // The `drop(n)` method shortens an iterator by dropping its first `n` terms.
  console.log("The next four terms of the Fibonacci sequence are: ");
  for (const i of fibonacci().drop(4).take(4)) {
    console.log(">", i);
  }

  const array: u32[] = [1, 3, 3, 7];

  console.log("Iterate the following array", array);
  for (const i of array) {
    console.log(">", i);
  }
}
