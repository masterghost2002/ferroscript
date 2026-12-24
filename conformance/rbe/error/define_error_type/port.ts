// Define our error types. These may be customized for our error handling cases.
// Now we will be able to write our own errors, defer to an underlying error
// implementation, or do something in between.
class DoubleError {
  // Generation of an error is completely separate from how it is displayed.
  // There's no need to be concerned about cluttering complex logic with the display style.
  toString(): string {
    return "invalid first item to double";
  }
}

type DoubleResult<T> = Result<T, DoubleError>;

function doubleFirst(vec: string[]): DoubleResult<i32> {
  const first = vec.first();
  if (first === null) {
    throw new DoubleError();
  }
  const parsed = parse<i32>(first);
  if (parsed.isErr()) {
    throw new DoubleError();
  }
  return Ok(2 * parsed.unwrap());
}

function print(result: DoubleResult<i32>) {
  match(result, {
    Ok: n => console.log(`The first doubled is ${n}`),
    Err: e => console.log(`Error: ${e}`),
  });
}

function main() {
  const numbers = ["42", "93", "18"];
  const empty: string[] = [];
  const strings = ["tofu", "93", "18"];

  print(doubleFirst(numbers));
  print(doubleFirst(empty));
  print(doubleFirst(strings));
}
