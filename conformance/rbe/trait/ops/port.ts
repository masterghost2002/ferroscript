class Foo {
  // `add` defines what `Foo + Bar` does.
  add(_rhs: Bar): FooBar {
    console.log("> Foo.add(Bar) was called");
    return new FooBar();
  }
}

class Bar {
  // `add` defines what `Bar + Foo` does.
  add(_rhs: Foo): BarFoo {
    console.log("> Bar.add(Foo) was called");
    return new BarFoo();
  }
}

class FooBar {}

class BarFoo {}

function main() {
  console.log("Foo + Bar =", new Foo() + new Bar());
  console.log("Bar + Foo =", new Bar() + new Foo());
}
