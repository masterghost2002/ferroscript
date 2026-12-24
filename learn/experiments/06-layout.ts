// learn/06: line markers in, indented Rust and a line map out. Run: node learn/experiments/06-layout.ts
import { layoutRust } from "../../src/emit/layout.ts";

// What the printers produce: no indentation, and \u0001<ts line>\u0002 at the start of each statement.
const printed = "\u00013\u0002fn main() {\n\u00014\u0002let x = 1;\n\u00015\u0002if x > 0 {\nprintln!(\"{}\", x);\n}\n}\n";
const { rust, map } = layoutRust(printed);
rust.split("\n").forEach((line, i) => line && console.log(`rust ${i + 1} ← ts ${map[i]}  | ${line}`));
