function firstBig(xs: Ref<i32[]>): Option<i32> {
  for (const x of xs) if (x > 10) return x;
  return null;
}

function describe(n: Option<i32>): string {
  return n === null ? "none" : `got ${n}`;
}

function main() {
  const big = firstBig([3, 12, 40]);
  if (big !== null && big > 11) console.log("big one:", big);
  console.log(describe(big), describe(null));

  let countdown: Option<i32> = 3;
  while (countdown !== null) {
    console.log("tick", countdown);
    countdown = countdown > 1 ? countdown - 1 : null;
  }
}
