function main() {
  const n: i32 = 5;

  if (n < 0) {
    process.stdout.write(`${n} is negative`);
  } else if (n > 0) {
    process.stdout.write(`${n} is positive`);
  } else {
    process.stdout.write(`${n} is zero`);
  }

  let bigN: i32;
  if (n < 10 && n > -10) {
    console.log(", and is a small number, increase ten-fold");
    bigN = 10 * n;
  } else {
    console.log(", and is a big number, halve the number");
    bigN = n / 2;
  }

  console.log(`${n} -> ${bigN}`);
}
