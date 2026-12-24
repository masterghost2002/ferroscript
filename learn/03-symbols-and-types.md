# 3. Symbols and types

The syntax tree tells you what the code *says*. The checker tells you what it *means*: which declaration a name points to, and what type a value has. Ferroscript needs both on almost every line, because the same TS code prints differently in Rust depending on types.

## The idea: Symbol vs Type

- A **`ts.Symbol`** is "the thing that was declared": one variable, one function, one property. Every use of the variable `total` shares one symbol. That makes symbols good Map keys. `cx.mutated` is a `Set<ts.Symbol>`, for example.
- A **`ts.Type`** is what TypeScript knows about a value: `number`, `string | null`, `User`, `i32`...

You get them from the checker (`src/types/queries.ts:31`):

```ts
export function symbolOf(cx: Ctx, node: ts.Node): ts.Symbol | undefined {
  return cx.checker.getSymbolAtLocation(node);
}
```

```ts
export function typeOf(cx: Ctx, node: ts.Node): ts.Type {
  return cx.checker.getTypeAtLocation(node);
}
```

Two more calls link them. `checker.getTypeOfSymbol(symbol)` gives the type a symbol was **declared** with. `getTypeAtLocation(node)` gives the type **at that spot**, after narrowing. Module 4 shows why that difference matters.

## Flags, unions and intersections

Every type has `flags`, bits from `ts.TypeFlags`: `Number`, `String`, `Null`, `Union`, `Object`, `EnumLike`... Unions and intersections hold their parts in `type.types`. We flatten them (`src/types/queries.ts:97`):

```ts
export function typeParts(t: ts.Type): ts.Type[] {
  return t.isUnion() || t.isIntersection() ? t.types.flatMap(typeParts) : [t];
}
```

and then ask about the parts. "Is it a number?" means "does some part have a number flag, and is it not a TS enum" (`src/types/queries.ts:108`):

```ts
export function isNumberType(cx: Ctx, t: ts.Type): boolean {
  return someFlag(cx, t, F.NumberLike) && !someFlag(cx, t, F.EnumLike);
}
```

`checker.getPropertyOfType(type, "name")` answers "does this type have this property?" It returns the property's symbol, or `undefined`.

## The prelude's marker trick

TypeScript has one `number`. Rust has twelve number types, plus borrows, boxes and more. The prelude teaches TS about them without adding any new syntax:

```ts
type i32 = number & { __rs?: "i32" };
type Ref<T> = T & { __ref?: true };
type Box<T> = T & { __box?: true };
```

Each one is the plain type **intersected** with an object that has one optional, never-used property: the *marker*.

- Because the property is optional, a plain `5` still fits in an `i32`, and a plain `User` fits in a `Ref<User>`. You never write the marker yourself.
- Because the marker's type is a string literal, `i32` and `f64` don't mix: `"i32"` isn't assignable to `"f64"`. TypeScript reports `const k: i32 = 3; const x: f64 = k;` as an error, with a message about `__rs`.
- Because it's part of the type, the checker carries it along: through variables, parameters, generics and return types.

Reading a marker back is three checker calls (`src/types/queries.ts:84`):

```ts
if (!t || !hasMarker(cx, t, "__rs")) return null;
const mark = cx.checker.getPropertyOfType(nonNull(cx, t), "__rs");
if (!mark) return null;
const literal = typeParts(cx.checker.getTypeOfSymbol(mark)).find((x) => x.isStringLiteral());
```

The property's type is `"i32" | undefined` (it's optional), so we look for the string-literal part. `__ref`, `__mut`, `__box`, `__rc` and `__arc` only need to exist, so `hasMarker` is enough for them.

There's one catch. Arithmetic drops the marker: `a + b` on two `i32`s has type plain `number`. So `src/types/number-kinds.ts` works the kind out itself, by following the value back to where it came from. It tries the marker first (`src/types/number-kinds.ts:51`):

```ts
const own = rustMark(cx, typeOf(cx, e));
if (own && own !== "str") return own;
```

then the variable's start value, the array it was taken from, the loop it counts in, and so on.

## Experiment

```
node learn/experiments/03-symbols-and-types.ts
```

It loads `learn/experiments/programs/marks.ts` and prints, per variable, the declared type, the flags of its parts, and its `__rs` mark. Look at `boxed: Box<i32>`: three parts (`Number + Object + Object`), the number plus two marker objects, `__rs` and `__box`. Look at `owned: string`: no mark at all. That's how we know it's a `String` and not a `&str`. Add your own lines to `marks.ts` (a `Ref<i32>`, an `Option<str>`) and run it again.

## Exercises

1. **Solved: `??` on a narrowed variable** (book bug 5).
   ```ts
   let first: Option<i32> = null;
   console.log(first ?? 5);
   ```
   This used to fail in rustc: the 5 was printed as `5.0`. TS narrows `first` to `null` right after the assignment, so `typeOf` has no `__rs` mark. Before you look, decide where you'd fix it: in `variableKind` (`src/types/number-kinds.ts`), or at the `??` itself. Then read the real fix: `git show 94762f6 -- src/emit/operators.ts` (`nullishDefault`).
   *Think about:* the fix went into `nullishDefault` and uses the **declared** type for both the number kind *and* the fallback's slot. Why wasn't fixing `variableKind` enough? (Try `let name: Option<string> = null; name ?? "anonymous"` on the commit before.)

2. **A friendlier error for `-` on unsigned numbers.** `const a: u32 = 5; console.log(-a)` reaches rustc and fails with *cannot apply unary operator `-` to type `u32`*. Catch it earlier: in `prefixExpr` (`src/emit/expressions.ts`), when the operand's `rustMark` starts with `u`, call `fail(e, "...")` with a message a TS developer understands.
   *Check:* `show` prints your message with the right line and column.

3. **Find the symbol.** In the experiment, also print `symbol.declarations![0].getText()` for each variable. Then change it to print the symbol of `u.name` inside `show()`. (Find the PropertyAccessExpression and call `getSymbolAtLocation` on its `.name`.) Where does that symbol's declaration live?
