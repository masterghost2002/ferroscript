interface Point { x: i32; y: i32 }
const p: Point = { x: 1, y: 2 };
const q = p;
console.log(p, q);
