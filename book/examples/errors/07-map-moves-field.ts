interface Item { name: string; price: f64 }
const items: Item[] = [{ name: "pen", price: 2 }];
const names = items.map(i => i.name);
console.log(names);
