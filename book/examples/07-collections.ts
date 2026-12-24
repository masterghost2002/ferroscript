interface Item { name: string; price: f64 }

function main() {
  const nums: i32[] = [5, 3, 8, 1];
  nums.push(4);
  nums.sort();
  console.log(nums, nums.length, nums[0], nums.includes(8), nums.indexOf(8));

  const doubled = nums.map(n => n * 2);
  const big = nums.filter(n => n > 3);
  const total = nums.reduce((sum, n) => sum + n, 0);
  console.log(doubled, big, total, nums.some(n => n > 7), nums.every(n => n > 0));
  console.log(nums.slice(1, 3), [...nums, 9], nums.join("-"), nums.find(n => n > 4));

  const items: Item[] = [{ name: "pen", price: 2 }, { name: "book", price: 12.5 }, { name: "cup", price: 4 }];
  items.sort((a, b) => a.price - b.price);
  const names = items.map(i => clone(i.name));
  const cheap = items.filter(i => i.price < 5);
  console.log(names, cheap.length, items.reduce((s, i) => s + i.price, 0));
  items.sort((a, b) => a.name.localeCompare(b.name));
  console.log(items.map(i => clone(i.name)));

  const stock = new Map<string, i32>();
  stock.set("apple", 3);
  stock.set("pear", 0);
  stock.set("apple", (stock.get("apple") ?? 0) + 2);
  stock.delete("pear");
  console.log(stock.get("apple"), stock.get("kiwi"), stock.has("pear"), stock.size);

  const words = new Map<string, i32>();
  for (const w of "the cat saw the dog".split(" ")) words.set(clone(w), (words.get(w) ?? 0) + 1);
  const keys = words.keys();
  keys.sort();
  for (const k of keys) console.log(k, words.get(k) ?? 0);

  const seen = new Set<string>();
  seen.add("a");
  seen.add("b");
  seen.add("a");
  console.log(seen.size, seen.has("a"), seen.has("z"));
}
