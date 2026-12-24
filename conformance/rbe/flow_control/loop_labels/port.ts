function main() {
  outer: while (true) {
    console.log("Entered the outer loop");

    inner: while (true) {
      console.log("Entered the inner loop");

      // This would break only the inner loop
      //break;

      // This breaks the outer loop
      break outer;
    }

    console.log("This point will never be reached");
  }

  console.log("Exited the outer loop");
}
