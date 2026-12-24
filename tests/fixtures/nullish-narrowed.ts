// `x ?? fallback` uses x's declared type, even where TypeScript narrowed x to null.
function main() {
  let first: Option<i32> = null;
  console.log(first ?? 5);
  let name: Option<string> = null;
  console.log(name ?? "anonymous");
}
