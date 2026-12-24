---
name: port-conformance-program
description: Port Rust by Example programs to Ferroscript and update the conformance scoreboard (conformance/rbe). Use when adding programs to the corpus, re-scoring after a feature lands, or picking the next feature to build.
---

# Port a conformance program

The scoreboard measures how much real Rust Ferroscript can express. The goal is 98% of Rust by Example. It only means something if the ports are honest.

**Layout:** `conformance/rbe/<chapter>/<slug>/` holds
- `original.rs`: the RBE program verbatim (hidden `# ` lines un-hidden),
- `expected.txt`: the stdout of `rustc --edition 2021 original.rs` + running it,
- `port.ts`: what a TypeScript developer would naturally write in Ferroscript.

Each program has an entry in `conformance/rbe/manifest.json`: `{ id, chapter, source, status, reason, feature }`.

**Rules for a port:**
- Never use the rust`...` escape hatch. A port that needs it is `not-expressible` or a missing feature, not a pass.
- Don't contort the code to dodge a gap. Write it naturally and let it fail. The failure is the data.
- Match the output byte for byte. `{:?}`/`{:>5}` formatting differences count as failures.

**Scoring:** `pnpm conformance` runs every port and prints pass/total plus the missing features ranked by how many programs each one blocks. `pnpm conformance --write` also refreshes each entry's status in manifest.json. Statuses are `pass`, `ts-error`, `ferro-error`, `rustc-error`, `wrong-output` and `not-expressible`.

**Choosing what to build next:** take the top feature in the ranking and hand it to the add-language-feature skill. After it lands, re-run with `--write` and commit the manifest with the feature.

Source: https://github.com/rust-lang/rust-by-example (MIT OR Apache-2.0); see conformance/rbe/NOTICE.md.
