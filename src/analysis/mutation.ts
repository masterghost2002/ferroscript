/**
 * Pass 2: find out what gets changed, so we know where Rust needs `mut`.
 *
 * In Rust everything is read-only unless declared otherwise:
 *   let mut count = 0;          // the variable can be changed
 *   fn rename(&mut self, ...)   // the method can change the object
 * TypeScript has no such marks, so we work them out from how the code is used.
 *
 * A change can spread. If `rename()` changes `this`, then calling `user.rename()` changes `user`,
 * and if `user` is a loop item, the list being looped over changes too. One walk over the
 * file can't see all of that, so we repeat the walk until nothing new is found. Compilers call
 * this a fixed point: run the rules again and again until the result stops growing. It always
 * stops, because the sets only ever grow and there are only so many names in a file.
 */
import ts from "typescript";
import type { Ctx } from "../compiler/context.ts";
import { isDisposeMethod } from "./declarations.ts";
import { MUTATING_METHODS } from "../types/prelude.ts";
import { declarationOf, hasMarker, isPlainValue, isUserDeclaration, symbolOf, typeOf } from "../types/queries.ts";
import { enclosingFunction, isAssignment, isIncrementOrDecrement, isStatic, nameText, rootOf, walk } from "../util/ast.ts";

/** Fills `cx.mutated` (variables needing `let mut`) and `cx.mutatingMethods` (`&mut self`). */
export function analyzeMutation(cx: Ctx): void {
  const instanceMethods: (ts.MethodDeclaration | ts.MethodSignature)[] = [];
  for (const file of cx.files) walk(file, (n) => {
    if ((ts.isMethodDeclaration(n) || ts.isMethodSignature(n)) && !isStatic(n)) instanceMethods.push(n);
    if (isDisposeMethod(n)) cx.mutatingMethods.add(n); // Rust's Drop::drop always takes &mut self
  });

  const size = () => cx.mutated.size + cx.mutatingMethods.size;
  for (let before = -1; before !== size(); ) {
    before = size();
    for (const file of cx.files) walk(file, (n) => findChanges(cx, n));
    shareAcrossImplementations(cx, instanceMethods);
  }
}

/** Look at one node and mark whatever it changes. */
function findChanges(cx: Ctx, n: ts.Node): void {
  if (isAssignment(n)) markChanged(cx, n.left); // x = 1, x.y += 2
  if (isIncrementOrDecrement(n)) markChanged(cx, n.operand); // x++
  if (!ts.isCallExpression(n)) return;

  // obj.method(): changes `obj` if the method changes `this`, or if it's a built-in like push().
  if (ts.isPropertyAccessExpression(n.expression)) {
    const method = declarationOf(cx, n.expression.name);
    const receiver = n.expression.expression;
    const changesReceiver = isUserDeclaration(cx, method)
      ? cx.mutatingMethods.has(method)
      : MUTATING_METHODS.has(n.expression.name.text) && !hasMarker(cx, typeOf(cx, receiver), "borrow");
    if (changesReceiver) markChanged(cx, receiver);
  }

  // mut(x) asks for a mutable borrow explicitly.
  if (ts.isIdentifier(n.expression) && n.expression.text === "mut") {
    markChanged(cx, n.arguments[0]);
    return;
  }

  // f(x) where the parameter is `Mut<T>`: the call borrows x mutably.
  const signature = cx.checker.getResolvedSignature(n);
  n.arguments.forEach((arg, i) => {
    const param = signature?.parameters[i];
    if (
      param &&
      hasMarker(cx, cx.checker.getTypeOfSymbolAtLocation(param, n), "__mut") &&
      !hasMarker(cx, typeOf(cx, arg), "__mut")
    ) {
      markChanged(cx, arg);
    }
  });
}

/** `expression` gets changed: mark the variable (or the method, for `this.x`) at its root. */
function markChanged(cx: Ctx, expression: ts.Expression): void {
  const root = rootOf(expression);
  if (root.kind === ts.SyntaxKind.ThisKeyword) {
    const method = enclosingFunction(root);
    if (method) cx.mutatingMethods.add(method);
    return;
  }
  if (!ts.isIdentifier(root)) return;

  const symbol = symbolOf(cx, root);
  if (!symbol || cx.mutated.has(symbol)) return;
  cx.mutated.add(symbol);

  // Changing a loop item `for (const p of points) p.x += 1` changes the list too.
  const decl = symbol.valueDeclaration;
  const loop = decl && ts.isVariableDeclaration(decl) && ts.isForOfStatement(decl.parent.parent) ? decl.parent.parent : null;
  if (loop && decl && !isPlainValue(cx, typeOf(cx, decl))) markChanged(cx, loop.expression);

  // Changing a variable captured by a closure makes the closure itself need `let mut`
  // (in Rust, calling an FnMut closure changes the closure's own captured state).
  for (let p: ts.Node | undefined = root.parent; p && decl && p !== decl.parent; p = p.parent) {
    const declaredInside = decl.pos >= p.pos && decl.end <= p.end;
    if (ts.isArrowFunction(p) && !declaredInside && ts.isVariableDeclaration(p.parent)) {
      const closure = symbolOf(cx, p.parent.name);
      if (closure) cx.mutated.add(closure);
    }
  }
}

/**
 * A trait method and its implementations must agree on `&self` vs `&mut self`.
 * If either side changes `this`, both become `&mut self`.
 */
function shareAcrossImplementations(cx: Ctx, methods: (ts.MethodDeclaration | ts.MethodSignature)[]): void {
  for (const method of methods) {
    const owner = method.parent;
    if (!ts.isClassLike(owner) && !ts.isInterfaceDeclaration(owner)) continue;
    for (const parent of parentDeclarations(cx, owner)) {
      for (const other of parent.members) {
        if (nameText(other.name) !== nameText(method.name)) continue;
        if (cx.mutatingMethods.has(method)) cx.mutatingMethods.add(other);
        if (cx.mutatingMethods.has(other)) cx.mutatingMethods.add(method);
      }
    }
  }
}

/** The user's classes and interfaces named after `extends` / `implements`. */
function parentDeclarations(
  cx: Ctx,
  node: ts.ClassLikeDeclaration | ts.InterfaceDeclaration,
): (ts.ClassLikeDeclaration | ts.InterfaceDeclaration)[] {
  return (node.heritageClauses ?? [])
    .flatMap((clause) => clause.types.map((t) => declarationOf(cx, t.expression)))
    .filter((d): d is ts.ClassLikeDeclaration | ts.InterfaceDeclaration => isUserDeclaration(cx, d))
    .filter((d) => ts.isClassLike(d) || ts.isInterfaceDeclaration(d));
}
