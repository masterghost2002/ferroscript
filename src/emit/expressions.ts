/**
 * Printing expressions: the main dispatcher.
 *
 * `emitExpr(cx, e, want?, slot?)` turns one TS expression into Rust text. It switches on
 * `e.kind` (a `ts.SyntaxKind`) and hands bigger cases to their own modules:
 *   operators.ts (a + b, a === b)   literals.ts ([...], { ... }, new X())
 *   calls.ts (f(x), obj.m(x))       format.ts (`template ${strings}`)
 *
 * The two optional hints flow down from coerce():
 * - `want`: the number kind expected here ("i32", "usize"...), so a literal `2` prints as
 *   `2` or `2.0`. It can also be "str" or "char" for text.
 * - `slot`: the full expected type, for literals whose Rust form depends on it.
 *
 * `emitRaw` prints a place (variable, field, call, index) without the automatic `*` that
 * `emitExpr` adds when reading a plain value through a borrow.
 */
import ts from "typescript";
import type { Ctx } from "../compiler/context.ts";
import { withScope } from "../compiler/context.ts";
import { fail } from "../compiler/diagnostics.ts";
import { numberKind, numberLiteral } from "../types/number-kinds.ts";
import {
  declarationOf, isArrayType, isBorrowType, isCopyType, isNullable, isNumberType, isPlainValue, isTextType,
  isTupleType, isUserDeclaration, literalEnumOf, rustMark, structDeclOf, symbolOf, typeOf, variantOf,
} from "../types/queries.ts";
import { isAssignment, nameText, skipParens, syntaxKindName } from "../util/ast.ts";
import { constName, pascal, snake } from "../util/names.ts";
import { rustChar, rustString } from "../util/rust-text.ts";
import { emitCall } from "./calls.ts";
import { tupleFieldIndex } from "./classes.ts";
import { coerce, optionReceiver, parenthesize, receiver, valueFor } from "./coerce.ts";
import { formatArgs } from "./format.ts";
import { emitArray, emitNew, emitObject } from "./literals.ts";
import { emitBinary, emitCondition } from "./operators.ts";
import { rustType } from "./rust-types.ts";
import { emitBody, emitStatementExpr } from "./statements.ts";
import { declaredType, expectedType, isBorrowed, isNarrowedOption, isOptional, narrowedField } from "./value-state.ts";

const K = ts.SyntaxKind;

/**
 * Print a place (or any expression) without reading through a borrow.
 * An Option that TypeScript proved non-null here is read with `.unwrap()` (see isNarrowedOption);
 * use emitPlace to get the Option itself.
 */
export function emitRaw(cx: Ctx, e: ts.Expression, want?: string | null, slot?: ts.Type): string {
  e = skipParens(e);
  const code = emitPlace(cx, e, want, slot);
  if (!isNarrowedOption(cx, e)) return code;
  return isCopyType(cx, declaredType(cx, e)) ? `${code}.unwrap()` : `${code}.as_ref().unwrap()`; // big values: read through a borrow
}

/** Print a place as it is in Rust: an Option stays an Option. */
export function emitPlace(cx: Ctx, e: ts.Expression, want?: string | null, slot?: ts.Type): string {
  e = skipParens(e);
  if (ts.isIdentifier(e)) {
    if (e.text === "undefined") return "None";
    const constant = cx.topConsts.get(symbolOf(cx, e)!);
    return constant ?? snake(e.text);
  }
  if (ts.isPropertyAccessExpression(e)) return emitProperty(cx, e);
  if (ts.isCallExpression(e)) return emitCall(cx, e, want);
  if (ts.isElementAccessExpression(e)) return emitIndex(cx, e);
  return emitExpr(cx, e, want, slot);
}

