// learn/01: the three things TypeScript hands us. Run: node learn/experiments/01-pipeline.ts examples/tour.ts
import ts from "typescript";
import path from "node:path";
import { loadProgram } from "../../src/compiler/program.ts";

const { program, checker, sourceFile, diagnostics } = loadProgram(path.resolve(process.argv[2]));
console.log("files in the program:", program.getSourceFiles().map((f) => path.basename(f.fileName)));
console.log("TypeScript errors:", diagnostics.length);
for (const s of sourceFile!.statements) {
  const name = ts.isVariableStatement(s) ? s.declarationList.declarations[0].name : (s as ts.DeclarationStatement).name;
  const type = name ? checker.typeToString(checker.getTypeAtLocation(name)) : "";
  console.log(ts.SyntaxKind[s.kind].padEnd(22), name ? name.getText(sourceFile) : "", type);
}
