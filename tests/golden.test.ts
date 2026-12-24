/**
 * Snapshot tests: the exact compiler output for every program.
 *
 * For each program we save { rust, map, errors } in tests/golden/. Any change to the generated
 * Rust, the line map or an error message shows up here as a diff. When a change is intended,
 * refresh the snapshots and review them in `git diff`:
 *
 *   pnpm test:update
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { compile } from "../src/index.ts";
import { FAILING_DIRS, ROOT, WORKING_DIRS, goldenPath, programsIn } from "./helpers/programs.ts";

const update = process.env.UPDATE_GOLDEN === "1";

for (const program of [...WORKING_DIRS, ...FAILING_DIRS].flatMap(programsIn)) {
  test(`compiles ${program} like the snapshot`, () => {
    const actual = compile(path.join(ROOT, program));
    const file = goldenPath(program);
    if (update || !fs.existsSync(file)) {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify(actual, null, 1) + "\n");
      return;
    }
    assert.deepEqual(actual, JSON.parse(fs.readFileSync(file, "utf8")));
  });
}
