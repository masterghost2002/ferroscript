function main() {
  const rcExamples = "Rc examples";
  {
    console.log("--- rc_a is created ---");

    const rcA: Rc<string> = Rc.new(rcExamples);
    console.log(`Reference Count of rc_a: ${Rc.strongCount(rcA)}`);

    {
      console.log("--- rc_a is cloned to rc_b ---");

      const rcB: Rc<string> = Rc.clone(rcA);
      console.log(`Reference Count of rc_b: ${Rc.strongCount(rcB)}`);
      console.log(`Reference Count of rc_a: ${Rc.strongCount(rcA)}`);

      // Two `Rc`s are equal if their inner values are equal
      console.log(`rc_a and rc_b are equal: ${rcA === rcB}`);

      // We can use methods of a value directly
      console.log(`Length of the value inside rc_a: ${rcA.length}`);
      console.log(`Value of rc_b: ${rcB}`);

      console.log("--- rc_b is dropped out of scope ---");
    }

    console.log(`Reference Count of rc_a: ${Rc.strongCount(rcA)}`);

    console.log("--- rc_a is dropped out of scope ---");
  }
}
