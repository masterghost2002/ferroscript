const scores: i32[] = [1, 2, 3];
for (const s of scores) {
  if (s === 2) scores.push(4);
}
console.log(scores);
