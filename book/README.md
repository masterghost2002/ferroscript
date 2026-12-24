# The Ferroscript Book

Ferroscript lets you write TypeScript and get a real, compiled Rust program. You write a TypeScript dialect: normal TypeScript plus a few types such as `i32`, `Ref<T>` and `Result<T, E>` that describe Rust ideas. Ferroscript turns it into Rust and builds it with `rustc`. This book is for TypeScript developers who have never written Rust. Each chapter takes one Rust idea, explains it in TypeScript terms, shows the TypeScript you write next to the Rust it becomes, and lists the mistakes you are likely to make, with the exact message you will see.

## Contents

1. [Getting started](01-getting-started.md): install, the `ferro` command, editor setup, how it works
2. [Numbers and text](02-numbers-and-text.md): `i32` and friends, `as`, `string` and `str`
3. [Ownership and borrowing](03-ownership-and-borrowing.md): moving, `Ref<T>`, `Mut<T>`, `clone()`
4. [Structs, classes and traits](04-structs-classes-and-traits.md): interfaces, classes, generics, derives, `@Tuple`, `debug()`
5. [Enums and switch](05-enums-and-switch.md): unions become enums, `switch` becomes `match`
6. [Option and Result](06-option-and-result.md): no `null`, no exceptions, `Try` and `match`
7. [Collections and loops](07-collections-and-loops.md): arrays, `Map`, `Set`, text methods, every kind of loop
8. [Closures, pointers and threads](08-closures-pointers-and-threads.md): `move`, `FnMut`, `Box`, `Rc`, `Arc`, `Mutex`, `spawn`
9. [Escape hatch and limits](09-escape-hatch-and-limits.md): raw Rust, `@Derive`, what isn't supported yet, things to know
10. [Files and modules](10-files-and-modules.md): `export` and `import`, one Rust module per file

## The examples are real

Every full program in this book is in [`examples/`](examples/). Each one builds and runs, and its output is saved next to it in a `.expected.txt` file. The programs that fail on purpose are in [`examples/errors/`](examples/errors/), and the messages quoted in the chapters are exactly what Ferroscript prints for them. The Rust shown in the chapters is copied from `ferro show`, sometimes trimmed to the part that matters.

To try one:

```
cd book/examples
ferro run 05-enums.ts
ferro show 05-enums.ts
```
