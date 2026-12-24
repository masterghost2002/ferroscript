// Unlike C/C++, there's no restriction on the order of function definitions
function main() {
  // We can use this function here, and define it somewhere later
  fizzbuzzTo(100);
}

// Function that returns a boolean value
function isDivisibleBy(lhs: u32, rhs: u32): boolean {
  // Corner case, early return
  if (rhs === 0) {
    return false;
  }

  return lhs % rhs === 0;
}

// Functions that "don't" return a value actually return `void`
function fizzbuzz(n: u32): void {
  if (isDivisibleBy(n, 15)) {
    console.log("fizzbuzz");
  } else if (isDivisibleBy(n, 3)) {
    console.log("fizz");
  } else if (isDivisibleBy(n, 5)) {
    console.log("buzz");
  } else {
    console.log(n);
  }
}

// When a function returns nothing, the return type can be omitted
function fizzbuzzTo(n: u32) {
  for (let i = 1; i <= n; i++) {
    fizzbuzz(i);
  }
}