export function emitExpr(cx: Ctx, e: ts.Expression, want?: string | null, slot?: ts.Type): string {
  e = skipParens(e);
  switch (e.kind) {
    case K.NumericLiteral:
      return numberLiteral((e as ts.NumericLiteral).text, want || rustMark(cx, cx.checker.getContextualType(e)) || "f64");
    case K.StringLiteral:
    case K.NoSubstitutionTemplateLiteral:
      return textLiteral(cx, e as ts.StringLiteralLike, want, slot);
    case K.TrueKeyword: return "true";
    case K.FalseKeyword: return "false";
    case K.NullKeyword: return "None";
    case K.ThisKeyword: return "self";
    case K.TemplateExpression: return `format!(${formatArgs(cx, [e])})`;
    case K.TaggedTemplateExpression: return rawRustCode(cx, e as ts.TaggedTemplateExpression);
    case K.AwaitExpression: fail(e, "async/await isn't supported yet.");
    case K.NonNullExpression: return nonNullExpr(cx, (e as ts.NonNullExpression).expression);
    case K.AsExpression: return castExpr(cx, e as ts.AsExpression);
    case K.ArrowFunction: return emitArrow(cx, e as ts.ArrowFunction);
    case K.ConditionalExpression: {
      const c = e as ts.ConditionalExpression;
      return `if ${emitCondition(cx, c.condition)} { ${valueFor(cx, c.whenTrue)} } else { ${valueFor(cx, c.whenFalse)} }`;
    }
    case K.PrefixUnaryExpression: return prefixExpr(cx, e as ts.PrefixUnaryExpression, want);
    case K.PostfixUnaryExpression: fail(e, "Rust has no ++ or -- inside an expression. Put it on its own line.");
    case K.BinaryExpression: return emitBinary(cx, e as ts.BinaryExpression, want);
    case K.ArrayLiteralExpression: return emitArray(cx, e as ts.ArrayLiteralExpression, slot);
    case K.ObjectLiteralExpression: return emitObject(cx, e as ts.ObjectLiteralExpression, slot || cx.checker.getContextualType(e));
    case K.NewExpression: return emitNew(cx, e as ts.NewExpression);
    case K.Identifier:
    case K.PropertyAccessExpression:
    case K.CallExpression:
    case K.ElementAccessExpression:
      return placeExpr(cx, e, want);
  }
  fail(e, `This isn't supported yet: ${syntaxKindName(e.kind)}. You can write it in Rust with rust\`...\`.`);
}

/** A string literal is a `"..."` String, a `&str`, a `'c'` char, or an enum variant. */
function textLiteral(cx: Ctx, e: ts.StringLiteralLike, want: string | null | undefined, slot: ts.Type | undefined): string {
  const expected = slot || expectedType(cx, e);
  const literalEnum = expected && literalEnumOf(cx, expected);
  if (literalEnum) return `${literalEnum.name}::${pascal(e.text)}`; // "up" → Dir::Up
  if (want === "char" || rustMark(cx, expected) === "char") return rustChar(e.text);
  return rustString(e.text) + (want === "str" ? "" : ".to_string()");
}

/** `x!` → `x.unwrap()` while x is an Option; a value already unpacked by a pattern stays as it is. */
function nonNullExpr(cx: Ctx, x: ts.Expression): string {
  return isOptional(cx, x) || isNarrowedOption(cx, x) ? `${emitPlace(cx, x)}.unwrap()` : emitRaw(cx, x);
}

/** `x as i32` is a Rust number cast. Any other `as` just changes the type TS sees. */
function castExpr(cx: Ctx, e: ts.AsExpression): string {
  const target = typeOf(cx, e.type);
  if (!isNumberType(cx, target)) return coerce(cx, e.expression, target);
  const inner = skipParens(e.expression);
  const value = ts.isNumericLiteral(inner) ? inner.text : ts.isBinaryExpression(inner) ? `(${emitExpr(cx, inner)})` : emitExpr(cx, inner);
  return `(${value} as ${rustType(cx, e.type)})`;
}

