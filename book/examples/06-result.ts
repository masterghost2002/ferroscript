type AgeError =
  | { kind: "empty" }
  | { kind: "notNumber"; text: string }
  | { kind: "tooOld"; age: u32 };

function parseAge(text: str): Result<u32, AgeError> {
  if (text.isEmpty()) throw { kind: "empty" };
  const r = parse<u32>(text);
  if (r.isErr()) return Err({ kind: "notNumber", text });
  const age = r.unwrap();
  if (age > 150) return Err({ kind: "tooOld", age });
  return Ok(age);
}

function nextYear(text: str): Result<u32, AgeError> {
  const age = Try(parseAge(text));
  return Ok(age + 1);
}

function explain(e: Ref<AgeError>): string {
  switch (e.kind) {
    case "empty": return "nothing was typed";
    case "notNumber": return `"${e.text}" is not a number`;
    case "tooOld": return `${e.age} is too old`;
  }
}

function divide(a: i32, b: i32): Result<i32, string> {
  if (b === 0) throw new Error("can't divide by zero");
  return Ok(a / b);
}

function main() {
  for (const t of ["41", "", "abc", "200"]) {
    const r = nextYear(t);
    console.log(match(r, { Ok: v => `next year you are ${v}`, Err: e => explain(e) }));
  }

  console.log(divide(10, 2), divide(1, 0));
  console.log(divide(9, 3).unwrap(), divide(1, 0).unwrapOr(-1), divide(1, 0).isErr());
  console.log(parse<f64>("2.5").unwrapOr(0) * 2);
}
