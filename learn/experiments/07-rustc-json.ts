// learn/07: what rustc says, and how we move it back to the .ts line.
// Run: node learn/experiments/07-rustc-json.ts examples/borrow_error.ts
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { compile } from "../../src/compiler/compile.ts";
import { runRustc } from "../../src/cli/rustc.ts";

const result = compile(path.resolve(process.argv[2]));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ferro-"));
fs.writeFileSync(path.join(dir, "main.rs"), result.rust!);
const rustc = runRustc(path.join(dir, "main.rs"), path.join(dir, "main"), "main");
for (const d of rustc.errors) {
  console.log(`${d.code?.code ?? "-"}: ${d.message}`);
  for (const s of d.spans) {
    console.log(`  ${s.is_primary ? "primary" : "context"} rust line ${s.line_start} → ts line ${result.map![s.line_start - 1]}: ${s.label ?? ""}`);
  }
}
