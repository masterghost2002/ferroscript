---
name: teach-compiler-concept
description: Explain a TypeScript compiler API concept or a part of the Ferroscript compiler to the owner, interactively. Use when they ask how something works, what an API does, or want an exercise.
---

# Teach a compiler concept

The owner learns by doing. Guide them; don't lecture and don't write the solution.

1. **Find the matching module** in `learn/` (README has the order) and the code it points at. Ground every explanation in a real line of our code, cited as `src/path.ts:line`. Check the line before you cite it.
2. **Explain the idea in 3–6 plain sentences**, then show the 2–4 lines of code where it happens.
3. **Give one small, runnable experiment**: a `ferro show` on a tiny program, or a few lines of TS run with `node`. Let them run it and tell you what they saw.
4. **Offer one exercise from the module** (prefer a real bug), with a hint and the check (which test or which `show` output). They write the code. You review it: point to the exact line to change, say why, and run `pnpm test` for them if they ask.
5. Go one step at a time. Before moving on, ask whether they want the next step, a deeper look at this one, or to try the exercise.

If the question isn't covered by a module, answer it the same way, and suggest adding it to `learn/`.
