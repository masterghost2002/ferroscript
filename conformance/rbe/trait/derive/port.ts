// `Centimeters`, a wrapper that can be compared
/** @derive PartialOrd */
class Centimeters {
  constructor(public value: f64) {}
}

// `Inches`, a wrapper that can be printed
class Inches {
  constructor(public value: i32) {}

  toCentimeters(): Centimeters {
    return new Centimeters((this.value as f64) * 2.54);
  }
}

// `Seconds`, a wrapper with no additional behavior
class Seconds {
  constructor(public value: i32) {}
}

function main() {
  const _oneSecond = new Seconds(1);

  const foot = new Inches(12);

  console.log("One foot equals", foot);

  const meter = new Centimeters(100);

  const cmp = foot.toCentimeters() < meter ? "smaller" : "bigger";

  console.log(`One foot is ${cmp} than one meter.`);
}
