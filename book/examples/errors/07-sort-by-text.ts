interface Item { name: string; price: f64 }
const items: Item[] = [{ name: "pen", price: 2 }, { name: "cup", price: 1 }];
items.sort((a, b) => a.name < b.name ? -1 : 1);
