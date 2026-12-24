// This one is wrong on purpose. The message points at this file, not at the Rust code.
function printAll(names: string[]) {
  for (const n of names) console.log(n);
}

const names = ["Asha", "Ravi"];
printAll(names);
printAll(names);
