function main() {
  const triple: [i32, i32, i32] = [0, -2, 3];

  console.log("Tell me about", triple);
  // Destructure the tuple, then look at its parts
  const [first, y, z] = triple;
  if (first === 0) {
    console.log(`First is \`0\`, \`y\` is ${y}, and \`z\` is ${z}`);
  } else if (first === 1) {
    console.log("First is `1` and the rest doesn't matter");
  } else if (z === 2) {
    console.log("last is `2` and the rest doesn't matter");
  } else if (first === 3 && z === 4) {
    console.log("First is `3`, last is `4`, and the rest doesn't matter");
  } else {
    console.log("It doesn't matter what they are");
  }
}
