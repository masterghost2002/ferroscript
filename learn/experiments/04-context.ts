// learn/04: what the surroundings expect, and which signature a call picked.
// Run: node learn/experiments/04-context.ts
import ts from "typescript";
import { fileURLToPath } from "node:url";
import { loadProgram } from "../../src/compiler/program.ts";

const file = fileURLToPath(new URL("programs/marks.ts", import.meta.url));
const { checker, sourceFile } = loadProgram(file);
const show = (t: ts.Type | undefined) => (t ? checker.typeToString(t) : "(none)");

function visit(node: ts.Node): void {
  if (ts.isNumericLiteral(node) || ts.isStringLiteral(node) || ts.isObjectLiteralExpression(node)) {
    console.log(`${node.getText(sourceFile).padEnd(18)} its own type: ${show(checker.getTypeAtLocation(node)).padEnd(18)} expected here: ${show(checker.getContextualType(node))}`);
  }
  if (ts.isCallExpression(node)) {
    const signature = checker.getResolvedSignature(node)!;
    const params = signature.parameters.map((p) => `${p.name}: ${show(checker.getTypeOfSymbolAtLocation(p, node))}`);
    console.log(`call ${node.expression.getText(sourceFile)}(${params.join(", ")}) returns ${show(signature.getReturnType())}`);
  }
  ts.forEachChild(node, visit);
}
visit(sourceFile!);
