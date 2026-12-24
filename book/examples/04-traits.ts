interface Shape {
  area(): f64;
  name(): string;
}

class Circle implements Shape {
  constructor(public radius: f64) {}
  area(): f64 { return Math.PI * this.radius * this.radius; }
  name(): string { return "circle"; }
}

class Square implements Shape {
  constructor(public side: f64) {}
  area(): f64 { return this.side * this.side; }
  name(): string { return "square"; }
}

abstract class Pet {
  abstract name(): string;
  greet(): string { return `${this.name()} says hi`; }
}
class Dog extends Pet {
  name(): string { return "Rex"; }
}

function report(s: Ref<Shape>) {
  console.log(s.name(), s.area().toFixed(1));
}

function totalArea<T extends Shape>(items: Ref<T[]>): f64 {
  let sum = 0;
  for (const it of items) sum += it.area();
  return sum;
}

function biggest<T extends PartialOrd & Copy>(items: Ref<T[]>): T {
  let best = items[0];
  for (let i = 1; i < items.length; i++) {
    if (items[i] > best) best = items[i];
  }
  return best;
}

function main() {
  report(new Circle(1));
  const shapes: Box<Shape>[] = [new Circle(2), new Square(2)];
  for (const s of shapes) console.log(s.name(), "has area", s.area().toFixed(2));

  const squares = [new Square(1), new Square(3)];
  console.log("total", totalArea(squares));
  const ages: u32[] = [3, 9, 4];
  console.log(biggest(ages), biggest([1.5, 0.5]));
  console.log(new Dog().greet());
}
