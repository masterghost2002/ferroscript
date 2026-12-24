interface HasArea {
  area(): f64;
}

class Rectangle implements HasArea {
  constructor(public length: f64, public height: f64) {}

  area(): f64 {
    return this.length * this.height;
  }
}

class Triangle {
  constructor(public length: f64, public height: f64) {}
}

// The generic `T` must implement `Debug`. Regardless
// of the type, this will work properly.
function printDebug<T extends Debug>(t: Ref<T>) {
  console.log(t);
}

// `T` must implement `HasArea`. Any type which meets
// the bound can access `HasArea`'s function `area`.
function area<T extends HasArea>(t: Ref<T>): f64 {
  return t.area();
}

function main() {
  const rectangle = new Rectangle(3, 4);
  const _triangle = new Triangle(3, 4);

  printDebug(rectangle);
  console.log(`Area: ${area(rectangle)}`);
}
