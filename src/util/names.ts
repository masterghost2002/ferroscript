/**
 * Turning TypeScript names into Rust names.
 *
 * Rust style is snake_case for functions, variables and fields, and PascalCase for types and
 * enum variants. Rust also reserves more words than JavaScript does (`fn`, `match`, `type`...).
 * A reserved word can still be used as a name if it gets the "raw identifier" prefix `r#`.
 */

/** Every word Rust reserves, including the ones kept for future use. */
const RUST_KEYWORDS = new Set(
  ("as break const continue crate dyn else enum extern false fn for if impl in let loop match mod move mut " +
    "pub ref return static struct trait true type unsafe use where while async await box final macro override " +
    "priv typeof unsized virtual yield try abstract become do gen").split(" "),
);

/** `userName` → `user_name`, `HTTPServer` → `http_server`, `type` → `r#type`. */
export function snake(name: string): string {
  const result = name
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2") // userName  → user_Name
    .replace(/([A-Z])([A-Z][a-z])/g, "$1_$2") // HTTPServer → HTTP_Server
    .toLowerCase();
  return RUST_KEYWORDS.has(result) ? "r#" + result : result;
}

/** `"not-found"` → `NotFound`. A Rust name can't start with a digit, so `"2xx"` → `N2xx`. */
export function pascal(text: string): string {
  return text
    .replace(/(^|[^a-zA-Z0-9]+)([a-zA-Z0-9])/g, (_match, _separator: string, letter: string) => letter.toUpperCase())
    .replace(/^\d/, "N$&");
}

/** Static fields become Rust constants, which are SHOUTING_CASE: `maxSize` → `MAX_SIZE`. */
export function constName(name: string): string {
  return name.toUpperCase() === name ? name : snake(name).toUpperCase();
}
