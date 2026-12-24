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
 */
import ts from "typescript";
import type { Ctx } from "../compiler/context.ts";
import {
  isBoolType, isNullable, isNumberType, isTextType, literalEnumOf, someFlag, structDeclOf, typeOf,
} from "../types/queries.ts";
import { nameText, skipParens } from "../util/ast.ts";
import { formatEscape, rustString } from "../util/rust-text.ts";
import { emitExpr, emitRaw } from "./expressions.ts";
import { declaredType, isOptional } from "./value-state.ts";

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
  const t = ts.isIdentifier(skipParens(e)) && !isOptional(cx, e) ? typeOf(cx, e) : declaredType(cx, e);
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
