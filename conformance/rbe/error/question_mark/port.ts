function multiply(firstNumberStr: str, secondNumberStr: str): Result<i32, string> {
  const firstNumber = Try(parse<i32>(firstNumberStr));
  const secondNumber = Try(parse<i32>(secondNumberStr));

  return Ok(firstNumber * secondNumber);
}

function print(result: Result<i32, string>) {
  match(result, {
    Ok: n => console.log(`n is ${n}`),
    Err: e => console.log(`Error: ${e}`),
  });
}

function main() {
  print(multiply("10", "2"));
  print(multiply("t", "2"));
}
