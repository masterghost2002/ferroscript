function main() {
  // Make `optional` of type `Option<i32>`
  let optional: Option<i32> = 0;

  // This reads: "while `optional` holds a value, do..."
  while (optional !== null) {
    if (optional > 9) {
      console.log("Greater than 9, quit!");
      optional = null;
    } else {
      console.log(`\`i\` is \`${optional}\`. Try again.`);
      optional = optional + 1;
    }
  }
}
