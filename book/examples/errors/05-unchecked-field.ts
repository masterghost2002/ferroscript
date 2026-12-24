type Shape = { kind: "circle"; radius: f64 } | { kind: "rect"; width: f64; height: f64 };
function radius(s: Ref<Shape>): f64 {
  return s.radius;
}
