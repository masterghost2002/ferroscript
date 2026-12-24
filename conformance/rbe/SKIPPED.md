# Skipped chapters

Rust by Example commit `dcc14f912bf8790792a2df082eddc82ab2539229`. These chapters are left out of the corpus:

| Chapter | Reason |
|---|---|
| Modules (`mod`) | Uses inline `mod name { ... }` blocks inside one file. Ferroscript makes a module per file (book chapter 10), and has no TypeScript `namespace` for inline ones. |
| Crates (`crates`) | Building and linking library crates needs several compilation units. |
| Cargo (`cargo`) | About the build tool and project layout, not the language; the examples don't run on their own. |
| Attributes (`attribute`) | Compiler attributes (`cfg`, `dead_code`, crate attributes) have no TypeScript counterpart. |
| macro_rules! (`macros`) | Every program defines a macro; TypeScript has no macro definitions. |
| Testing (`testing`) | `#[test]` and doc tests run under `cargo test` and print no program output. |
| Unsafe Operations (`unsafe`) | Raw pointers and inline assembly are out of scope. |
| Compatibility (`compatibility`) | Raw identifiers across editions; every block is marked `ignore`. |
| Meta (`meta`) | About docs and the playground, not the language. |

## Also left out inside covered chapters

- Blocks marked `ignore`, `compile_fail`, `should_panic` or `no_run`, and blocks without `fn main` (RBE uses `ignore` for its deliberate compile-error exercises, so `variable_bindings`, `types/cast`, `primitives/array` and most of `std_misc` have nothing runnable).
- Programs with output that changes between runs or machines: `std/hash` (HashMap order), `std_misc/threads`, `std_misc/threads/testcase_mapreduce`, `std_misc/channels`, `std_misc/arg` (prints the binary path).
- Programs that print nothing (only `assert!`), and programs whose whole point is `std::mem::size_of_val` (`types/literals`, `std/box`).
- Near-duplicates of a picked program (for example the three FizzBuzz loops, `elision` vs `lifetime/fn`, `assoc_items/types` vs `the_problem`).
