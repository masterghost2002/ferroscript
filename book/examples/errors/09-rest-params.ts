function sum(...nums: i32[]): i32 {
  return nums.reduce((a, b) => a + b, 0);
}
