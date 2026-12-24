interface Person {
  name: string;
  age: u8;
}

// A unit struct
class Unit {}

// A tuple struct
type Pair = [i32, f32];

// A struct with two fields
interface Point {
  x: f32;
  y: f32;
}

// Structs can be reused as fields of another struct
interface Rectangle {
  // A rectangle can be specified by where the top left and bottom right
  // corners are in space.
  topLeft: Point;
  bottomRight: Point;
}

function main() {
  // Create struct with field init shorthand
  const name = "Peter";
  const age: u8 = 27;
  const peter: Person = { name, age };

  // Print debug struct
  console.log(peter);

  // Instantiate a `Point`
  const point: Point = { x: 5.2, y: 0.4 };
  const anotherPoint: Point = { x: 10.3, y: 0.2 };

  // Access the fields of the point
  console.log(`point coordinates: (${point.x}, ${point.y})`);

  // Make a new point by using struct update syntax to use the fields of our
  // other one
  const bottomRight: Point = { ...anotherPoint, x: 10.3 };

  // `bottomRight.y` will be the same as `anotherPoint.y` because we used that field
  // from `anotherPoint`
  console.log(`second point: (${bottomRight.x}, ${bottomRight.y})`);

  // Destructure the point using a destructuring assignment
  const { x: leftEdge, y: topEdge } = point;

  const _rectangle: Rectangle = {
    // struct instantiation is an expression too
    topLeft: { x: leftEdge, y: topEdge },
    bottomRight,
  };

  // Instantiate a unit struct
  const _unit = new Unit();

  // Instantiate a tuple struct
  const pair: Pair = [1, 0.1];

  // Access the fields of a tuple struct
  console.log(`pair contains ${pair[0]} and ${pair[1]}`);

  // Destructure a tuple struct
  const [integer, decimal] = pair;

  console.log(`pair contains ${integer} and ${decimal}`);
}
