---
name: add-language-feature
description: Add or fix support for a TypeScript construct in the Ferroscript compiler (a new syntax, a prelude type, a std method, a wrong Rust output, a bug from the book or conformance list). Use for any change to what Rust the compiler prints.
---

# Add or fix a language feature

Every change to the printed Rust follows these steps. Don't skip the first two: they decide whether the feature is worth it and what "done" means.

1. **Find the real program that needs it.** Prefer a failing entry in `conformance/rbe/manifest.json`, or a bug listed in the book or learn/ notes. Write the smallest `.ts` program that shows the problem in `tests/fixtures/<feature>.ts`, plus `<feature>.expected.txt` with the exact output the program should print (check what the Rust by Example original prints, or work it out by hand).

2. **See what happens now.** `node src/cli/main.ts show tests/fixtures/<feature>.ts` (the Rust) and `... run ...` (rustc's verdict). Then write down, in one sentence, the TS → Rust mapping you want, including the case where the user gets it wrong.

3. **Find the owning module** with the table in CLAUDE.md. A new prelude type or function also needs a declaration in `prelude/rust.d.ts`, with a doc comment that shows the Rust it becomes.

4. **Implement it the way the surrounding code does:** `cx` first, small named helpers, and a header comment updated if the module gains a new idea. User mistakes get `fail(node, "<plain message saying what to write instead>")`, not a crash.

5. **Run `pnpm test`.** Snapshot diffs are expected only for programs that use the feature. If an unrelated snapshot changes, the change is too broad, so narrow it. When every diff is intended, run `pnpm test:update` and read the `git diff tests/golden/`.

6. **Make it visible.** If users can see the feature, add or extend a book example (`book/examples/NN-*.ts` + `.expected.txt`) and the chapter text (see the write-book-chapter skill). If it unblocks conformance programs, re-run `pnpm conformance` and update the manifest.

7. **Commit on a branch** with only the paths you touched. In the message, give the mapping (TS → Rust) and the scoreboard change, if any.
