const { spawnSync } = require("child_process"), fs = require("fs"), path = require("path");
const run = f => spawnSync("node", [path.join(__dirname, "../src/cli.js"), "run", path.join(__dirname, f)], { encoding: "utf8" });
let bad = 0; const check = (name, ok, more) => { console.log((ok ? "ok    " : "FAIL  ") + name); if (!ok) { bad++; console.log(more); } };
const a = run("features.ts"); check("language features", a.stdout === fs.readFileSync(path.join(__dirname, "expected.txt"), "utf8"), a.stdout + a.stderr);
for (const e of ["tour", "advanced", "bank"]) { const r = run(`../examples/${e}.ts`); check("example " + e, r.status === 0, r.stderr); }
const b = run("../examples/borrow_error.ts"); check("ownership mistake points at the TypeScript line", b.status === 1 && b.stderr.includes("borrow_error.ts:8"), b.stderr);
process.exit(bad ? 1 : 0);
