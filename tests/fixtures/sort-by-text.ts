interface Item { name: string; price: f64 }

function main() {
  const items: Item[] = [{ name: "pen", price: 2 }, { name: "book", price: 12 }, { name: "cup", price: 4 }];
  items.sort((a, b) => a.name.localeCompare(b.name));
  console.log(items.map(i => clone(i.name)));
  items.sort((x, y) => y.name.localeCompare(x.name));
  console.log(items.map(i => clone(i.name)));
  const words: string[] = ["pear", "apple", "fig"];
  words.sort((a, b) => a.localeCompare(b));
  console.log(words);
}
