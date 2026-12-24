// Tuples can be used as function arguments and as return values.
function reverse(pair: [i32, boolean]): [boolean, i32] {
  // `const` can be used to bind the members of a tuple to variables.
  const [intParam, boolParam] = pair;
  return [boolParam, intParam];
}

// The following struct is for the activity.
@Tuple
class Matrix {
  constructor(public a: f32, public b: f32, public c: f32, public d: f32) {}
}

function main() {
  // A tuple with a bunch of different types.
  const longTuple: [u8, u16, u32, u64, i8, i16, i32, i64, f32, f64, char, boolean] =
    [1, 2, 3, 4, -1, -2, -3, -4, 0.1, 0.2, "a", true];

  // Values can be extracted from the tuple using tuple indexing.
  console.log(`Long tuple first value: ${longTuple[0]}`);
  console.log(`Long tuple second value: ${longTuple[1]}`);

  // Tuples can be tuple members.
  const tupleOfTuples: [[u8, u16, u32], [u64, i8], i16] = [[1, 2, 2], [4, -1], -2];

  // Tuples are printable.
  console.log("tuple of tuples:", tupleOfTuples);

  const pair: [i32, boolean] = [1, true];
  console.log("Pair is", pair);

  console.log("The reversed pair is", reverse(pair));

  // A one-element tuple.
  const single: [u32] = [5];
  console.log("One element tuple:", single);
  console.log("Just an integer:", 5 as u32);

  // Tuples can be destructured to create bindings.
  const tuple: [i32, string, f64, boolean] = [1, "hello", 4.5, true];

  const [a, b, c, d] = tuple;
  console.log(`${a}, ${JSON.stringify(b)}, ${c}, ${d}`);

  const matrix = new Matrix(1.1, 1.2, 2.1, 2.2);
  console.log(matrix);
}
