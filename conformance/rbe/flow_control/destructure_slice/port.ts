function main() {
  // Try changing the values in the array!
  const array: i32[] = [1, -2, 6];

  const [first, second, ...rest] = array;
  if (first === 0) {
    console.log(`array[0] = 0, array[1] = ${second}, array[2] = ${rest[0]}`);
  } else if (first === 1) {
    // Ignore the second element
    console.log(`array[0] = 1, array[2] = ${rest[0]} and array[1] was ignored`);
  } else if (first === -1) {
    // Ignore everything after the second element
    console.log(`array[0] = -1, array[1] = ${second} and all the other ones were ignored`);
  } else if (first === 3) {
    // Keep the rest in another array
    console.log(`array[0] = 3, array[1] = ${second} and the other elements were ${rest}`);
  } else {
    const middle = array.slice(1, array.length - 1);
    const last = array[array.length - 1];
    console.log(`array[0] = ${first}, middle = ${middle}, array[2] = ${last}`);
  }
}
