/** @derive Copy */
interface Point { x: i32; y: i32 }

interface Item { name: string; price: f64 }

rust`
fn first_word(text: &str) -> &str {
    text.split(' ').next().unwrap_or("")
}

fn keep_cheap(items: &mut Vec<Item>) {
    items.retain(|i| i.price < 5.0);
}
`;

function main() {
  const word = rust<string>`first_word("hello world").to_string()`;
  const n: i32 = 7;
  const cube = rust<i32>`${n}.pow(3)`;
  console.log(word, cube);
  rust`println!("Rust can print too: {:>5}|", ${n})`;

  const p: Point = { x: 1, y: 2 };
  const q = p;
  console.log(p, q);

  const items: Item[] = [{ name: "pen", price: 2 }, { name: "book", price: 12 }, { name: "cup", price: 4 }];
  rust`keep_cheap(${mut(items)})`;
  console.log(items.map(i => clone(i.name)));
}
