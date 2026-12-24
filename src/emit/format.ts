/**
 * Building Rust format strings, for console.log, template literals and text `+`.
 *
 *   console.log("total", n)    → println!("total {}", n)
 *   `x is ${x}`                → format!("x is {}", x)
 *   console.log(list)          → println!("{:?}", list)
 *
 * Rust has two ways to print a value: `{}` uses the `Display` trait (meant for users: numbers,
 * text, and classes with a toString()), and `{:?}` uses `Debug` (meant for developers: lists,
 * structs, Options). We pick `{}` when the type can be displayed, and `{:?}` otherwise.
 *
 * Users can ask for Debug explicitly: `debug(x)` → `{:?}`, `debug(x, true)` → the pretty
 * multi-line `{:#?}`. `JSON.stringify(x)` (with an indent: pretty) means the same, for habit.
 *   console.log(`got ${debug(p)}`)  → println!("got {:?}", p)
 *
 * JavaScript's number-to-text methods become a format spec too, so the hole does the work:
 *   `${n.toFixed(2)}`                   → "{:.2}", n
 *   `${n.toString(16)}`                 → "{:x}", n        (2 → {:b}, 8 → {:o})
 *   `${n.toString(2).padStart(8, "0")}` → "{:0>8b}", n     (padEnd → {:<...})
 * Rust writes a spec as [fill][align][width][.precision][type], so a chain folds into one.
 */
import ts from "typescript";
import type { Ctx } from "../compiler/context.ts";
import { fail } from "../compiler/diagnostics.ts";
import {
  declarationOf, isBoolType, isNullable, isNumberType, isTextType, isUserDeclaration, literalEnumOf, someFlag, structDeclOf,
  typeOf,
} from "../types/queries.ts";
import { numberKind } from "../types/number-kinds.ts";
import { FLOAT_TYPES } from "../types/prelude.ts";
import { nameText, skipParens } from "../util/ast.ts";
import { formatEscape, rustString } from "../util/rust-text.ts";
import { emitExpr, emitRaw } from "./expressions.ts";
import { declaredType, isNarrowedOption, isOptional } from "./value-state.ts";

/**
 * The arguments of a format macro: `"text {} more {:?}", a, b`.
 * Literal text is placed into the template; every other value becomes a hole and an argument.
 */
export function formatArgs(cx: Ctx, parts: readonly ts.Expression[], separator = " "): string {
  const values: string[] = [];
  const piece = (e: ts.Expression): string => {
    const x = skipParens(e);
    if (ts.isStringLiteralLike(x)) return formatEscape(x.text);
    if (ts.isTemplateExpression(x)) {
      return formatEscape(x.head.text) + x.templateSpans.map((s) => piece(s.expression) + formatEscape(s.literal.text)).join("");
    }
    const formatted = formattedValue(cx, x);
    if (formatted) {
      values.push(displayValue(cx, formatted.value)); // `${debug(p)}` → a {:?} hole, no inner format!
      return `{:${formatted.spec}}`;
    }
    values.push(displayValue(cx, x));
    return hole(cx, x);
  };
  const template = parts.map(piece).join(separator);
  return `"${template}"${values.map((v) => ", " + v).join("")}`;
}

/** `{}` if the value can be shown with Display, else `{:?}`. */
function hole(cx: Ctx, e: ts.Expression): string {
  // TS narrows `const d: Direction = "north"` to the literal "north", which looks like text.
  // The Rust variable is still the enum, so check the declared type first.
  if (literalEnumOf(cx, declaredType(cx, e))) return "{:?}";
  const plain = (ts.isIdentifier(skipParens(e)) && !isOptional(cx, e)) || isNarrowedOption(cx, e);
  const t = plain ? typeOf(cx, e) : declaredType(cx, e);
  return canDisplay(cx, t) ? "{}" : "{:?}";
}

function canDisplay(cx: Ctx, t: ts.Type): boolean {
  if (isNullable(t)) return false; // Option has no Display
  if (literalEnumOf(cx, t) || someFlag(cx, t, ts.TypeFlags.EnumLike)) return false; // enums derive Debug only
  if (isNumberType(cx, t) || isBoolType(cx, t) || isTextType(cx, t)) return true;
  if (t.flags & ts.TypeFlags.TypeParameter) {
    // a generic T can be displayed when it is declared `T extends Display`
    const decl = t.symbol.declarations?.[0] as ts.TypeParameterDeclaration | undefined;
    return /Display/.test(decl?.constraint?.getText(cx.file) ?? "");
  }
  if (t.flags & ts.TypeFlags.Any) return true;
  const struct = structDeclOf(cx, t);
  return !!struct && ts.isClassDeclaration(struct) && struct.members.some((m) => nameText(m.name) === "toString");
}

/** The value printed into a hole. */
export function displayValue(cx: Ctx, e: ts.Expression): string {
  const x = skipParens(e);
  if (isOptional(cx, x) && (ts.isIdentifier(x) || ts.isPropertyAccessExpression(x))) return emitRaw(cx, x);
  if (ts.isStringLiteralLike(x)) return rustString(x.text);
  if (isTextType(cx, typeOf(cx, x)) && !isOptional(cx, x)) return ts.isTemplateExpression(x) ? emitExpr(cx, x) : emitRaw(cx, x);
  return emitExpr(cx, x);
}

