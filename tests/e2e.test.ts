/**
 * End-to-end tests: run the `ferro` CLI for real (Ferroscript, then rustc, then the program).
 *
 * - Every working program must compile, run, and print exactly its `.expected.txt`.
 * - Every failing program must stop with exit code 1.
 * - A borrow mistake caught by rustc must be reported on the TypeScript line.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { CLI, FAILING_DIRS, ROOT, WORKING_DIRS, programsIn } from "./helpers/programs.ts";

function ferro(command: string, program: string) {
  return spawnSync(process.execPath, [CLI, command, path.join(ROOT, program)], { encoding: "utf8" });
}

for (const program of WORKING_DIRS.flatMap(programsIn)) {
  if (program === "examples/borrow_error.ts") continue; // wrong on purpose, checked below
  test(`runs ${program}`, () => {
    const result = ferro("run", program);
    assert.equal(result.status, 0, result.stderr);
    const expected = path.join(ROOT, program.replace(/\.ts$/, ".expected.txt"));
    if (fs.existsSync(expected)) assert.equal(result.stdout, fs.readFileSync(expected, "utf8"));
  });
}

for (const program of FAILING_DIRS.flatMap(programsIn)) {
  test(`rejects ${program}`, () => {
    const result = ferro("run", program);
    assert.equal(result.status, 1, result.stdout + result.stderr);
    assert.match(result.stderr, /error: /);
  });
}

test("an ownership mistake points at the TypeScript line", () => {
  const result = ferro("run", "examples/borrow_error.ts");
  assert.equal(result.status, 1);
  assert.match(result.stderr, /borrow_error\.ts:8/);
});
