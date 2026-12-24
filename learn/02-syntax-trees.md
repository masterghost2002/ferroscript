# 2. Syntax trees

Everything Ferroscript prints starts from TypeScript's syntax tree. This module is about reading that tree: what a node is, how to tell kinds apart, how to walk it, and how to find where a node sits in the file.

## The idea

The parser turns text into a tree of `ts.Node` objects. `const total = price * 2;` becomes:

```
SourceFile
  VariableStatement            const total = price * 2;
    VariableDeclarationList
      VariableDeclaration      total = price * 2
        Identifier             total
        BinaryExpression       price * 2
          Identifier           price
          AsteriskToken        *
          NumericLiteral       2
  EndOfFileToken
```

Every node has a `kind`, a number from the `ts.SyntaxKind` enum. The emitter is mostly one big question: "what kind is this node, and what Rust does that kind become?"

## Telling kinds apart: type guards

You almost never compare `kind` numbers yourself. TypeScript ships a type guard per kind: `ts.isIdentifier`, `ts.isBinaryExpression`, `ts.isCallExpression`... They check the kind and narrow the TS type, so the fields of that node become available:

```ts
while (ts.isParenthesizedExpression(node) || ts.isSatisfiesExpression(node)) node = node.expression;
```
`src/util/ast.ts:33`. That's `skipParens`: `(x)` and `x satisfies T` mean the same value as `x`, so nearly every helper strips them first.

Sometimes a range check is easier than a guard. The assignment operators (`=`, `+=`, `??=`...) have neighbouring numbers in `SyntaxKind`, with markers at both ends (`src/util/ast.ts:50`):

```ts
ts.isBinaryExpression(node) &&
node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
node.operatorToken.kind <= ts.SyntaxKind.LastAssignment
```

Those markers explain an oddity. `FirstAssignment` is just another name for `EqualsToken`. When you print a kind with `ts.SyntaxKind[kind]`, JavaScript's reverse lookup gives the *last* name defined for that number. So a `VariableStatement` prints as `FirstStatement`, and a `NumericLiteral` as `FirstLiteralToken`. You'll see this in the experiment.

## Walking the tree

`ts.forEachChild(node, fn)` calls `fn` on each **direct** child only. To visit everything you recurse yourself. Ours is four lines (`src/util/ast.ts:14`):

```ts
export function walk(node: ts.Node, visit: (node: ts.Node) => void): void {
  visit(node);
  ts.forEachChild(node, (child) => walk(child, visit));
}
```

`contains(node, test)` builds on it: "is there an assignment to `x` anywhere in this loop body?" The analysis passes (module 5) are mostly `walk` calls.

Going up is easier: every node has `parent`. It's set because we parse through a full Program. A bare `ts.createSourceFile` only sets it if you pass `setParentNodes = true`. Code like "is this loop labelled?" reads `n.parent` (`ts.isLabeledStatement(n.parent)` in `src/emit/loops.ts`).

## Positions: pos, getStart, end, getText

A node knows where it is, in characters from the start of the file:

- `node.pos`: where the node starts, **including** the whitespace and comments in front of it (the "trivia").
- `node.getStart(sourceFile)`: where the real text starts, after the trivia.
- `node.end`: one past the last character.
- `node.getText(sourceFile)`: the source text from `getStart` to `end`.

The `sourceFile` argument is only a shortcut: offsets mean nothing without the file they count in. Pass the wrong file and you get a slice of the wrong text, with no error. Leave it out and the node walks up its parents to `node.getSourceFile()`. Ferroscript leaves it out, because once a program has several files (chapter 10 of the book), printing one file often reads declarations from another.

Error messages need the real start, so we use `getStart` and turn the offset into a line and column in the node's own file (`src/compiler/context.ts:103`):

```ts
const file = typeof at === "number" ? cx.file : at.getSourceFile();
const offset = typeof at === "number" ? at : at.getStart(file);
const p = file.getLineAndCharacterOfPosition(offset);
```

TypeScript counts lines and columns from 0; editors and our messages count from 1.

## Experiment

```
node learn/experiments/02-syntax-trees.ts "const total = price * 2;"
```

It prints every node with its kind, its text, and `pos` / `start` / `end`. Look at `Identifier "price"`: `pos 13` but `start 14`. Position 13 is the space after `=`. Try a few lines of your own: `a?.b!`, `x ?? 0`, `` `hi ${name}` ``, a `switch`. Every shape the emitter handles is one of these trees.

## Exercises

1. **Solved: friendly kind names in errors.** `debugger;` used to give *This isn't supported yet: LastStatement.* because `ts.SyntaxKind[kind]` returns the *last* name for a number, and markers like `LastStatement` share numbers with real kinds. Before you look at the fix, write down how you would get the *first* name. Then compare with `syntaxKindName` in `src/util/ast.ts` (`git show 94762f6 -- src/util/ast.ts`).
   *Think about:* why can the fix trust the order of `Object.entries(ts.SyntaxKind)`? (Hint: how does TypeScript compile an `enum` to JavaScript, and in what order do object keys come back?)

2. **Real bug: sorting by text** (book bug 10). `ps.sort((a, b) => a.name < b.name ? -1 : 1)` is rejected with *Write the sort like (a, b) => a.age - b.age*. Look at `sortCall` in `src/emit/stdlib.ts`. It only accepts one tree shape: an arrow whose body is a `BinaryExpression` with a `MinusToken`. Teach it a second shape: a `ConditionalExpression` whose condition is `left < right`, with `-1 : 1`. Both sort ascending, so it can print the same `sort_by(|a, b| a.name.partial_cmp(&b.name).unwrap())`. Use the experiment to see the tree you need to match.
   *Check:* the program prints the list sorted by name. Add it to `tests/fixtures/` with a `.expected.txt`. This is a real contribution.

3. **Read a tree by hand.** Run the experiment on `for (let i = 0; i < n; i++) {}` and find `initializer`, `condition` and `incrementor` in the output. Then open `countingLoop` in `src/emit/loops.ts` and match each field it reads to a line you printed.
