/**
 * Printing classes.
 *
 * Rust has no classes. A class becomes:
 *   - a struct with the fields,
 *   - an `impl` block with a `new()` function (the constructor) and the methods,
 *   - an `impl Trait for Struct` block for each interface it implements,
 *   - an `impl Display` if it has a toString(), so it prints with `{}`,
 *   - an `impl Add` (or Sub, Mul...) for an `add()` method used as `a + b` (types/operator-methods.ts),
 *   - and an `impl Drop` if it has a `[Symbol.dispose]()`, so Rust runs it when the value goes away.
 *     Rust drops values at the end of their block, newest first, which is what `using` does; so
 *     `using x = ...` is a plain `let`.
 * An abstract class becomes a trait. Rust has no inheritance between structs, so
 * `extends` only works with an interface or abstract class.
 *
 * Decorators are Rust attributes: `@Tuple` makes a tuple struct (`struct Inches(pub i32)`, fields
 * read as `.0`), and `@Derive(Copy)` adds derives (see derives.ts).
 *
 * The constructor is the trickiest part. Rust builds a struct in one go
 * (`Self { a, b }`), while a TS constructor assigns `this.a = ...` step by step. So inside the
 * constructor each `this.field` is a local variable, and `Self { ... }` comes at the end.
 */
import ts from "typescript";
import type { Ctx } from "../compiler/context.ts";
import { decoratorsOf, isDisposeMethod, isTupleStruct } from "../analysis/declarations.ts";
import { withScope } from "../compiler/context.ts";
import { fail } from "../compiler/diagnostics.ts";
import { operatorCall, type OperatorCall } from "../types/operator-methods.ts";
import { isNumberType, rustMark, symbolOf, typeOf } from "../types/queries.ts";
import { isAssignment, isStatic, nameText, skipParens, walk } from "../util/ast.ts";
import { constName, snake } from "../util/names.ts";
import { rustString } from "../util/rust-text.ts";
import { coerce } from "./coerce.ts";
import { deriveAttribute } from "./derives.ts";
import { emitExpr } from "./expressions.ts";
import { emitFunction, returnType } from "./functions.ts";
import { lineMarker } from "./layout.ts";
import { constType, fieldType, genericParams, holdsBorrow, rustType, typeFromValue, withLifetime } from "./rust-types.ts";
import { emitStatement } from "./statements.ts";
import { emitStruct } from "./type-decls.ts";

/** A class field: a property, or a constructor parameter with `public`/`private` in front. */
export type ClassField = ts.PropertyDeclaration | ts.ParameterDeclaration;

/** The instance fields, constructor parameter properties first. */
export function classFields(n: ts.ClassDeclaration): ClassField[] {
  const ctor = n.members.find(ts.isConstructorDeclaration);
  const parameterProperties = ctor ? ctor.parameters.filter((p) => ts.isParameterPropertyDeclaration(p, ctor)) : [];
  const properties = n.members.filter((m): m is ts.PropertyDeclaration => ts.isPropertyDeclaration(m) && !isStatic(m));
  return [...parameterProperties, ...properties];
}

/** In a `@Tuple` class, a field's position (`.0`, `.1`); undefined for any other field. */
export function tupleFieldIndex(decl: ts.Node | undefined): number | undefined {
  if (!decl || !(ts.isPropertyDeclaration(decl) || ts.isParameter(decl))) return undefined;
  const owner = ts.isParameter(decl) ? decl.parent.parent : decl.parent; // a parameter property sits in the constructor
  if (!owner || !ts.isClassDeclaration(owner) || !isTupleStruct(owner)) return undefined;
  const index = classFields(owner).indexOf(decl);
  return index >= 0 ? index : undefined;
}

/** Only our own decorators mean something in Rust, and only on the class itself. */
function checkDecorators(n: ts.ClassDeclaration): void {
  for (const d of decoratorsOf(n)) {
    if (d.name !== "Tuple" && d.name !== "Derive") fail(d.decorator, `@${d.name} isn't supported. Ferroscript knows @Tuple and @Derive(...).`);
  }
  for (const member of n.members) {
    for (const d of decoratorsOf(member)) fail(d.decorator, "Decorators only work on a class, not on its members.");
  }
}

