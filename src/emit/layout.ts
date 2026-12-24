/**
 * The last step: indent the Rust code, and keep a line map back to the TypeScript.
 *
 * While printing, every statement starts with an invisible marker `\u0001<ts line>\u0002`.
 * Here we strip the markers and remember, for each Rust line, the TypeScript line it came
 * from. When rustc reports "error at main.rs:42", the CLI looks up line 42 in that map and
 * shows the user's .ts line instead. (A real source map does the same, with columns too.)
 *
 * We print without indentation and indent afterwards by counting brackets. That keeps every
 * printing function simple: it never needs to know how deep it is.
 */
import type ts from "typescript";
import { positionOf, type Ctx } from "../compiler/context.ts";

/** Marks the start of Rust code that came from `node`'s line. */
export function lineMarker(cx: Ctx, node: ts.Node): string {
  return `\u0001${positionOf(cx, node).line}\u0002`;
}

export interface LaidOutRust {
  rust: string;
  /** `map[i]` = the TypeScript line for Rust line i + 1 (0 = no particular line). */
  map: number[];
}

export function layoutRust(text: string): LaidOutRust {
  const out: string[] = [];
  const map: number[] = [];
  let depth = 0;
  let tsLine = 0;
  const lastIsBlank = () => !out[out.length - 1];

  for (const rawLine of text.replace(/\n{3,}/g, "\n\n").split("\n")) {
    const markers = [...rawLine.matchAll(/\u0001(\d+)\u0002/g)];
    if (markers.length) tsLine = Number(markers[0][1]);
    const line = rawLine.replace(/\u0001\d+\u0002/g, "").trim();

    // At most one blank line in a row, none at the start, and none just before a `}`.
    if (!line && (!out.length || lastIsBlank())) continue;
    if (line.startsWith("}") && out.length && lastIsBlank()) {
      out.pop();
      map.pop();
    }

    // Count brackets outside of strings, chars and comments.
    const code = line
      .replace(/"(\\.|[^"\\])*"/g, "")
      .replace(/'(\\.|[^'\\])'/g, "")
      .replace(/\/\/.*/, "");
    const closesFirst = (code.match(/^[})\]]+/) ?? [""])[0].length > 0;
    const change = (code.match(/[{([]/g) ?? []).length - (code.match(/[})\]]/g) ?? []).length;

    out.push(line ? "    ".repeat(Math.max(0, depth - (closesFirst ? 1 : 0))) + line : "");
    map.push(tsLine);
    depth = Math.max(0, depth + Math.sign(change) * Math.min(Math.abs(change), 1)); // one level per line at most
  }
  return { rust: out.join("\n").trimEnd() + "\n", map };
}
