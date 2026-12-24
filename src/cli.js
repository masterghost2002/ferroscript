#!/usr/bin/env node
const { compile } = require("./compiler"), fs = require("fs"), path = require("path"), { spawnSync } = require("child_process");
const [cmd, file, ...rest] = process.argv.slice(2);
if (!["show", "build", "run"].includes(cmd) || !file) { console.log("ts2rs show file.ts    print the Rust code\nts2rs build file.ts   make a .rs file and a program\nts2rs run file.ts     build it and run it"); process.exit(1); }
const src = fs.existsSync(file) ? fs.readFileSync(file, "utf8").split("\n") : [];
const report = (line, col, msg, tip) => { console.error(`\nerror: ${msg}`); if (line) console.error(`  ${file}:${line}${col ? ":" + col : ""}\n    ${line} | ${(src[line - 1] || "").trim()}`); if (tip) console.error(`  fix: ${tip}`); };
const TIPS = {
  E0382: "this value was given away earlier. Pass clone(x) the first time, or make the function take Ref<T> so it only borrows.",
  E0502: "something is still reading this value while you change it. Finish reading first, or clone() what you need.",
  E0499: "two places are changing this value at once. Finish the first change before starting the second.",
  E0505: "you gave this value away while something still borrows it. Use clone(x).",
  E0507: "you can't take a value out of something borrowed. Use clone(...).",
  E0308: "two different types meet here. For numbers convert with `x as i32`; plain `number` means f64.",
  E0277: "these types don't work together. For numbers convert with `x as f64`; plain `number` means f64.",
  E0106: "Rust can't tell which input this borrow comes from. Return an owned value with clone(), or write this function in rust`...`.",
  E0373: "the closure may live longer than this variable. Wrap it: move(() => ...).",
};
const tip = d => { const c = d.code?.code, all = [d.message, ...d.spans.map(s => s.label || "")].join(" "); if ((c === "E0308" || c === "E0277") && !/\b([iu](8|16|32|64|128|size)|f(32|64)|integer|float)\b/.test(all)) return ""; if (c === "E0277" && !/^(cannot|no implementation|can't)/.test(d.message)) return ""; return TIPS[c]; };
const r = compile(path.resolve(file));
if (r.errors.length) { r.errors.forEach(e => report(e.line, e.col, e.msg)); process.exit(1); }
if (cmd === "show") { process.stdout.write(r.rust); process.exit(0); }
const dir = path.join(path.dirname(path.resolve(file)), "out"); fs.mkdirSync(dir, { recursive: true });
const name = path.basename(file).replace(/\.ts$/, ""), rsFile = path.join(dir, name + ".rs"), bin = path.join(dir, name + (process.platform === "win32" ? ".exe" : ""));
fs.writeFileSync(rsFile, r.rust);
const c = spawnSync("rustc", ["--edition", "2021", "-O", "-C", "overflow-checks=on", "--error-format=json", "--crate-name", name.replace(/\W/g, "_"), "-o", bin, rsFile], { encoding: "utf8", maxBuffer: 1e8 });
if (c.error) { console.error("Rust isn't installed. Get it from https://rustup.rs"); process.exit(1); }
for (const l of c.stderr.split("\n")) {
  let d; try { d = JSON.parse(l); } catch { continue; } if (d.level !== "error" || !d.spans.length) continue;
  const s = d.spans.find(x => x.is_primary), others = d.spans.filter(x => !x.is_primary && x.label).map(x => `line ${r.map[x.line_start - 1]}: ${x.label}`);
  report(r.map[s.line_start - 1], 0, d.message + (s.label ? ` (${s.label})` : "") + (others.length ? "\n  " + others.join("\n  ") : ""), tip(d));
}
if (c.status) process.exit(1);
if (cmd === "build") console.log(`Rust code: ${rsFile}\nProgram:   ${bin}`); else process.exit(spawnSync(bin, rest, { stdio: "inherit" }).status ?? 1);
