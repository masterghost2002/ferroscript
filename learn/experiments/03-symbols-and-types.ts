// learn/03: types, flags and the prelude's marks. Run: node learn/experiments/03-symbols-and-types.ts
import ts from "typescript";
import { fileURLToPath } from "node:url";
import { loadProgram } from "../../src/compiler/program.ts";

const file = fileURLToPath(new URL("programs/marks.ts", import.meta.url));
const { checker, sourceFile } = loadProgram(file);
for (const s of sourceFile!.statements) {
  if (!ts.isVariableStatement(s)) continue;
  const d = s.declarationList.declarations[0];
  const symbol = checker.getSymbolAtLocation(d.name)!;
  const type = checker.getTypeOfSymbol(symbol); // the declared type, not narrowed
  const parts = type.isUnion() || type.isIntersection() ? type.types : [type];
  const mark = checker.getPropertyOfType(checker.getNonNullableType(type), "__rs");
  console.log(
    symbol.name.padEnd(6),
    checker.typeToString(type).padEnd(28),
    "flags:", parts.map((p) => ts.TypeFlags[p.flags] ?? p.flags).join(" + ").padEnd(28),
    "__rs:", mark ? checker.typeToString(checker.getTypeOfSymbol(mark)) : "-",
  );
}
