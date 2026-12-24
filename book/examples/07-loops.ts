function main() {
  for (let i = 0; i < 3; i++) console.log("i", i);
  for (const n of range(1, 4)) console.log("n", n);
  for (let d = 3; d >= 1; d--) console.log("down", d);

  const marks: i32[] = [4, 7, 10, 13];
  let total: i32 = 0;
  for (const x of marks) {
    if (x === 7) continue;
    if (x > 10) break;
    total += x;
  }
  console.log("total", total);

  let tries: i32 = 0;
  while (tries < 5) tries += 2;
  do { tries -= 1; } while (tries > 3);
  console.log("tries", tries);

  outer: for (let a = 1; a < 4; a++) {
    for (let b = 1; b < 4; b++) {
      if (a * b === 4) { console.log("found", a, b); break outer; }
    }
  }

  for (const ch of "héllo".chars()) {
    if (ch === "l") continue;
    console.log(ch);
  }

  const grid: i32[][] = [[1, 2], [3, 4]];
  grid[1][0] = 9;
  for (const row of grid) console.log(row.reduce((s, v) => s + v, 0));
}
