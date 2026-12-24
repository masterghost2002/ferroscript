// `throw` returns Err also when the return type is an alias of Result.
type Checked<T> = Result<T, string>;

function half(n: i32): Checked<i32> {
  if (n % 2 !== 0) throw "odd number";
  return Ok(n / 2);
}

function main() {
  console.log(half(4), half(3));
}
