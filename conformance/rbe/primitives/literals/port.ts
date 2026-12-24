function main() {
  // Integer addition
  console.log(`1 + 2 = ${(1 as u32) + 2}`);

  // Integer subtraction
  console.log(`1 - 2 = ${(1 as i32) - 2}`);

  // Scientific notation
  console.log(`1e4 is ${1e4}, -2.5e-3 is ${-2.5e-3}`);

  // Short-circuiting boolean logic
  console.log(`true AND false is ${true && false}`);
  console.log(`true OR false is ${true || false}`);
  console.log(`NOT true is ${!true}`);

  // Bitwise operations
  console.log(`0011 AND 0101 is ${((0b0011 as u32) & 0b0101).toString(2).padStart(4, "0")}`);
  console.log(`0011 OR 0101 is ${((0b0011 as u32) | 0b0101).toString(2).padStart(4, "0")}`);
  console.log(`0011 XOR 0101 is ${((0b0011 as u32) ^ 0b0101).toString(2).padStart(4, "0")}`);
  console.log(`1 << 5 is ${(1 as u32) << 5}`);
  console.log(`0x80 >> 2 is 0x${((0x80 as u32) >> 2).toString(16)}`);

  // Use underscores to improve readability!
  console.log(`One million is written as ${1_000_000 as u32}`);
}
