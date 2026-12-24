function repeat(times: i32, f: (i: i32) => void) {
  for (let i: i32 = 0; i < times; i++) f(i);
}
let total: i32 = 0;
repeat(3, i => { total += i; });
console.log(total);
