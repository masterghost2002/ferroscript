class Droppable {
  constructor(public name: string) {}

  // This trivial `dispose` adds a print to console.
  [Symbol.dispose]() {
    console.log(`> Dropping ${this.name}`);
  }
}

function main() {
  using _a = new Droppable("a");

  // block A
  {
    using _b = new Droppable("b");

    // block B
    {
      using _c = new Droppable("c");
      using _d = new Droppable("d");

      console.log("Exiting block B");
    }
    console.log("Just exited block B");

    console.log("Exiting block A");
  }
  console.log("Just exited block A");

  // Variable can be manually dropped using the `drop` function
  drop(_a);

  console.log("end of the main function");
}