/** `!x`, `~x`, `-x`, `+x`. */
function prefixExpr(cx: Ctx, e: ts.PrefixUnaryExpression, want: string | null | undefined): string {
  switch (e.operator) {
    case K.ExclamationToken: return "!" + parenthesize(e.operand, emitCondition(cx, e.operand));
    case K.TildeToken: return "!" + parenthesize(e.operand, emitExpr(cx, e.operand, want)); // Rust's bitwise not is `!`
    case K.MinusToken:
      return "-" + parenthesize(e.operand, emitExpr(cx, e.operand, want || rustMark(cx, cx.checker.getContextualType(e))));
    case K.PlusToken: return emitExpr(cx, e.operand, want);
  }
  fail(e, "Rust has no ++ or -- inside an expression. Put it on its own line.");
}

/** A variable, field, call or index used as a value. */
function placeExpr(cx: Ctx, e: ts.Expression, want: string | null | undefined): string {
  if ((ts.isIdentifier(e) || ts.isPropertyAccessExpression(e)) && isOptional(cx, e) && !isNullable(typeOf(cx, e))) {
    // TS narrowed it (after a check we couldn't turn into `if let`), but in Rust it's still an Option.
    const text = e.getText(cx.file);
    fail(e, `"${text}" may be empty. Rust needs a check on its own: if (${text} !== null) { ... } on a plain variable, or use ${text}! if you are sure.`);
  }
  const code = emitRaw(cx, e, want);
  return isBorrowed(cx, e) && isPlainValue(cx, declaredType(cx, e)) ? "*" + code : code; // read a number through &: *n
}

/** rust`...`: the user's own Rust, pasted as is. `${x}` inserts a TS expression. */
export function rawRustCode(cx: Ctx, e: ts.TaggedTemplateExpression): string {
  if (e.tag.getText(cx.file) !== "rust") fail(e, "Only rust`...` works here.");
  const t = e.template;
  if (ts.isNoSubstitutionTemplateLiteral(t)) return t.text;
  return t.head.text + t.templateSpans.map((s) => emitRaw(cx, s.expression) + s.literal.text).join("");
}

/** `(a, b) => a + b` → `|a, b| a + b`. */
export function emitArrow(cx: Ctx, e: ts.ArrowFunction): string {
  const params = e.parameters.map((p) => {
    const symbol = symbolOf(cx, p.name);
    const needsMut =
      !!symbol && cx.mutated.has(symbol) && !isBorrowType(cx, typeOf(cx, p)) && !cx.borrowedVars.has(symbol);
    return (needsMut ? "mut " : "") + emitPattern(cx, p.name) + (p.type ? ": " + rustType(cx, p.type) : "");
  });
  const head = `|${params.join(", ")}|`;
  return withScope(cx, { ...cx.scope, fn: e, loops: [] }, () => {
    if (ts.isBlock(e.body)) {
      const returns = e.type && e.type.kind !== K.VoidKeyword ? `-> ${rustType(cx, e.type)} ` : "";
      return `${head} ${returns}{\n${emitBody(cx, e.body)}}`;
    }
    // Expression body: work out its type from the annotation, or from what the caller expects.
    const expected = cx.checker.getContextualType(e);
    const expectedSignature = expected && cx.checker.getSignaturesOfType(cx.checker.getNonNullableType(expected), ts.SignatureKind.Call)[0];
    const returnType = e.type ? typeOf(cx, e.type) : expectedSignature && cx.checker.getReturnTypeOfSignature(expectedSignature);
    const returnsNothing = returnType && returnType.flags & ts.TypeFlags.Void;
    const body = isAssignment(e.body) || returnsNothing ? `{ ${emitStatementExpr(cx, e.body)}; }` : coerce(cx, e.body, returnType);
    return `${head} ${e.type && !body.startsWith("{") ? `-> ${rustType(cx, e.type)} { ${body} }` : body}`;
  });
}

/**
 * A name being declared: `x`, `[a, b]` → `(a, b)`, `{ name, age }` → `User { name, age, .. }`.
 * In Rust, unpacking a struct needs the struct's name.
 */
