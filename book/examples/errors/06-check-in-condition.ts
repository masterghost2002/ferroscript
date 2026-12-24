function big(x: Option<i32>): i32 {
  if (x !== null && x > 3) return x;
  return 0;
}
console.log(big(5));
