import { withTax } from "./money.ts";

export interface Item {
  name: string;
  price: f64;
}

export interface Summary {
  describe(): string;
}

export class Cart implements Summary {
  items: Item[] = [];

  add(item: Item) {
    this.items.push(item);
  }

  total(): f64 {
    return withTax(this.items.reduce((sum, i) => sum + i.price, 0));
  }

  describe(): string {
    return `${this.items.length} items, ${this.total().toFixed(2)} with tax`;
  }
}
