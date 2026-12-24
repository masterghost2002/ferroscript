function main() {
  interface Person {
    name: string;
    age: Box<u8>;
  }

  const person: Person = {
    name: "Alice",
    age: Box.new<u8>(20),
  };

  // `name` is moved out of person, but `age` is only read
  const { name, age } = person;

  console.log(`The person's age is ${age}`);

  console.log(`The person's name is ${name}`);

  // Error! borrow of partially moved value: `person` partial move occurred
  //console.log("The person struct is", person);

  // `person` cannot be used but `person.age` can be used as it is not moved
  console.log(`The person's age from person struct is ${person.age}`);
}
