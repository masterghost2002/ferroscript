// `NanoSecond`, `Inch`, and `U64` are new names for `u64`.
type NanoSecond = u64;
type Inch = u64;
type U64 = u64;

function main() {
  // `NanoSecond` = `Inch` = `U64` = `u64`.
  const nanoseconds: NanoSecond = 5 as u64;
  const inches: Inch = 2 as U64;

  // Note that type aliases *don't* provide any extra type safety, because
  // aliases are *not* new types
  console.log(`${nanoseconds} nanoseconds + ${inches} inches = ${nanoseconds + inches} unit?`);
}
