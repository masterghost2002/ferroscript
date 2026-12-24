/**
 * Files become Rust modules.
 *
 * The main file is the crate root. Every file it imports, directly or not, becomes a module
 * named after its path from the main file's folder:
 *
 *   main.ts            → main.rs         the crate root, with `mod shop;`
 *   shop/money.ts      → shop/money.rs   the module `crate::shop::money`
 *   (the folder shop/) → shop.rs         `pub mod money;`, plus shop.ts's own code if there is one
 *
 * That is also how rustc finds the files: `mod shop;` in main.rs means shop.rs next to it, and
 * `pub mod money;` in shop.rs means shop/money.rs. So the Rust project has the same shape as the
 * TypeScript one. File names follow Rust style: `order-items.ts` is the module `order_items`.
 */
import path from "node:path";
import type ts from "typescript";
import { snake } from "../util/names.ts";

/** One Rust file of the program. */
export interface ModuleFile {
  /** `["shop", "money"]`. Empty for the crate root. */
  path: string[];
  /** The TypeScript file it's printed from. Missing for a folder without a .ts file of its own. */
  source?: ts.SourceFile;
  /** The modules inside it, each declared with `mod name;`. */
  children: string[];
}

/**
 * Where `file` sits in the module tree: `shop/money.ts` → `["shop", "money"]`, the main file → `[]`.
 * Null for a file outside the main file's folder, which has no place in the tree.
 */
export function modulePath(main: ts.SourceFile, file: ts.SourceFile): string[] | null {
  if (file === main) return [];
  const parts = path.relative(path.dirname(main.fileName), file.fileName).replace(/\.ts$/, "").split(path.sep);
  return parts[0] === ".." ? null : parts.map((part) => snake(part.replace(/\W+/g, "_")));
}

/** Every Rust file of the program: the crate root first, then the modules and folders. */
export function moduleFiles(files: readonly ts.SourceFile[]): ModuleFile[] {
  const [main, ...imported] = files;
  const byPath = new Map<string, ModuleFile>();
  const moduleAt = (p: string[]): ModuleFile => {
    const key = p.join("/");
    if (!byPath.has(key)) byPath.set(key, { path: p, children: [] });
    return byPath.get(key)!;
  };
  moduleAt([]).source = main;
  for (const file of imported) {
    const p = modulePath(main, file);
    if (!p) continue; // the import that reaches it reports the problem
    moduleAt(p).source = file;
    // Each folder on the way declares the next part: main.rs `mod shop;`, shop.rs `pub mod money;`.
    p.forEach((name, i) => {
      const parent = moduleAt(p.slice(0, i));
      if (!parent.children.includes(name)) parent.children.push(name);
    });
  }
  return [...byPath.values()];
}
