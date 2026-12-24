interface Shape { area(): f64 }
class Square implements Shape {
  constructor(public side: f64) {}
  area(): f64 { return this.side * this.side; }
}
const s: Shape = new Square(2);
console.log(s.area());
