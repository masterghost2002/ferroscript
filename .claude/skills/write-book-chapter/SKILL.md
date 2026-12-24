---
name: write-book-chapter
description: Write or update a chapter of the Ferroscript Book (book/) for TypeScript developers, with verified example programs. Use when documenting a feature, fixing docs, or adding a chapter.
---

# Write a book chapter

The reader knows TypeScript well and Rust not at all.

**Voice.** Use plain, short sentences and everyday words. Explain each Rust idea in TS terms first: "In TS you'd write X. Rust needs to know Y, so you write Z." No hype, no filler, no "simply".

**Shape of a chapter** (80–200 lines):
1. The idea, in one paragraph.
2. The TS you write, next to the Rust it becomes.
3. Why Rust needs it, in TS terms.
4. Common mistakes: the exact error Ferroscript prints, and the fix.
5. "Try it": one small exercise.

**Every sample is real:**
- Full programs go in `book/examples/NN-name.ts`, with their exact stdout in `NN-name.expected.txt`. `pnpm test` runs them.
- Rust shown in the chapter is copied from `node src/cli/main.ts show book/examples/NN-name.ts`, never written by hand. Trim it to the relevant part.
- Error samples go in `book/examples/errors/NN-name.ts`. Quote the message from a real `run`, byte for byte.
- In prose, the command is `ferro` (`ferro run hello.ts`).

**If something that should work doesn't**, don't write around it silently. Use a working variant in the book and report the failure as a bug (see the add-language-feature skill).

After editing, run `pnpm test` (it checks the examples) and update `book/README.md`'s table of contents if you added a chapter.
