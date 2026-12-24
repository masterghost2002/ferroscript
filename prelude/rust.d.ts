// The Rust concepts, described to TypeScript. Your editor reads this file for autocomplete.
// It replaces the normal JS library, so anything Rust can't do shows up as a red line.

// ---------- numbers and text ----------
type i8 = number & { __rs?: "i8" };   type u8 = number & { __rs?: "u8" };
type i16 = number & { __rs?: "i16" }; type u16 = number & { __rs?: "u16" };
type i32 = number & { __rs?: "i32" }; type u32 = number & { __rs?: "u32" };
type i64 = number & { __rs?: "i64" }; type u64 = number & { __rs?: "u64" };
type i128 = number & { __rs?: "i128" }; type u128 = number & { __rs?: "u128" };
type isize = number & { __rs?: "isize" }; type usize = number & { __rs?: "usize" };
type f32 = number & { __rs?: "f32" }; type f64 = number & { __rs?: "f64" };
/** Borrowed text: &str */
type str = string & { __rs?: "str" };
type char = string & { __rs?: "char" };

// ---------- ownership ----------
/** Borrow to read: &T */
type Ref<T> = T & { __ref?: true };
/** Borrow to change: &mut T */
type Mut<T> = T & { __mut?: true };
/** `this: Own<Self>` makes a method consume the object */
type Own<T> = T & { __own?: true };
declare function ref<T>(x: T): Ref<T>;
declare function mut<T>(x: T): Mut<T>;
declare function clone<T>(x: Ref<T>): T;
/** Closure that takes ownership of what it uses */
declare function move<F>(f: F): F;
declare function drop<T>(x: T): void;
/** `[Symbol.dispose]() { ... }` in a class → `impl Drop`: Rust runs it when the value goes away. */
interface SymbolConstructor { readonly dispose: unique symbol }
declare const Symbol: SymbolConstructor;
/** What `using x = ...` needs. Every value is cleaned up at the end of its block, `using` or not. */
interface Disposable { [Symbol.dispose](): void }
type FnMut<F> = F;

// ---------- Option / Result ----------
type Option<T> = T | null;
interface Result<T, E> {
  isOk(): boolean; isErr(): boolean; unwrap(): T; unwrapOr(d: T): T; expect(msg: str): T; ok(): T | null;
}
declare function Ok<T, E>(v: T): Result<T, E>;
declare function Ok<E>(): Result<void, E>;
declare function Err<T, E>(e: E): Result<T, E>;
/** Rust's `?`: get the value, or return the error from this function */
declare function Try<T, E>(r: Result<T, E>): T;
declare function match<T, E, R>(r: Result<T, E>, arms: { Ok: (v: T) => R; Err: (e: E) => R }): R;
declare function parse<T>(s: str): Result<T, string>;

// ---------- smart pointers and threads ----------
type Box<T> = T & { __box?: true };
type Rc<T> = T & { __rc?: true };
type Arc<T> = T & { __arc?: true };
declare const Box: { "new"<T>(x: T): Box<T> };
declare const Rc: { "new"<T>(x: T): Rc<T>; clone<T>(x: Rc<T>): Rc<T>; strongCount<T>(x: Rc<T>): usize };
declare const Arc: { "new"<T>(x: T): Arc<T>; clone<T>(x: Arc<T>): Arc<T>; strongCount<T>(x: Arc<T>): usize };
interface RefCell<T> { borrow(): Ref<T>; borrowMut(): Mut<T>; replace(v: T): T }
declare const RefCell: { "new"<T>(x: T): RefCell<T> };
interface Mutex<T> { lock(): Mut<T> }
declare const Mutex: { "new"<T>(x: T): Mutex<T> };
interface JoinHandle<T> { join(): T }
declare function spawn<T>(f: () => T): JoinHandle<T>;

/** Raw Rust. Works as a value, as a statement, or at the top of a file. */
declare function rust<T = any>(code: TemplateStringsArray, ...parts: any[]): T;

// ---------- built-in traits, for `T extends Display` ----------
interface Clone {} interface Copy {} interface Debug {} interface Display {} interface Default {}
interface PartialEq {} interface Eq {} interface PartialOrd {} interface Ord {} interface Hash {}
interface Send {} interface Sync {}

