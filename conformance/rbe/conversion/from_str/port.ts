class Circle {
  constructor(public radius: i32) {}

  static fromStr(s: str): Result<Circle, string> {
    return match(parse<i32>(s.trim()), {
      Ok: num => Ok(new Circle(num)),
      Err: e => Err(e),
    });
  }
}

function main() {
  const radius = "    3 ";
  const circle = Circle.fromStr(radius).unwrap();
  console.log(circle);
}
