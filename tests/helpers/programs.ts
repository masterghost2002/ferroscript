/**
 * The Ferroscript programs the tests run, and where their saved results live.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = fileURLToPath(new URL("../../", import.meta.url));
export const CLI = path.join(ROOT, "src/cli/main.ts");

/** Folders of programs that should compile and run. Each `x.ts` may have an `x.expected.txt`. */
export const WORKING_DIRS = ["examples", "tests/fixtures", "book/examples"];
/** Folders of programs that must fail, with a message pointing at the .ts line. */
export const FAILING_DIRS = ["tests/fixtures/errors", "book/examples/errors"];

/** Every `.ts` program in a folder (relative to the repo root), sorted. */
export function programsIn(dir: string): string[] {
  const full = path.join(ROOT, dir);
  if (!fs.existsSync(full)) return [];
  return fs
    .readdirSync(full)
    .filter((f) => f.endsWith(".ts"))
    .sort()
    .map((f) => path.join(dir, f));
}

/** `book/examples/01-hello.ts` → `tests/golden/book__examples__01-hello.json`. */
export function goldenPath(program: string): string {
  return path.join(ROOT, "tests/golden", program.replace(/\.ts$/, "").replaceAll("/", "__") + ".json");
}
