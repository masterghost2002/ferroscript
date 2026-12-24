// learn/08: an editor wants offsets (start + length), we give line/column. Convert one into the other.
// Run: node learn/experiments/08-offsets.ts tests/fixtures/errors/borrowed.ts
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { compile } from "../../src/compiler/compile.ts";

const file = path.resolve(process.argv[2]);
const text = fs.readFileSync(file, "utf8");
const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
for (const d of compile(file).errors) {
  const start = source.getPositionOfLineAndCharacter(d.line - 1, d.col - 1);
  console.log(`line ${d.line}, col ${d.col} → offset ${start}: "${text.slice(start, start + 12)}..."  ${d.msg}`);
}
