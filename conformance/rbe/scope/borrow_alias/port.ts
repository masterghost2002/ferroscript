interface Point {
  x: i32;
  y: i32;
  z: i32;
}

function main() {
  const point: Point = { x: 0, y: 0, z: 0 };

  const borrowedPoint = ref(point);
  const anotherBorrow = ref(point);

  // Data can be accessed via the references and the original owner
  console.log(`Point has coordinates: (${borrowedPoint.x}, ${anotherBorrow.y}, ${point.z})`);

  // Error! Can't borrow `point` as mutable because it's currently
  // borrowed as immutable.
  // const mutableBorrow = mut(point);

  // The borrowed values are used again here
  console.log(`Point has coordinates: (${borrowedPoint.x}, ${anotherBorrow.y}, ${point.z})`);

  // The immutable references are no longer used for the rest of the code so
  // it is possible to reborrow with a mutable reference.
  const mutableBorrow = mut(point);

  // Change data via mutable reference
  mutableBorrow.x = 5;
  mutableBorrow.y = 2;
  mutableBorrow.z = 1;

  console.log(`Point has coordinates: (${mutableBorrow.x}, ${mutableBorrow.y}, ${mutableBorrow.z})`);

  // The mutable reference is no longer used for the rest of the code so it
  // is possible to reborrow
  const newBorrowedPoint = ref(point);
  console.log(`Point now has coordinates: (${newBorrowedPoint.x}, ${newBorrowedPoint.y}, ${newBorrowedPoint.z})`);
}
