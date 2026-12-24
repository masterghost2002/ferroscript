function isOdd(n: u32): boolean {
  return n % 2 === 1;
}

function main() {
  console.log("Find the sum of all the numbers with odd squares under 1000");
  const upper: u32 = 1000;

  // Imperative approach
  // Declare accumulator variable
  let acc: u32 = 0;
  // Iterate: 0, 1, 2, ... to infinity
  for (let n: u32 = 0; ; n++) {
    // Square the number
    const nSquared = n * n;

    if (nSquared >= upper) {
      // Break loop if exceeded the upper limit
      break;
    } else if (isOdd(nSquared)) {
      // Accumulate value, if it's odd
      acc += n;
    }
  }
  console.log(`imperative style: ${acc}`);

  // Functional approach
  const sum = range(0, upper)
    .filter(n => n * n < upper) // Below upper limit
    .filter(n => isOdd(n * n)) // That are odd
    .reduce((total, n) => total + n, 0); // Sum them
  console.log(`functional style: ${sum}`);
}
