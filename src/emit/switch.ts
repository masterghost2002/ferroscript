/**
 * Printing `switch` as Rust's `match`.
 *
 *   switch (dir) { case "up": ...; break; case "down": ... }  → match dir { Dir::Up => { ... } Dir::Down => { ... } }
 *   switch (shape.kind) { case "circle": shape.radius ... }    → match &shape { Shape::Circle { radius: shape_radius } => ... }
 *   case 0: case 6: ...                                        → 0 | 6 => ...
 *
 * Differences we handle:
 * - `match` never falls through, so every non-empty case must end in break/return.
 *   Empty cases stacked on top of each other become one arm with `|`.
 * - `match` must cover every value. Without a `default`, we add `_ => {}` unless the cases
 *   already list every enum member.
 * - On a tagged union, the arm's pattern unpacks the variant's fields (see conditionals.ts).
 */
import ts from "typescript";
import type { Ctx } from "../compiler/context.ts";
import { fail } from "../compiler/diagnostics.ts";
import { numberKind } from "../types/number-kinds.ts";
import { isBorrowType, isTextType, literalEnumOf, rustMark, someFlag, typeParts, variantOf } from "../types/queries.ts";
import { contains, skipParens } from "../util/ast.ts";
import { pascal } from "../util/names.ts";
import { rustString } from "../util/rust-text.ts";
import { matchSubject, variantPattern, withNarrowing } from "./conditionals.ts";
import { emitExpr, emitRaw } from "./expressions.ts";
import { lineMarker } from "./layout.ts";
import { inLoop } from "./loops.ts";
import { emitStatement, endsFlow } from "./statements.ts";
import { declaredType, isBorrowedText } from "./value-state.ts";

interface Arm {
  labels: ts.CaseOrDefaultClause[];
  body: readonly ts.Statement[];
  /** The clause holding the body, for line numbers and errors. */
  clause: ts.CaseOrDefaultClause;
}

export function emitSwitch(cx: Ctx, n: ts.SwitchStatement): string {
  const subject = skipParens(n.expression);
  const clauses = n.caseBlock.clauses;

  // Group empty cases with the next case that has a body: `case 0: case 6: ...`
  const arms: Arm[] = [];
  let pending: ts.CaseOrDefaultClause[] = [];
  for (const clause of clauses) {
    pending.push(clause);
    if (clause.statements.length || clause === clauses[clauses.length - 1]) {
      arms.push({ labels: pending, body: clause.statements, clause });
      pending = [];
    }
  }

  // What are we matching on?
  const someVariant = ts.isPropertyAccessExpression(subject) ? variantOf(cx, declaredType(cx, subject.expression)) : null;
  const onTag = !!someVariant && ts.isPropertyAccessExpression(subject) && someVariant.owner.tag === subject.name.text;
  const subjectType = declaredType(cx, subject);
  const literalEnum = literalEnumOf(cx, subjectType);
  const onText = !literalEnum && isTextType(cx, subjectType) && rustMark(cx, subjectType) !== "char";

  const printedArms = arms.map((arm, i) => {
    let body = [...arm.body];
    if (body.length === 1 && ts.isBlock(body[0])) body = [...body[0].statements]; // case 1: { ... }
    const last = body[body.length - 1];
    if (last && ts.isBreakStatement(last) && !last.label) {
      body.pop(); // match arms end on their own
    } else if (i < arms.length - 1 && !(last && (endsFlow(last) || contains(last, ts.isReturnStatement)))) {
      fail(arm.clause, "Every case needs a break or return. Rust never falls through.");
    }
    const run = () => inLoop(cx, "switch", () => body.map((s) => emitStatement(cx, s)).join(""));

    if (arm.labels.some(ts.isDefaultClause)) return `_ => {\n${run()}}\n`;
    const cases = arm.labels as ts.CaseClause[];

    if (onTag) {
      const owner = someVariant!.owner;
      const variants = cases.map((c) => owner.variants.find((v) => v.value === (skipParens(c.expression) as ts.StringLiteral).text)!);
      if (variants.length > 1) {
        const patterns = variants.map((v) => `${owner.name}::${v.rust}${v.fields.length ? " { .. }" : ""}`);
        return `${patterns.join(" | ")} => {\n${run()}}\n`;
      }
      const pattern = variantPattern(cx, (subject as ts.PropertyAccessExpression).expression, variants[0], arm.clause);
      return `${lineMarker(cx, arm.clause)}${pattern.text} => {\n${withNarrowing(cx, pattern.key, pattern.fields, run)}}\n`;
    }

    const patterns = cases.map((c) => {
      const value = skipParens(c.expression);
      if (literalEnum) return `${literalEnum.name}::${pascal((value as ts.StringLiteral).text)}`;
      if (onText) return rustString((value as ts.StringLiteral).text);
      if (rustMark(cx, subjectType) === "char") return emitExpr(cx, value, "char");
      return emitExpr(cx, value, numberKind(cx, subject));
    });
    return `${lineMarker(cx, arm.clause)}${patterns.join(" | ")} => {\n${run()}}\n`;
  });

  const coversAll =
    clauses.some(ts.isDefaultClause) ||
    (onTag ? someVariant!.owner.variants.length === clauses.length : literalEnum ? literalEnum.literals.length === clauses.length : false) ||
    (someFlag(cx, subjectType, ts.TypeFlags.EnumLike) && typeParts(subjectType).length === clauses.length);

  let matched: string;
  if (onTag) matched = matchSubject(cx, (subject as ts.PropertyAccessExpression).expression, n.caseBlock);
  else if (onText) {
    // match needs a &str to compare against string literals
    const alreadyStr = (isBorrowedText(cx, subject) && isBorrowType(cx, subjectType)) || rustMark(cx, subjectType) === "str";
    matched = alreadyStr ? emitRaw(cx, subject) : `${emitRaw(cx, subject)}.as_str()`;
  } else matched = emitExpr(cx, subject);
  return `match ${matched} {\n${printedArms.join("")}${coversAll ? "" : "_ => {}\n"}}`;
}
