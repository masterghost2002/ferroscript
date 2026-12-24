function doubleFirst(vec: string[]): Result<Option<i32>, string> {
  const first = vec.first();
  if (first === null) {
    return Ok(null);
  }
  const n = Try(parse<i32>(first));
  return Ok(2 * n);
}

function main() {
  const numbers = ["42", "93", "18"];
  const empty: string[] = [];
  const strings = ["tofu", "93", "18"];

  console.log("The first doubled is", doubleFirst(numbers));
  console.log("The first doubled is", doubleFirst(empty));
  console.log("The first doubled is", doubleFirst(strings));
}
