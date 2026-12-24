const TAX_RATE = 0.18;

function total(price: f64, qty: u32): f64 {
  return price * (qty as f64) * (1 + TAX_RATE);
}

function main() {
  const apples: i32 = 7;
  const people: i32 = 2;
  console.log("each gets", apples / people, "left over", apples % people);
  console.log("exact share", (apples as f64) / (people as f64));

  const price = 2.5; // plain number, so f64
  console.log("total", total(price, 4).toFixed(2));

  const big: u64 = 2 ** 40;
  console.log("big", big, "root", Math.sqrt(16), "max", Math.max(apples, 10));

  let score: u8 = 250;
  score += 5;
  console.log("score", score);
  console.log(`hex ${score.toString(16)}, bits ${(5 as u8).toString(2).padStart(8, "0")}`);
}
