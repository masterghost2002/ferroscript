interface Highlight {
  text: str;
  score: Ref<i32>;
}

function best(a: Ref<Highlight>, b: Ref<Highlight>): Ref<Highlight> {
  return a.score >= b.score ? a : b;
}

function main() {
  const title = "Rust for TypeScript developers";
  const votes: i32 = 42;
  const fewer: i32 = 7;
  const first: Highlight = { text: title, score: votes };
  const second: Highlight = { text: "Ferroscript", score: fewer };
  const top = best(first, second);
  console.log(top.text, top.score, first);
}
