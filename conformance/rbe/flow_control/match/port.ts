function main() {
  const number: i32 = 13;

  console.log(`Tell me about ${number}`);
  switch (number) {
    // Match a single value
    case 1:
      console.log("One!");
      break;
    // Match several values
    case 2:
    case 3:
    case 5:
    case 7:
    case 11:
      console.log("This is a prime");
      break;
    default:
      // Match an inclusive range
      if (number >= 13 && number <= 19) {
        console.log("A teen");
      } else {
        // Handle the rest of cases
        console.log("Ain't special");
      }
  }

  const boolean = true;
  // Match is an expression too
  const binary = boolean ? 1 : 0;

  console.log(`${boolean} -> ${binary}`);
}
