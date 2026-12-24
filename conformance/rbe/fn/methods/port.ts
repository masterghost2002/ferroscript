class Point {
  constructor(public x: f64, public y: f64) {}

  // Static methods don't need to be called with an instance.
  static origin(): Point {
    return new Point(0, 0);
  }
}

class Rectangle {
  constructor(public p1: Point, public p2: Point) {}

  area(): f64 {
    // `this` gives access to the struct fields via the dot operator
    const { x: x1, y: y1 } = this.p1;
    const { x: x2, y: y2 } = this.p2;

    return Math.abs((x1 - x2) * (y1 - y2));
  }

  perimeter(): f64 {
    const { x: x1, y: y1 } = this.p1;
    const { x: x2, y: y2 } = this.p2;

    return 2 * (Math.abs(x1 - x2) + Math.abs(y1 - y2));
  }

  // This method requires the caller object to be mutable
  translate(x: f64, y: f64) {
    this.p1.x += x;
    this.p2.x += x;

    this.p1.y += y;
    this.p2.y += y;
  }
}

// `Pair` owns resources: two heap allocated integers
class Pair {
  constructor(public first: Box<i32>, public second: Box<i32>) {}

  // This method "consumes" the resources of the caller object
  destroy(this: Own<Pair>) {
    // Destructure `this`
    const { first, second } = this;

    console.log(`Destroying Pair(${first}, ${second})`);
  }
}

function main() {
  const rectangle = new Rectangle(Point.origin(), new Point(3, 4));

  // Methods are called using the dot operator
  console.log(`Rectangle perimeter: ${rectangle.perimeter()}`);
  console.log(`Rectangle area: ${rectangle.area()}`);

  const square = new Rectangle(Point.origin(), new Point(1, 1));

  // Mutable objects can call mutable methods
  square.translate(1, 1);

  const pair = new Pair(Box.new(1), Box.new(2));

  pair.destroy();
}
