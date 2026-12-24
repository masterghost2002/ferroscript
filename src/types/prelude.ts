/**
 * Names from the prelude (prelude/rust.d.ts) and what they mean in Rust.
 *
 * The prelude describes Rust to TypeScript. These tables are the other half of that contract:
 * when the compiler meets one of these names, this is the Rust it writes.
 */

/** Rust's number types. In the prelude each one is `number` plus a hidden `__rs` mark. */
export const NUMBER_TYPES = new Set("i8 u8 i16 u16 i32 u32 i64 u64 i128 u128 isize usize f32 f64".split(" "));

/** The number types with a fractional part. Plain TS `number` is `f64`. */
export const FLOAT_TYPES = new Set(["f32", "f64"]);

/** Traits usable as generic bounds (`T extends Display`) → their full Rust path. */
export const TRAIT_PATHS: Readonly<Record<string, string>> = {
  Clone: "Clone",
  Copy: "Copy",
  Debug: "std::fmt::Debug",
  Display: "std::fmt::Display",
  Default: "Default",
  PartialEq: "PartialEq",
  Eq: "Eq",
  PartialOrd: "PartialOrd",
  Ord: "Ord",
  Hash: "std::hash::Hash",
  Send: "Send",
  Sync: "Sync",
};

/** Generic wrapper types → their Rust path. `Map<K, V>` is a `HashMap`, `Set<T>` a `HashSet`. */
export const WRAPPER_PATHS: Readonly<Record<string, string>> = {
  Box: "Box",
  Rc: "std::rc::Rc",
  Arc: "std::sync::Arc",
  RefCell: "std::cell::RefCell",
  Mutex: "std::sync::Mutex",
  JoinHandle: "std::thread::JoinHandle",
  Map: "std::collections::HashMap",
  Set: "std::collections::HashSet",
};

/** Built-in methods that change the object they're called on, so that object needs `mut`. */
export const MUTATING_METHODS = new Set("push pop shift unshift insert remove clear reverse sort set delete add".split(" "));

/** The Rust path of a wrapper, or undefined when `name` isn't one. */
export function wrapperPath(name: string): string | undefined {
  return Object.hasOwn(WRAPPER_PATHS, name) ? WRAPPER_PATHS[name] : undefined;
}
