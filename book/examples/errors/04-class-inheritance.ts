class Animal {
  constructor(public name: string) {}
}
class Dog extends Animal {
  bark(): string { return "woof"; }
}
