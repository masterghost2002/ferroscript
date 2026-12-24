// Once TypeScript has proved a value isn't null (a while loop, a ternary, an assignment),
// reading it unwraps the Option: n.unwrap() for small values, food.as_ref().unwrap() for big ones.
interface Food { name: string; calories: i32 }

function countdown(start: Option<i32>): i32 {
  let n: Option<i32> = start;
  let steps: i32 = 0;
  while (n !== null) {
    if (n === 0) {
      n = null;
    } else {
      n = n - 1;
      steps += 1;
    }
  }
  return steps;
}

function describe(food: Option<Food>): string {
  return food === null ? "nothing" : `${food.name} (${food.calories} kcal)`;
}

function plusOne(x: Option<i32>): Option<i32> {
  return x !== null ? x + 1 : null;
}

function main() {
  console.log(countdown(3), countdown(null));
  console.log(describe({ name: "apple", calories: 52 }), describe(null));
  console.log(plusOne(1), plusOne(null));
  let maybe: Option<i32> = null;
  maybe = 5;
  console.log(maybe, maybe + 1);
}
