# 10. Files and modules

A program can be split across files with `export` and `import`, as in TypeScript. You run the main file, and Ferroscript follows its imports. Each imported file becomes a Rust **module**, and the folders stay as they are, so the Rust project has the same shape as yours.

## What becomes what

| You write | Rust gets |
|---|---|
| a file `shop/money.ts` | the module file `shop/money.rs`, known as `crate::shop::money` |
| a folder `shop/` | `shop.rs`, which lists the files inside: `pub mod money;` |
| `export function`, `export class`, `export const` ... | `pub fn`, `pub struct`, `pub const` (every item is `pub` already) |
| `import { withTax, Item } from "./shop/money"` | `use crate::shop::money::{with_tax, Item};` |
| `import { withTax as price } from ...` | `use crate::shop::money::with_tax as price;` |

The `.ts` at the end of an import is optional: `"./shop/money"` and `"./shop/money.ts"` both work.

## What you write, what Rust gets

[`examples/shop/money.ts`](examples/shop/money.ts):

```ts
export const TAX_RATE = 0.18;

export function withTax(price: f64): f64 {
  return price * (1 + TAX_RATE);
}
```

[`examples/shop/cart.ts`](examples/shop/cart.ts):

```ts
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
```

[`examples/10-modules.ts`](examples/10-modules.ts), the file you run:

```ts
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
```

`ferro show 10-modules.ts` prints every Rust file (trimmed here):

```rust
// ---- main.rs ----
mod shop;
use crate::shop::cart::{Cart, Item, Summary};
use crate::shop::money::{TAX_RATE, with_tax as price_with_tax};

pub fn main() {
    let mut cart = Cart::new();
    let pen: Item = Item { name: "pen".to_string(), price: 2.0 };
    cart.add(pen);
    cart.add(Item { name: "book".to_string(), price: 12.5 });
    println!("{}", cart.describe());
    println!("tax {}, 10 costs {:.2}", TAX_RATE, price_with_tax(10.0));
}

// ---- shop/money.rs ----
pub const TAX_RATE: f64 = 0.18;

pub fn with_tax(price: f64) -> f64 {
    price * (1.0 + TAX_RATE)
}

// ---- shop.rs ----
pub mod money;
pub mod cart;

// ---- shop/cart.rs ----
use crate::shop::money::with_tax;

pub trait Summary {
    fn describe(&self) -> String;
}

impl Summary for Cart {
    fn describe(&self) -> String {
        format!("{} items, {:.2} with tax", self.items.len(), self.total())
    }
}
```

Output:

```
2 items, 17.11 with tax
tax 0.18, 10 costs 11.80
```

What to notice:

- `withTax as priceWithTax` became `with_tax as price_with_tax`. Names follow Rust style in `use` lines too, and the constant keeps its `TAX_RATE` name.
- `main.rs` imports `Summary`, although `10-modules.ts` never mentions it. In Rust, a trait's methods can only be called where the trait is imported, and `describe` is a `Summary` method. Ferroscript adds the import for you.
- `cart` became `let mut cart`, because `add` changes the cart. Ferroscript sees that even though `Cart` lives in another file.
- `shop.rs` exists only to list the files in the `shop/` folder. If you write a `shop.ts`, its code goes there too.
- `ferro build` writes the Rust files to `out/10-modules/src/`, laid out like a Cargo project. The program is `out/10-modules/10-modules`.

## Why Rust needs this

Every Rust item has a full path from the top of the program, the *crate*: `crate::shop::money::with_tax`. `use` gives a path a short name, like `import` does. A module is a box of items, and its file is just where the box is written down. That's why a folder needs `shop.rs`: it is the `shop` box, and it says which boxes are inside.

Rust also decides who can see an item with `pub`. TypeScript already checks `export`, so Ferroscript makes every item `pub` and leaves that check to TypeScript.

## Common mistakes

**Importing a whole file** ([`errors/10-namespace-import.ts`](examples/errors/10-namespace-import.ts)):

```ts
import * as money from "../shop/money.ts";
```

```
error: Import the names you use: import { a, b } from "../shop/money.ts".
  errors/10-namespace-import.ts:1:8
    1 | import * as money from "../shop/money.ts";
```

Write `import { withTax } from ...` and call `withTax(10)`.

**Code that runs when a file is imported** ([`errors/10-code-in-module.ts`](examples/errors/10-code-in-module.ts) imports [`errors/lib/settings.ts`](examples/errors/lib/settings.ts)):

```ts
export const greeting = "hello";
console.log("loading settings");
```

```
error: An imported file can only declare things: functions, types and constants. Move this into a function.
  errors/lib/settings.ts:2:1
    2 | console.log("loading settings");
```

A Rust module has no code that runs on its own. Only the main file starts the program. Put the setup in an `export function setup()` and call it from `main`.

A few more rules, each with a message that says what to write:

- There are no default exports. Write `export function name` and `import { name }`.
- Import a type under its own name. `import { Item as Product }` is refused, because the Rust code uses a type's own name in places TypeScript doesn't show. Functions can be renamed.
- Imported files must be in the main file's folder or below it. The main file is the top of the module tree.
- A file can share functions, types, and constants with a fixed value (`export const LIMIT = 10`). It can't share a `const` that's computed when the program runs, like `const xs = [1, 2]`.
- Packages from npm or crates.io can't be imported yet (chapter 9).

## Try it

1. Add `export function discount(price: f64, percent: f64): f64` to `shop/money.ts` and print `discount(50, 10)` from `main`.
2. Move `Item` into its own file, `shop/item.ts`, and import it in `cart.ts` and `10-modules.ts`. What changes in `shop.rs`?
3. Rename `Item` in an import with `as`. Read the message, then rename `withTax` instead.
