import { Cart, type Item } from "./shop/cart.ts";
import { TAX_RATE, withTax as priceWithTax } from "./shop/money.ts";

function main() {
  const cart = new Cart();
  const pen: Item = { name: "pen", price: 2 };
  cart.add(pen);
  cart.add({ name: "book", price: 12.5 });
  console.log(cart.describe());
  console.log(`tax ${TAX_RATE}, 10 costs ${priceWithTax(10).toFixed(2)}`);
}
