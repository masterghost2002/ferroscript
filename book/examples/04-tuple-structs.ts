@Tuple
@Derive(Copy, PartialOrd)
class Meters {
  constructor(public value: f64) {}

  plus(other: Meters): Meters {
    return new Meters(this.value + other.value);
  }
}

@Tuple
class Rgb {
  constructor(public red: u8, public green: u8, public blue: u8) {}
}

interface Person { name: string; age: u8 }

function main() {
  const run = new Meters(5.5);
  const total = run.plus(run);
  console.log(run, total.value);

  const sky = new Rgb(135, 206, 235);
  console.log(sky, sky.blue);

  const peter: Person = { name: "Peter", age: 27 };
  console.log(`one line: ${debug(peter)}`);
  console.log(debug(peter, true));
}
