function main() {
  // Because of the annotation, the compiler knows that `elem` has type u8.
  const elem: u8 = 5;

  // Create an empty array. Its element type is not known yet.
  const vec = [];

  // Insert `elem` in the array.
  vec.push(elem);
  // Now the compiler knows that `vec` is an array of `u8`s.

  console.log(vec);
}