export function emitClass(cx: Ctx, n: ts.ClassDeclaration): string {
  checkDecorators(n);
  const at = lineMarker(cx, n);
  const name = nameText(n.name);
  const generics = genericParams(cx, n);
  const genericNames = genericParams(cx, n, true);
  const parents = (n.heritageClauses ?? []).flatMap((h) => h.types);

  if (cx.decls.traits.has(name)) {
    // abstract class → trait
    if (n.members.some((m) => !ts.isMethodDeclaration(m))) fail(n, "An abstract class becomes a Rust trait, so it can only have methods.");
    const methods = n.members.map((m) => emitFunction(cx, m as ts.MethodDeclaration, { self: !isStatic(m), pub: false }));
    return `${at}pub trait ${name}${generics} {\n${methods.join("")}}\n\n`;
  }

  const fields = classFields(n);
  const ctor = n.members.find(ts.isConstructorDeclaration);
  const dispose = n.members.find(isDisposeMethod);
  const methods = n.members.filter(
    (m): m is ts.MethodDeclaration | ts.GetAccessorDeclaration => (ts.isMethodDeclaration(m) || ts.isGetAccessor(m)) && m !== dispose,
  );
  if (n.members.some(ts.isSetAccessor)) fail(n, "Setters aren't supported. Use a normal method.");

  // `implements Greeter` → which methods belong in `impl Greeter for Person`
  const impls = parents.map((h) => {
    const traitName = h.expression.getText();
    const trait = cx.decls.traits.get(traitName);
    if (!trait) fail(h, `Rust has no class inheritance. Make "${traitName}" an interface or abstract class, or keep it as a field.`);
    const traitMethods = (trait.members as readonly ts.Node[]).map((m) => nameText((m as ts.NamedDeclaration).name));
    return { heritage: h, traitMethods };
  });
  const inTrait = (m: ts.MethodDeclaration | ts.GetAccessorDeclaration) => impls.some((i) => i.traitMethods.includes(nameText(m.name)));

  let out = emitStruct(cx, n, fields) + `${at}impl${generics} ${name}${genericNames} {\n`;
  for (const f of n.members.filter((m): m is ts.PropertyDeclaration => ts.isPropertyDeclaration(m) && isStatic(m))) {
    out += `${lineMarker(cx, f)}pub const ${constName(nameText(f.name))}: ${constType(cx, f)} = ${constValue(cx, f)};\n`;
  }
  out += emitConstructor(cx, n, ctor, fields);
  for (const m of methods) if (!inTrait(m)) out += emitFunction(cx, m, { self: !isStatic(m) });
  out += "}\n\n";

  for (const i of impls) {
    const own = methods.filter((m) => i.traitMethods.includes(nameText(m.name))).map((m) => emitFunction(cx, m, { self: true, pub: false }));
    out += `${lineMarker(cx, i.heritage)}impl${generics} ${i.heritage.getText()} for ${name}${genericNames} {\n${own.join("")}}\n\n`;
  }
  if (methods.some((m) => nameText(m.name) === "toString")) {
    out +=
      `${at}impl${generics} std::fmt::Display for ${name}${genericNames} {\n` +
      `fn fmt(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result { f.write_str(&${name}::to_string(self)) }\n}\n\n`;
  }
  for (const m of methods) out += emitOperatorImpl(cx, n, m);
  if (dispose) {
    out += `${lineMarker(cx, dispose)}impl${generics} Drop for ${name}${genericNames} {\n${emitFunction(cx, dispose, { self: true, pub: false, name: "drop" })}}\n\n`;
  }
  return out;
}

/**
 * `impl std::ops::Add<Rhs> for Name`, when the program writes `a + b` with this `add()` method.
 * It hands over to the normal method, which stays callable as `a.add(b)`. A method named
 * `add` that no operator uses (say, a cart's `add(item)`) stays only a method.
 */
function emitOperatorImpl(cx: Ctx, n: ts.ClassDeclaration, m: ts.MethodDeclaration | ts.GetAccessorDeclaration): string {
  const call = ts.isMethodDeclaration(m) && findOperatorUse(cx, m);
  if (!call) return "";
  const name = nameText(n.name);
  const method = nameText(m.name);
  const rhs = rustType(cx, m.parameters[0].type, "param");
  const output = returnType(cx, m);
  return (
    `${lineMarker(cx, m)}impl${genericParams(cx, n)} std::ops::${call.trait}<${rhs}> for ${name}${genericParams(cx, n, true)} {\n` +
    `type Output = ${output};\n` +
    `fn ${method}(self, rhs: ${rhs}) -> ${output} {\n${name}::${method}(&self, rhs)\n}\n}\n\n`
  );
}

