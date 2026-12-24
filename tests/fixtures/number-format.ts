function main() {
  const flags: u32 = 0b0101;
  const color: u32 = 0xff8800;
  const price: f64 = 3.14159;
  console.log(`bits ${flags.toString(2).padStart(8, "0")}`);
  console.log(`hex #${color.toString(16)}, octal ${(8 as u32).toString(8)}`);
  console.log(`price [${price.toFixed(2).padStart(8)}] [${"ab".padEnd(4, ".")}]`);
  const label = (255 as u8).toString(16).padStart(4, "0");
  console.log(label, price.toFixed(1));
}
