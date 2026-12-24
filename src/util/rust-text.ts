/**
 * Writing text values as Rust source code.
 */

/** A Rust string literal: `he said "hi"` → `"he said \"hi\""`. */
export function rustString(text: string): string {
  const escaped = text
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\n/g, "\\n")
    .replace(/\r/g, "\\r")
    .replace(/\t/g, "\\t")
    .replace(/\0/g, "\\0");
  return '"' + escaped + '"';
}

/**
 * Text placed inside a `format!`/`println!` template. On top of normal string escaping,
 * `{` and `}` must be doubled, because single braces mark the holes for values.
 */
export function formatEscape(text: string): string {
  return rustString(text).slice(1, -1).replace(/[{}]/g, "$&$&");
}

/** A Rust char literal: `a` → `'a'`, `'` → `'\''`. */
export function rustChar(text: string): string {
  if (text === "'") return "'\\''";
  return "'" + rustString(text).slice(1, -1).replace('\\"', '"') + "'";
}
