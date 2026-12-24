type DoubleError =
  | { kind: "emptyVec" }
  // We will defer to the parse error implementation for their error.
  | { kind: "parse"; cause: string };

type DoubleResult<T> = Result<T, DoubleError>;

function describe(e: Ref<DoubleError>): string {
  switch (e.kind) {
    case "emptyVec":
      return "please use a vector with at least one element";
    // The wrapped error contains additional information and is available
    // via the `cause` field.
    case "parse":
      return "the provided string could not be parsed as int";
  }
}

function doubleFirst(vec: string[]): DoubleResult<i32> {
  const first = vec.first();
  if (first === null) {
    throw { kind: "emptyVec" };
  }
  // Wrap the parse error in our own error type.
  return match(parse<i32>(first), {
    Ok: parsed => Ok(2 * parsed),
    Err: e => Err({ kind: "parse", cause: e }),
  });
}

function print(result: DoubleResult<i32>) {
  match(result, {
    Ok: n => console.log(`The first doubled is ${n}`),
    Err: e => {
      console.log(`Error: ${describe(e)}`);
      if (e.kind === "parse") {
        console.log(`  Caused by: ${e.cause}`);
      }
    },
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
