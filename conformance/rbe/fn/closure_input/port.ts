// A function which takes a closure as an argument and calls it.
function apply(f: () => void) {
  f();
}

// A function which takes a closure and returns an `i32`.
function applyTo3(f: (n: i32) => i32): i32 {
  return f(3);
}

function main() {
  const greeting = "hello";
  // A non-copy type.
  let farewell = "goodbye";

  // Capture 2 variables: `greeting` by reference and `farewell` by value.
  const diary = () => {
    // `greeting` is by reference.
    console.log(`I said ${greeting}.`);

    // Mutation forces `farewell` to be captured by mutable reference.
    farewell += "!!!";
    console.log(`Then I screamed ${farewell}.`);
    console.log("Now I can sleep. zzzzz");

    // Manually calling drop forces `farewell` to be captured by value.
    drop(farewell);
  };

  // Call the function which applies the closure.
  apply(diary);

  // `double` satisfies `applyTo3`'s signature
  const double = (x: i32) => 2 * x;

  console.log(`3 doubled: ${applyTo3(double)}`);
}
