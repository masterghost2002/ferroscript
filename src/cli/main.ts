#!/usr/bin/env node
/**
 * The `ferro` command.
 *
 *   ferro show file.ts    print the Rust code
 *   ferro build file.ts   write out/<name>.rs and compile it to out/<name>
 *   ferro run file.ts     build it, then run it (extra arguments go to the program)
 *
 * Errors from both TypeScript/Ferroscript and rustc are shown on the user's .ts lines.
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { compile } from "../compiler/compile.ts";
import { runRustc } from "./rustc.ts";
import { tipFor } from "./tips.ts";

const USAGE = "ferro show file.ts    print the Rust code\nferro build file.ts   make a .rs file and a program\nferro run file.ts     build it and run it";

function main(argv: string[]): number {
  const [command, file, ...programArgs] = argv;
  if (!["show", "build", "run"].includes(command) || !file) {
    console.log(USAGE);
    return 1;
  }
  const sourceLines = fs.existsSync(file) ? fs.readFileSync(file, "utf8").split("\n") : [];

  /** Print one error, with the .ts line it points at. */
  const report = (line: number | undefined, col: number, msg: string, tip?: string) => {
    console.error(`\nerror: ${msg}`);
    if (line) console.error(`  ${file}:${line}${col ? ":" + col : ""}\n    ${line} | ${(sourceLines[line - 1] || "").trim()}`);
    if (tip) console.error(`  fix: ${tip}`);
  };

  const result = compile(path.resolve(file));
  if (result.errors.length || result.rust === undefined || result.map === undefined) {
    for (const e of result.errors) report(e.line, e.col, e.msg);
    return 1;
  }
  if (command === "show") {
    process.stdout.write(result.rust);
    return 0;
  }

  const outDir = path.join(path.dirname(path.resolve(file)), "out");
  fs.mkdirSync(outDir, { recursive: true });
  const name = path.basename(file).replace(/\.ts$/, "");
  const rsFile = path.join(outDir, name + ".rs");
  const bin = path.join(outDir, name + (process.platform === "win32" ? ".exe" : ""));
  fs.writeFileSync(rsFile, result.rust);

  const rustc = runRustc(rsFile, bin, name.replace(/\W/g, "_"));
  if (!rustc.started) {
    console.error("Rust isn't installed. Get it from https://rustup.rs");
    return 1;
  }
  const map = result.map;
  for (const d of rustc.errors) {
    const primary = d.spans.find((s) => s.is_primary)!;
    const context = d.spans.filter((s) => !s.is_primary && s.label).map((s) => `line ${map[s.line_start - 1]}: ${s.label}`);
    const msg = d.message + (primary.label ? ` (${primary.label})` : "") + (context.length ? "\n  " + context.join("\n  ") : "");
    report(map[primary.line_start - 1], 0, msg, tipFor(d));
  }
  if (!rustc.ok) return 1;

  if (command === "build") {
    console.log(`Rust code: ${rsFile}\nProgram:   ${bin}`);
    return 0;
  }
  return spawnSync(bin, programArgs, { stdio: "inherit" }).status ?? 1;
}

process.exitCode = main(process.argv.slice(2));