export function emitPattern(cx: Ctx, n: ts.BindingName): string {
  if (ts.isIdentifier(n)) return snake(n.text);
  if (ts.isArrayBindingPattern(n)) {
    const items = n.elements.map((x) => {
      if (ts.isOmittedExpression(x)) return "_";
      const symbol = symbolOf(cx, x.name);
      return (symbol && cx.mutated.has(symbol) ? "mut " : "") + emitPattern(cx, x.name);
    });
    return `(${items.join(", ")})`;
  }
  const struct = structDeclOf(cx, typeOf(cx, n));
  if (!struct) fail(n, "Can't unpack this type.");
  const fields = n.elements.map((x) => {
    const field = nameText(x.propertyName ?? x.name);
    return x.propertyName ? `${snake(field)}: ${emitPattern(cx, x.name)}` : snake(field);
  });
  return `${nameText(struct.name)} { ${fields.join(", ")}, .. }`;
}

/** `obj.field`, plus the special cases: enum members, Math constants, statics, `?.`, getters, `.length`. */
export function emitProperty(cx: Ctx, e: ts.PropertyAccessExpression): string {
  const obj = skipParens(e.expression);
  const name = e.name.text;
  const objType = declaredType(cx, obj);

  if (ts.isIdentifier(obj)) {
    if (cx.decls.plainEnums.has(obj.text)) return `${obj.text}::${name}`; // Color.Red → Color::Red
    if (obj.text === "Math") return `std::f64::consts::${name}`; // Math.PI → std::f64::consts::PI
    const decl = declarationOf(cx, obj);
    if (isUserDeclaration(cx, decl) && ts.isClassDeclaration(decl)) return `${obj.text}::${constName(name)}`; // static field
  }
  const decl = declarationOf(cx, e.name);
  const field = tupleFieldIndex(decl) ?? snake(name); // `@Tuple` fields are numbered: self.0
  if (e.questionDotToken) {
    // user?.name → user.as_ref().map(|it| it.name.clone())
    const fieldIsOptional = isNullable(cx.checker.getTypeOfSymbol(symbolOf(cx, e.name)!));
    return `${optionReceiver(cx, obj)}.as_ref().${fieldIsOptional ? "and_then" : "map"}(|it| it.${field}.clone())`;
  }
  const binding = narrowedField(cx, e);
  if (binding) return binding; // unpacked by a surrounding `if let` / `match`
  if (isOptional(cx, obj)) {
    const text = obj.getText(cx.file);
    fail(obj, `"${text}" may be empty. Check it first with if (${text} !== null), or use ?. or !`);
  }
  if (obj.kind === K.ThisKeyword && cx.scope.ctor?.has(name)) return snake(name); // a local in the constructor

  if (!isUserDeclaration(cx, decl)) {
    if (name === "length") return isTextType(cx, objType) ? `${receiver(cx, obj)}.chars().count()` : `${receiver(cx, obj)}.len()`;
    if (name === "size") return `${receiver(cx, obj)}.len()`;
  }
  if (decl && ts.isGetAccessor(decl)) return `${receiver(cx, obj)}.${snake(name)}()`;

  const variant = variantOf(cx, objType);
  if (variant) {
    const text = obj.getText(cx.file);
    const tag = variant.owner.tag;
    fail(e, name === tag ? `Use switch (${text}.${name}) or === to look at "${name}".` : `Check ${text}.${tag} with a switch or if before reading "${name}".`);
  }
  return `${receiver(cx, obj)}.${field}`;
}

/** `xs[i]` → `xs[i as usize]`; `pair[0]` on a tuple → `pair.0`. */
export function emitIndex(cx: Ctx, e: ts.ElementAccessExpression): string {
  const obj = e.expression;
  const index = skipParens(e.argumentExpression);
  const t = typeOf(cx, obj);
  if (isTupleType(cx, t)) {
    if (!ts.isNumericLiteral(index)) fail(index, "A tuple needs a fixed number here.");
    return `${receiver(cx, obj)}.${index.text}`;
  }
  if (!isArrayType(cx, t)) fail(e, "Only arrays can use [ ]. For maps use .get(key).");
  const kind = numberKind(cx, index);
  return `${receiver(cx, obj)}[${kind === "usize" || kind === null ? emitExpr(cx, index, "usize") : `(${emitExpr(cx, index)}) as usize`}]`;
}
