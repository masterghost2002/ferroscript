/**
 * Plain-language advice for rustc's most common errors, written for TypeScript developers.
 * rustc's own message is always shown too; the tip says what to change in the .ts file.
 */
import type { RustDiagnostic } from "./rustc.ts";

const TIPS: Readonly<Record<string, string>> = {
  E0382: "this value was given away earlier. Pass clone(x) the first time, or make the function take Ref<T> so it only borrows.",
  E0502: "something is still reading this value while you change it. Finish reading first, or clone() what you need.",
  E0499: "two places are changing this value at once. Finish the first change before starting the second.",
  E0505: "you gave this value away while something still borrows it. Use clone(x).",
  E0507: "you can't take a value out of something borrowed. Use clone(...).",
  E0308: "two different types meet here. For numbers convert with `x as i32`; plain `number` means f64.",
  E0277: "these types don't work together. For numbers convert with `x as f64`; plain `number` means f64.",
  E0106: "Rust can't tell where this borrow comes from. Return or store an owned value instead: string, or clone(x).",
  E0515: "this value is made inside the function and goes away when it returns, so it can't be lent out. Return string (or T) instead of str (or Ref<T>).",
  E0373: "the closure may live longer than this variable. Wrap it: move(() => ...).",
};

const NUMBER_WORDS = /\b([iu](8|16|32|64|128|size)|f(32|64)|integer|float)\b/;

/** The tip for a rustc error, or undefined when we have nothing better to say than rustc. */
export function tipFor(d: RustDiagnostic): string | undefined {
  const code = d.code?.code;
  const text = [d.message, ...d.spans.map((s) => s.label ?? "")].join(" ");
  // The number tips only help when the error is about numbers.
  if ((code === "E0308" || code === "E0277") && !NUMBER_WORDS.test(text)) return undefined;
  if (code === "E0277" && !/^(cannot|no implementation|can't)/.test(d.message)) return undefined;
  return code && Object.hasOwn(TIPS, code) ? TIPS[code] : undefined;
}
