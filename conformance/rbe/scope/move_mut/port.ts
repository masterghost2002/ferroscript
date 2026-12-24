function main() {
  const immutableBox = Box.new<u32>(5);

  console.log(`immutable_box contains ${immutableBox}`);

  // Mutability error
  //immutableBox = 4;

  // *Move* the box, changing the ownership (and mutability)
  let mutableBox = immutableBox;

  console.log(`mutable_box contains ${mutableBox}`);

  // Modify the contents of the box
  mutableBox = 4;

  console.log(`mutable_box now contains ${mutableBox}`);
}
