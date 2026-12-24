// learn/02: print the tree of one line. Run: node learn/experiments/02-syntax-trees.ts "const total = price * 2;"
import ts from "typescript";

const text = process.argv[2] ?? "const total = price * 2;";
// setParentNodes = true fills in node.parent, like a full Program does.
const file = ts.createSourceFile("x.ts", text, ts.ScriptTarget.Latest, true);

function show(node: ts.Node, depth: number): void {
  const where = `pos ${node.pos}, start ${node.getStart(file)}, end ${node.end}`;
  console.log("  ".repeat(depth) + ts.SyntaxKind[node.kind], JSON.stringify(node.getText(file)), `(${where})`);
  ts.forEachChild(node, (child) => show(child, depth + 1));
}
show(file, 0);
