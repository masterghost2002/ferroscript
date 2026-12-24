/**
 * The conformance scoreboard: how much of Rust by Example can Ferroscript express?
 *
 *   pnpm conformance           run every port, print the score and the top missing features
 *   pnpm conformance --write   also save each program's status and reason in manifest.json
 *   pnpm conformance hello     only programs whose id contains "hello"
 *
 * Each program in conformance/rbe/manifest.json is a folder with the RBE original, its expected
 * output, and port.ts (the same program in Ferroscript). We compile the port, run it, compare
 * its output byte for byte, and sort failures by stage: TypeScript rejected it, Ferroscript
 * rejected it, rustc rejected the Rust, or the program printed something else.
 */
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { parseRustcErrors, rustcArgs } from "../src/cli/rustc.ts";
import { compile } from "../src/compiler/compile.ts";
import { loadProgram } from "../src/compiler/program.ts";

const run = promisify(execFile);
const ROOT = fileURLToPath(new URL("../conformance/rbe/", import.meta.url));
const MANIFEST = path.join(ROOT, "manifest.json");
const WORK = path.join(os.tmpdir(), "ferro-conformance");

type Status = "pass" | "ts-error" | "ferro-error" | "rustc-error" | "wrong-output" | "not-expressible";

interface Entry {
  id: string;
  chapter: string;
  source: string;
  status: Status;
  reason: string;
  /** The missing feature that blocks this program first (null when it passes). */
  feature: string | null;
  /** More features this program needs after the first one, when known. */
  also?: string[];
}

interface Outcome {
  status: Status;
  reason: string;
}

async function check(entry: Entry): Promise<Outcome> {
  const dir = path.join(ROOT, entry.id);
  const port = path.join(dir, "port.ts");
  if (!fs.existsSync(port)) return { status: "not-expressible", reason: "no port.ts" };

  const ts = loadProgram(port).diagnostics;
  if (ts.length) return { status: "ts-error", reason: `port.ts:${ts[0].line}:${ts[0].col}: ${ts[0].msg.split("\n")[0]}` };
  const result = compile(port);
  if (result.errors.length || result.rust === undefined || result.map === undefined) {
    const e = result.errors[0];
    return { status: "ferro-error", reason: `port.ts:${e.line}: ${e.msg}` };
  }

  const name = entry.id.replace(/\W/g, "_");
  const rsFile = path.join(WORK, name + ".rs");
  const bin = path.join(WORK, name);
  fs.writeFileSync(rsFile, result.rust);
  try {
    await run("rustc", rustcArgs(rsFile, bin, name), { maxBuffer: 1e8 });
  } catch (error) {
    const first = parseRustcErrors(String((error as { stderr?: string }).stderr ?? ""))[0];
    const primary = first?.spans.find((s) => s.is_primary);
    const line = primary ? result.map[primary.line_start - 1] : 0;
    return { status: "rustc-error", reason: `port.ts:${line}: ${first?.message ?? "rustc failed"}` };
  }

  const expected = fs.readFileSync(path.join(dir, "expected.txt"), "utf8");
  let stdout: string;
  try {
    stdout = (await run(bin, [], { maxBuffer: 1e8, timeout: 10_000 })).stdout;
  } catch (error) {
    return { status: "wrong-output", reason: `crashed: ${String((error as Error).message).split("\n")[0]}` };
  }
  if (stdout === expected) return { status: "pass", reason: "" };
  const a = stdout.split("\n");
  const b = expected.split("\n");
  const i = a.findIndex((line, k) => line !== b[k]);
  return { status: "wrong-output", reason: `line ${i + 1}: got ${JSON.stringify(a[i])}, want ${JSON.stringify(b[i])}` };
}

/** Run `task` on every item, at most `limit` at a time. */
async function pool<T, R>(items: T[], limit: number, task: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await task(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

async function main(args: string[]): Promise<number> {
  const write = args.includes("--write");
  const filter = args.find((a) => !a.startsWith("--"));
  const manifest = JSON.parse(fs.readFileSync(MANIFEST, "utf8")) as Entry[];
  const chosen = manifest.filter((e) => !filter || e.id.includes(filter));
  fs.mkdirSync(WORK, { recursive: true });

  const outcomes = await pool(chosen, os.availableParallelism(), check);
  const counts = new Map<Status, number>();
  const changed: string[] = [];
  chosen.forEach((entry, i) => {
    const outcome = outcomes[i];
    // "not-expressible" is a human judgement: keep it unless the port now passes.
    const status = entry.status === "not-expressible" && outcome.status !== "pass" ? entry.status : outcome.status;
    counts.set(status, (counts.get(status) ?? 0) + 1);
    if (status !== entry.status) changed.push(`  ${entry.id}: ${entry.status} → ${status}${outcome.reason ? `  (${outcome.reason})` : ""}`);
    entry.status = status;
    entry.reason = outcome.reason;
    if (status === "pass") {
      entry.feature = null;
      delete entry.also;
    }
  });

  const passed = counts.get("pass") ?? 0;
  console.log(`\nRust by Example: ${passed}/${chosen.length} pass (${((100 * passed) / chosen.length).toFixed(1)}%)\n`);
  for (const [status, n] of [...counts].sort((x, y) => y[1] - x[1])) console.log(`  ${status.padEnd(16)}${n}`);
  if (changed.length) console.log(`\nChanged since the manifest:\n${changed.join("\n")}`);

  // Rank missing features by how many programs they block (first blocker or a later one).
  const blocks = new Map<string, string[]>();
  for (const e of chosen) {
    if (e.status === "pass") continue;
    for (const feature of [e.feature, ...(e.also ?? [])]) {
      if (feature) blocks.set(feature, [...(blocks.get(feature) ?? []), e.id]);
    }
  }
  const ranking = [...blocks].sort((x, y) => y[1].length - x[1].length).slice(0, 12);
  if (ranking.length) {
    console.log("\nMissing features, by programs blocked:");
    for (const [feature, ids] of ranking) console.log(`  ${String(ids.length).padStart(3)}  ${feature.padEnd(24)} e.g. ${ids[0]}`);
  }

  if (write) {
    fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 1) + "\n");
    console.log(`\nSaved ${path.relative(process.cwd(), MANIFEST)}`);
  }
  return 0;
}

process.exitCode = await main(process.argv.slice(2));
