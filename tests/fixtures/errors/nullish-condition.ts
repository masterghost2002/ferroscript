// `x ?? null` is not a null check, so it must not become `let Some(x) = x else ...`.
function pick(x: Option<boolean>): string {
  if (x ?? null) { return "yes"; }
  return "no";
}

console.log(pick(true));
