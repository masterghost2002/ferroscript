type Shape = { kind: "circle"; radius: f64 } | { kind: "rect"; width: f64; height: f64 };
function radius(s: Ref<Shape>): f64 {
  if (s.kind !== "circle") return 0;
  return s.radius;
}
console.log(radius({ kind: "circle", radius: 2 }));
