// enum with implicit discriminator (starts at 0)
enum Number {
  Zero,
  One,
  Two,
}

// enum with explicit discriminator
enum Color {
  Red = 0xff0000,
  Green = 0x00ff00,
  Blue = 0x0000ff,
}

function main() {
  // enums can be cast as integers.
  console.log(`zero is ${Number.Zero as i32}`);
  console.log(`one is ${Number.One as i32}`);

  console.log(`roses are #${(Color.Red as u32).toString(16).padStart(6, "0")}`);
  console.log(`violets are #${(Color.Blue as u32).toString(16).padStart(6, "0")}`);
}
