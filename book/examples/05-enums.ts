type Direction = "north" | "east" | "south" | "west";

enum Level { Low, Mid = 5, High }

type Shape =
  | { kind: "circle"; radius: f64 }
  | { kind: "rect"; width: f64; height: f64 }
  | { kind: "empty" };

type Expr =
  | { kind: "num"; value: i64 }
  | { kind: "add"; left: Box<Expr>; right: Box<Expr> };

function turnRight(d: Direction): Direction {
  switch (d) {
    case "north": return "east";
    case "east": return "south";
    case "south": return "west";
    case "west": return "north";
  }
}

function area(s: Ref<Shape>): f64 {
  switch (s.kind) {
    case "circle": return Math.PI * s.radius ** 2;
    case "rect": return s.width * s.height;
    case "empty": return 0;
  }
}

function describe(s: Ref<Shape>): string {
  if (s.kind === "circle") return `a circle of radius ${s.radius}`;
  return "not a circle";
}

function evaluate(e: Ref<Expr>): i64 {
  switch (e.kind) {
    case "num": return e.value;
    case "add": return evaluate(e.left) + evaluate(e.right);
  }
}

function dayType(day: i32): string {
  switch (day) {
    case 0:
    case 6:
      return "weekend";
    default:
      return "weekday";
  }
}

function main() {
  const d: Direction = "north";
  console.log(turnRight(d), turnRight(d) === "east");
  console.log(Level.High as i32, Level.Low === Level.Low);

  const shapes: Shape[] = [{ kind: "circle", radius: 1 }, { kind: "rect", width: 2, height: 3 }, { kind: "empty" }];
  for (const s of shapes) console.log(area(s).toFixed(2), describe(s));

  const sum: Expr = { kind: "add", left: { kind: "num", value: 2 }, right: { kind: "num", value: 40 } };
  console.log(evaluate(sum), dayType(6), dayType(2));
  console.log(shapes[1]);
}