// ---------- decorators: Rust attributes on classes (needs "experimentalDecorators") ----------
/** A trait Rust can write for you, for `@Derive(...)`. */
interface DerivableTrait { readonly __derive?: true }
declare const Clone: DerivableTrait; declare const Copy: DerivableTrait; declare const Debug: DerivableTrait;
declare const Default: DerivableTrait; declare const PartialEq: DerivableTrait; declare const Eq: DerivableTrait;
declare const PartialOrd: DerivableTrait; declare const Ord: DerivableTrait; declare const Hash: DerivableTrait;
/** `@Derive(Copy, PartialOrd)` → `#[derive(..., Copy, PartialOrd)]`. Interfaces use `/** @derive Copy *\/` instead. */
declare function Derive(...traits: DerivableTrait[]): (target: Function) => void;
/** `@Tuple class Inches { constructor(public value: i32) {} }` → `struct Inches(pub i32)`. Fields become `.0`, `.1`... */
declare function Tuple(target: Function): void;
declare function Tuple(): (target: Function) => void;

// ---------- Debug text ----------
/** Rust's Debug text of a value: `{:?}`, or the pretty multi-line `{:#?}` when `pretty` is true. */
declare function debug(value: any, pretty?: boolean): string;
/** Same as debug(): Rust's Debug text (not JSON). Any indent gives the pretty form. */
declare const JSON: { stringify(value: any, replacer?: null, indent?: number): string };

// ---------- standard library ----------
interface Array<T> {
  readonly length: usize; [n: number]: T;
  push(x: T): void; pop(): T | null; shift(): T | null; unshift(x: T): void;
  insert(i: usize, x: T): void; remove(i: usize): T; clear(): void; isEmpty(): boolean;
  get(i: usize): T | null; first(): T | null; last(): T | null;
  includes(x: Ref<T>): boolean; indexOf(x: Ref<T>): usize | null; join(sep: str): string;
  slice(from: usize, to?: usize): T[]; concat(o: Ref<T[]>): T[]; reverse(): void;
  sort(cmp?: (a: T, b: T) => number): void;
  map<U>(f: (x: T, i: usize) => U): U[]; filter(f: (x: T) => boolean): T[]; forEach(f: (x: T) => void): void;
  reduce<A>(f: (acc: A, x: T) => A, start: A): A;
  some(f: (x: T) => boolean): boolean; every(f: (x: T) => boolean): boolean;
  find(f: (x: T) => boolean): T | null; findIndex(f: (x: T) => boolean): usize | null;
}
interface ReadonlyArray<T> { readonly length: usize; readonly [n: number]: T }
type Vec<T> = T[];
declare function range(from: usize, to: usize): usize[];
declare function range<T extends number>(from: T, to: T): T[];
interface Map<K, V> {
  readonly size: usize; get(k: Ref<K>): V | null; set(k: K, v: V): void; has(k: Ref<K>): boolean;
  delete(k: Ref<K>): void; clear(): void; keys(): K[]; values(): V[]; entries(): [K, V][];
}
declare const Map: { new <K, V>(): Map<K, V> };
interface Set<T> { readonly size: usize; add(x: T): void; has(x: Ref<T>): boolean; delete(x: Ref<T>): void; clear(): void; values(): T[] }
declare const Set: { new <T>(): Set<T> };
interface String {
  readonly length: usize; toUpperCase(): string; toLowerCase(): string; trim(): string; repeat(n: usize): string;
  split(sep: str): string[]; includes(s: str): boolean; startsWith(s: str): boolean; endsWith(s: str): boolean;
  replaceAll(a: str, b: str): string; chars(): char[]; isEmpty(): boolean; toString(): string;
  /** `s.padStart(4, "0")` → `format!("{:0>4}", s)`. The width must be a number literal. */
  padStart(width: usize, fill?: char): string; padEnd(width: usize, fill?: char): string;
  /** For sort comparators: `(a, b) => a.name.localeCompare(b.name)` → `sort_by(|a, b| a.name.cmp(&b.name))`. */
  localeCompare(other: str): i32;
}
/** `n.toString(16)` → `format!("{:x}", n)` (2 → `{:b}`, 8 → `{:o}`). `n.toFixed(2)` → `format!("{:.2}", n)`. */
interface Number { toString(radix?: 2 | 8 | 10 | 16): string; toFixed(n: usize): string }
interface Boolean { toString(): string }
declare const Math: {
  readonly PI: f64; readonly E: f64; floor(x: number): number; ceil(x: number): number; round(x: number): number;
  sqrt(x: number): number; sin(x: number): number; cos(x: number): number; abs(x: number): number;
  pow(x: number, y: number): number; min(a: number, b: number): number; max(a: number, b: number): number;
};
declare const console: { log(...a: any[]): void; error(...a: any[]): void };
interface Error { message: string }
declare const Error: { new (m: string): Error };
interface Object {} interface Function {} interface CallableFunction extends Function {} interface NewableFunction extends Function {}
interface IArguments {} interface RegExp {} interface TemplateStringsArray extends ReadonlyArray<string> {}
