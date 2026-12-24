// A generic interface which checks if 2 items are stored inside of container.
// Also retrieves first or last value.
interface Contains<A, B> {
  contains(a: Ref<A>, b: Ref<B>): boolean; // Explicitly requires `A` and `B`.
  first(): i32; // Doesn't explicitly require `A` or `B`.
  last(): i32; // Doesn't explicitly require `A` or `B`.
}

class Container implements Contains<i32, i32> {
  constructor(public a: i32, public b: i32) {}

  // True if the numbers stored are equal.
  contains(number1: Ref<i32>, number2: Ref<i32>): boolean {
    return this.a === number1 && this.b === number2;
  }

  // Grab the first number.
  first(): i32 {
    return this.a;
  }

  // Grab the last number.
  last(): i32 {
    return this.b;
  }
}

// `C` contains `A` and `B`. In light of that, having to express `A` and
// `B` again is a nuisance.
function difference<A, B, C extends Contains<A, B>>(container: Ref<C>): i32 {
  return container.last() - container.first();
}

function main() {
  const number1: i32 = 3;
  const number2: i32 = 10;

  const container = new Container(number1, number2);

  console.log(`Does container contain ${number1} and ${number2}: ${container.contains(number1, number2)}`);
  console.log(`First number: ${container.first()}`);
  console.log(`Last number: ${container.last()}`);

  console.log(`The difference is: ${difference(container)}`);
}
