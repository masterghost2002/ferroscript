function apply(f: (n: i32) => i32, n: i32): i32 {
  return f(n);
}

function repeat(times: i32, f: FnMut<(i: i32) => void>) {
  for (let i: i32 = 0; i < times; i++) f(i);
}

function makeAdder(n: i32): Box<(x: i32) => i32> {
  return move((x: i32) => x + n);
}

function main() {
  const double = (n: i32): i32 => n * 2;
  const bonus: i32 = 10;
  console.log(apply(double, 4), apply(n => n + bonus, 1));

  let total: i32 = 0;
  repeat(4, i => { total += i; });
  console.log("total", total);

  const add5 = makeAdder(5);
  console.log(add5(1), makeAdder(100)(1));
}
