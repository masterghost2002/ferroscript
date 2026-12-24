function divide(a: i32, b: i32): Result<i32, string> {
  if (b === 0) throw new Error("can't divide by zero");
  return Ok(a / b);
}
try {
  console.log(divide(1, 0).unwrap());
} catch (e) {
  console.log("failed");
}