/** A value printed with a format spec: `debug(p)` → `{:?}`, `n.toString(16)` → `{:x}`. */
export interface FormattedValue {
  value: ts.Expression;
  /** What goes after the colon in `{:...}`: `?`, `#?`, `.2`, `0>8b`... */
  spec: string;
}

/** `debug(x)`, `JSON.stringify(x)`, or a chain of toFixed/toString(radix)/padStart/padEnd. */
export function formattedValue(cx: Ctx, e: ts.Expression): FormattedValue | null {
  return debugCall(cx, e) ?? textFormat(cx, e);
}

/** A formatted value used as a value, not inside a hole: `format!("{:?}", x)`. */
export function emitFormatted(cx: Ctx, f: FormattedValue): string {
  return `format!("{:${f.spec}}", ${displayValue(cx, f.value)})`;
}

/** Recognise `debug(x)`, `debug(x, true)`, `JSON.stringify(x)` and `JSON.stringify(x, null, 4)`. */
function debugCall(cx: Ctx, e: ts.Expression): FormattedValue | null {
  e = skipParens(e);
  if (!ts.isCallExpression(e)) return null;
  const callee = skipParens(e.expression);
  const [value, second, indent] = e.arguments;
  if (ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression) && callee.expression.text === "JSON" && callee.name.text === "stringify") {
    return { value, spec: indent ? "#?" : "?" };
  }
  if (!ts.isIdentifier(callee) || callee.text !== "debug" || isUserDeclaration(cx, declarationOf(cx, callee))) return null;
  if (!second || second.kind === ts.SyntaxKind.FalseKeyword) return { value, spec: "?" };
  if (second.kind === ts.SyntaxKind.TrueKeyword) return { value, spec: "#?" };
  fail(second, "Write debug(x) or debug(x, true). Rust picks the format while compiling, so it needs a fixed true or false.");
}

/** Number bases Rust can print → the spec letter. Base 10 is the plain `{}`. */
const RADIX_LETTERS: Readonly<Record<string, string>> = { "2": "b", "8": "o", "10": "", "16": "x" };

/** `s.padStart(4, "0")` around an optional `n.toFixed(2)` or `n.toString(16)`, as one spec. */
function textFormat(cx: Ctx, e: ts.Expression): FormattedValue | null {
  let call = builtinCall(cx, e);
  let pad = "";
  if (call && (call.method === "padStart" || call.method === "padEnd")) {
    const [width, fillWith] = call.args;
    pad = fillChar(fillWith) + (call.method === "padStart" ? ">" : "<") + fixedNumber(width, call.method);
    e = call.obj;
    call = builtinCall(cx, e);
  }
  let kind = "";
  if (call?.method === "toFixed") {
    kind = "." + fixedNumber(call.args[0], "toFixed");
    e = call.obj;
  } else if (call?.method === "toString" && call.args[0]) {
    kind = radixLetter(cx, call.obj, call.args[0]);
    e = call.obj;
  }
  return pad || kind ? { value: e, spec: pad + kind } : null;
}

/** `obj.method(args)` where the method is the prelude's (not the user's, not `?.`). */
function builtinCall(cx: Ctx, e: ts.Expression) {
  e = skipParens(e);
  if (!ts.isCallExpression(e) || e.questionDotToken || !ts.isPropertyAccessExpression(e.expression)) return null;
  if (isUserDeclaration(cx, declarationOf(cx, e.expression.name))) return null;
  return { obj: skipParens(e.expression.expression), method: e.expression.name.text, args: e.arguments };
}

function radixLetter(cx: Ctx, obj: ts.Expression, radix: ts.Expression): string {
  const r = skipParens(radix);
  if (!ts.isNumericLiteral(r) || !Object.hasOwn(RADIX_LETTERS, r.text)) {
    fail(radix, "Rust prints numbers in base 2, 8, 10 or 16. Write toString(2), toString(8) or toString(16).");
  }
  if (r.text !== "10" && FLOAT_TYPES.has(numberKind(cx, obj) ?? "f64")) {
    fail(obj, `Only whole numbers print in base ${r.text}. Give it a type like u32: (x as u32).toString(${r.text}).`);
  }
  return RADIX_LETTERS[r.text];
}

/** The width and precision go into the format string, so they must be written as numbers. */
function fixedNumber(e: ts.Expression, method: string): string {
  const x = skipParens(e);
  // shortcut: no `{:>width$}` for a width held in a variable; add it when a program needs one.
  if (!ts.isNumericLiteral(x)) fail(e, `${method} needs a fixed number, like ${method}(4).`);
  return x.text;
}

/** padStart's fill: one character, a space when left out. */
function fillChar(e: ts.Expression | undefined): string {
  if (!e) return "";
  const x = skipParens(e);
  if (!ts.isStringLiteralLike(x) || [...x.text].length !== 1) fail(e, 'Pad with a single character, like padStart(4, "0").');
  return x.text;
}
