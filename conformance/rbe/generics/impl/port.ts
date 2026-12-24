class Val {
  constructor(public val: f64) {}

  value(): Ref<f64> {
    return this.val;
  }
}

class GenVal<T> {
  constructor(public genVal: T) {}

  value(): Ref<T> {
    return this.genVal;
  }
}

function main() {
  const x = new Val(3);
  const y = new GenVal<i32>(3);

  console.log(`${x.value()}, ${y.value()}`);
}