/** The first `a + b` (or `-`, `*`...) in the file that calls `method`. */
function findOperatorUse(cx: Ctx, method: ts.MethodDeclaration): OperatorCall | undefined {
  let found: OperatorCall | undefined;
  for (const file of cx.files) walk(file, (x) => {
    const call = !found && ts.isBinaryExpression(x) ? operatorCall(cx.checker, x) : undefined;
    if (call?.method === method) found = call;
  });
  return found;
}

/** The constructor as `pub fn new(...) -> Self`. */
function emitConstructor(cx: Ctx, n: ts.ClassDeclaration, ctor: ts.ConstructorDeclaration | undefined, fields: ClassField[]): string {
  const ready = new Set<string>(); // fields that already have a local variable
  return withScope(cx, { fn: ctor ?? null, ownThis: false, ctor: ready, loops: [], narrow: new Map() }, () => {
    let body = "";
    const params: string[] = [];

    for (const p of ctor?.parameters ?? []) {
      const name = snake(nameText(p.name));
      if (p.initializer) {
        params.push(`${name}: Option<${p.type ? rustType(cx, p.type) : typeFromValue(cx, p.initializer)}>`);
      } else {
        const symbol = symbolOf(cx, p.name);
        const mut = symbol && cx.mutated.has(symbol) ? "mut " : "";
        const type = p.questionToken ? `Option<${rustType(cx, p.type)}>` : rustType(cx, p.type, "param");
        // A borrow the struct keeps must live as long as the struct: `value: &'a i32`.
        params.push(`${mut}${name}: ${holdsBorrow(cx, n) ? withLifetime(type) : type}`);
      }
      if (p.initializer) body += `${lineMarker(cx, p)}let ${name} = ${name}.unwrap_or_else(|| ${coerce(cx, p.initializer, p.type && typeOf(cx, p.type))});\n`;
      if (ts.isParameterPropertyDeclaration(p, ctor!)) ready.add(nameText(p.name));
    }

    // `this.x = value`: the first time declares the local `x`, later times assign it.
    const assign = (field: ClassField, value: string, at: ts.Node) => {
      const fieldName = nameText(field.name);
      const local = snake(fieldName);
      if (ready.has(fieldName)) {
        body += `${lineMarker(cx, at)}${local} = ${value};\n`;
        return;
      }
      if (value !== local) body += `${lineMarker(cx, at)}let mut ${local}${field.type ? ": " + fieldType(cx, field) : ""} = ${value};\n`;
      ready.add(fieldName);
    };

    // Fields with an initial value (`count: i32 = 0`) come first, as in JavaScript.
    for (const f of fields) {
      if (!f.initializer || ts.isParameter(f)) continue;
      const t = typeOf(cx, f);
      assign(f, f.type ? coerce(cx, f.initializer, t) : isNumberType(cx, t) ? emitExpr(cx, f.initializer) : coerce(cx, f.initializer, t), f);
    }

    for (const s of ctor?.body?.statements ?? []) {
      const e = ts.isExpressionStatement(s) ? skipParens(s.expression) : undefined;
      if (e && ts.isCallExpression(e) && e.expression.kind === ts.SyntaxKind.SuperKeyword) continue; // super() has no meaning here
      const isFieldAssignment =
        e && isAssignment(e) && e.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
        ts.isPropertyAccessExpression(e.left) && e.left.expression.kind === ts.SyntaxKind.ThisKeyword;
      if (isFieldAssignment) {
        const left = e.left as ts.PropertyAccessExpression;
        const field = fields.find((q) => nameText(q.name) === left.name.text)!;
        assign(field, coerce(cx, e.right, cx.checker.getTypeOfSymbol(symbolOf(cx, left.name)!)), s);
      } else {
        body += emitStatement(cx, s);
      }
    }
    for (const f of fields) if (f.questionToken && !ready.has(nameText(f.name))) body += `let ${snake(nameText(f.name))} = None;\n`;

    const names = fields.map((f) => snake(nameText(f.name)));
    const build = isTupleStruct(n) ? `Self(${names.join(", ")})` : `Self { ${names.join(", ")} }`;
    return `${lineMarker(cx, ctor ?? n)}pub fn new(${params.join(", ")}) -> Self {\n${body}${build}\n}\n\n`;
  });
}

/** The value of a Rust `const`. Text stays a `&'static str` literal. */
export function constValue(cx: Ctx, d: ts.VariableDeclaration | ts.PropertyDeclaration): string {
  const init = skipParens(d.initializer!);
  if (ts.isStringLiteralLike(init)) return rustString(init.text);
  return emitExpr(cx, init, d.type ? rustMark(cx, typeOf(cx, d.type)) : undefined);
}
