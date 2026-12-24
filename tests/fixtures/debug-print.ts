// debug(x) is Rust's Debug text ({:?}), debug(x, true) the pretty form ({:#?}).
// JSON.stringify(x) means the same (with an indent: pretty). It prints Rust's format, not JSON.
interface Person { name: string; age: u8 }

function main() {
  const peter: Person = { name: "Peter", age: 27 };
  const ages: i32[] = [1, 2];
  console.log(`person: ${debug(peter)}`);
  console.log(debug(peter, true));
  const text = JSON.stringify(ages);
  console.log(text, text.length);
  console.log(JSON.stringify(peter, null, 4));
}
