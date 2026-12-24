// a ?? b where b can be empty too keeps the first value that's there: a.or(b), still an Option.
function find(name: str): Option<i32> {
  return name === "ten" ? 10 : null;
}

function main() {
  const none = find("x");
  const ten = find("ten");
  console.log(none ?? ten, none ?? find("y"), (none ?? ten) ?? 0);
}
