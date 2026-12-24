function main() {
  const vec1: i32[] = [1, 2, 3];
  const vec2: i32[] = [4, 5, 6];

  // `find` gives the first item that matches, or nothing.
  console.log("Find 2 in vec1:", vec1.find(x => x === 2));
  console.log("Find 2 in vec2:", vec2.find(x => x === 2));

  const array1: i32[] = [1, 2, 3];
  const array2: i32[] = [4, 5, 6];

  console.log("Find 2 in array1:", array1.find(x => x === 2));
  console.log("Find 2 in array2:", array2.find(x => x === 2));
}
