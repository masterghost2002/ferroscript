#!/usr/bin/env node
/**
 * The `ferro` command.
 *
 *   ferro show file.ts    print the Rust code
 *   ferro build file.ts   write out/<name>.rs and compile it to out/<name>
 *   ferro run file.ts     build it, then run it (extra arguments go to the program)
 *
 * A program with imports is several Rust files: out/<name>/src/main.rs and its modules next to it
 * (out/<name>/src/shop/money.rs), laid out like a Cargo project; the program is out/<name>/<name>.
 *
 * Errors from both TypeScript/Ferroscript and rustc are shown on the user's .ts lines: each Rust
 * file has its own line map, and rustc says which file every error is in.
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { compile } from "../compiler/compile.ts";
import { runRustc, type RustSpan } from "./rustc.ts";
import { tipFor } from "./tips.ts";

const USAGE = "ferro show file.ts    print the Rust code\nferro build file.ts   make a .rs file and a program\nferro run file.ts     build it and run it";

function main(argv: string[]): number {
  const [command, file, ...programArgs] = argv;
  if (!["show", "build", "run"].includes(command) || !file) {
    console.log(USAGE);
    return 1;
  }
  const linesOf = new Map<string, string[]>();
  /** Print one error, with the .ts line it points at. `tsFile` is relative to the main file's folder. */
  const report = (tsFile: string | undefined, line: number | undefined, col: number, msg: string, tip?: string) => {
    console.error(`\nerror: ${msg}`);
    const shown = tsFile ? path.join(path.dirname(file), tsFile) : file;
    if (line) {
      if (!linesOf.has(shown)) linesOf.set(shown, fs.existsSync(shown) ? fs.readFileSync(shown, "utf8").split("\n") : []);
      console.error(`  ${shown}:${line}${col ? ":" + col : ""}\n    ${line} | ${(linesOf.get(shown)![line - 1] || "").trim()}`);
    }
    if (tip) console.error(`  fix: ${tip}`);
  };

  const result = compile(path.resolve(file));
  if (result.errors.length || result.rust === undefined || result.map === undefined) {
    for (const e of result.errors) report(e.file, e.line, e.col, e.msg);
    return 1;
  }
  const modules = result.modules ?? [];
  if (command === "show") {
    if (!modules.length) process.stdout.write(result.rust);
    else for (const m of [{ path: "main.rs", rust: result.rust }, ...modules]) process.stdout.write(`// ---- ${m.path} ----\n${m.rust}\n`);
    return 0;
  }

  const outDir = path.join(path.dirname(path.resolve(file)), "out");
  const name = path.basename(file).replace(/\.ts$/, "");
  const programDir = modules.length ? path.join(outDir, name) : outDir;
  const rsFile = modules.length ? path.join(programDir, "src", "main.rs") : path.join(outDir, name + ".rs");
  const bin = path.join(programDir, name + (process.platform === "win32" ? ".exe" : ""));
  // Every Rust file, with its line map and the .ts file it came from.
  const outputs = [
    { rs: rsFile, rust: result.rust, map: result.map, ts: undefined as string | undefined },
    ...modules.map((m) => ({ rs: path.join(path.dirname(rsFile), m.path), rust: m.rust, map: m.map, ts: m.source })),
  ];
  for (const o of outputs) {
    fs.mkdirSync(path.dirname(o.rs), { recursive: true });
    fs.writeFileSync(o.rs, o.rust);
  }

  const rustc = runRustc(rsFile, bin, name.replace(/\W/g, "_"));
  if (!rustc.started) {
    console.error("Rust isn't installed. Get it from https://rustup.rs");
    return 1;
  }
  const outputOf = (s: RustSpan) => outputs.find((o) => o.rs === path.resolve(path.dirname(rsFile), s.file_name)) ?? outputs[0];
  for (const d of rustc.errors) {
    const primary = d.spans.find((s) => s.is_primary);
    if (!primary) {
      report(undefined, 0, 0, d.message); // about the whole build, like a file it couldn't write
      continue;
    }
    const where = outputOf(primary);
    const context = d.spans.filter((s) => !s.is_primary && s.label).map((s) => {
      const o = outputOf(s);
      return `${o === where ? "" : (o.ts ?? path.basename(file)) + " "}line ${o.map[s.line_start - 1]}: ${s.label}`;
    });
    const msg = d.message + (primary.label ? ` (${primary.label})` : "") + (context.length ? "\n  " + context.join("\n  ") : "");
    report(where.ts, where.map[primary.line_start - 1], 0, msg, tipFor(d));
  }
  if (!rustc.ok) return 1;

  if (command === "build") {
    console.log(`Rust code: ${modules.length ? path.dirname(rsFile) + path.sep : rsFile}\nProgram:   ${bin}`);
    return 0;
  }
  return spawnSync(bin, programArgs, { stdio: "inherit" }).status ?? 1;
}

process.exitCode = main(process.argv.slice(2));
