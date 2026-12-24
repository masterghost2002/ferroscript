function divide(a: i32, b: i32): Result<i32, string> {
  if (b === 0) throw new Error("can't divide by zero");
  return Ok(a / b);
}
function half(n: i32): i32 {
  return Try(divide(n, 2));
}
console.log(half(8));
