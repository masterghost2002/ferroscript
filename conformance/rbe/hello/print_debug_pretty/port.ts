interface Person {
  name: string;
  age: u8;
}

function main() {
  const name = "Peter";
  const age: u8 = 27;
  const peter: Person = { name, age };

  // Pretty print
  console.log(JSON.stringify(peter, null, 4));
}
