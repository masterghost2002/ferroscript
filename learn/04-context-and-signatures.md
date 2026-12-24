# 4. Context and signatures

Module 3 asked "what type is this value?". This module asks two other questions, and the emitter asks them on every line:

- **What type does this spot expect?** (the *contextual* type)
- **Which function does this call reach, and what does each parameter want?** (the *resolved signature*)

## The idea

In TypeScript, `"hi"` is `"hi"` wherever you put it. In Rust the same literal prints differently by place: `"hi".to_string()` where a `String` is expected, `"hi"` where a `&str` is expected, `Some("hi".to_string())` where an `Option<String>` is expected. So before printing a value, the emitter finds out what its *slot* wants. `coerce(cx, expr, slotType)` in `src/emit/coerce.ts` does that, and almost every value goes through it.

## getContextualType: what does this spot expect?

`checker.getContextualType(expr)` returns the type the surroundings expect for `expr`: the annotation in `const n: u8 = 5`, the parameter type in `f(5)`, the field type in `{ age: 5 }`. Parentheses have no contextual type of their own, so we climb past them first (`src/emit/value-state.ts:80`):

```ts
let p = e.parent;
while (ts.isParenthesizedExpression(p)) {
  e = p;
  p = p.parent;
}
return cx.checker.getContextualType(e);
```

Here's coerce using a slot type. An `Option` slot wraps plain values in `Some(...)` (`src/emit/coerce.ts:42`):

```ts
if (isNullable(slot)) {
  if (isNullLiteral(x)) return "None";
  if (isOptional(cx, x)) return emitRaw(cx, x);
  return `Some(${coerce(cx, x, nonNull(cx, slot))})`;
```

`nonNull` is `checker.getNonNullableType(t)`: `string | null` becomes `string`. We call it constantly, because most questions are about "the value inside the Option".

## getResolvedSignature: which function, which parameters?

For a call, `checker.getResolvedSignature(call)` gives the `ts.Signature` TypeScript picked, with the right overload chosen and generics inferred. Its `parameters` are symbols. `checker.getTypeOfSymbolAtLocation(param, call)` gives a parameter's type *at this call*, with the generics filled in. For `xs.push(x)` on an `i32[]`, that's `i32`, not `T`. Arguments are fitted to those types (`src/emit/calls.ts:173`):

```ts
const param = signature!.parameters[i];
const value = coerce(cx, x, param && cx.checker.getTypeOfSymbolAtLocation(param, e));
return isUserFunction && params[i]?.initializer ? `Some(${value})` : value;
```

The last line is Rust having no default arguments: a parameter with a default becomes an `Option`, so the call passes `Some(value)`.

## Narrowing vs declared type

After `if (user !== null)`, TypeScript *narrows* `user` to non-null, and `getTypeAtLocation` returns the narrowed type. But in Rust, `user` is only non-null if we printed a pattern that unpacked it (`if let Some(user) = user`). Sometimes we did, sometimes we didn't. So the emitter often wants the type the variable was **declared** with (`src/emit/value-state.ts:22`):

```ts
const symbol = symbolOf(cx, ts.isIdentifier(e) ? e : e.name);
if (symbol?.valueDeclaration) {
  const t = cx.checker.getTypeOfSymbol(symbol);
```

and keeps its own record of what's unpacked (`cx.unwrappedVars`, see `isOptional` in the same file). The rule of thumb: **`typeOf` is what TS knows here, `declaredType` is what the Rust variable is.** Picking the wrong one is the most common kind of bug in this compiler. Both exercises below are examples.

## Experiment

```
node learn/experiments/04-context.ts
```

For each literal in `learn/experiments/programs/marks.ts` it prints its own type and the type expected there. Then, for each call, it prints the chosen signature's parameters. Notes:
- `7` has type `7` but is expected to be a `u8`. That's how `const small: u8 = 7` knows to print a `u8`.
- `{ name: "Asha" }` is expected to be a `Ref<User>`, and that is how the object literal finds the struct name `User`.
- `Box.new(x: 3)`: the generic `T` was inferred as the literal `3`.

## Exercises

1. **Real bug: `?.` calls skip the std mapping** (book bug 7). `u.email?.toUpperCase()` prints `it.to_upper_case()`, which doesn't exist in Rust. The `?.` branch in `methodCall` (`src/emit/calls.ts:112`) prints `snake(method)` itself, so prelude methods never reach `emitStdMethod`, where `toUpperCase` becomes `to_uppercase`. *Hint:* when the method isn't the user's (`isUserDeclaration`), build the call with `emitStdMethod`. It computes its receiver with `receiver(cx, obj)`; let it take the receiver text as an optional parameter, and pass `"it"`.
   *Check:* `console.log(u.email?.toUpperCase())` with `email: "a@b"` prints `Some("A@B")`. Add it to `tests/fixtures/`. This is a real contribution.

2. **Real bug: an enum value printed with `{}`** (book bug 3).
   ```ts
   type Direction = "north" | "south";
   const d: Direction = "north";
   console.log(d);
   ```
   rustc says *`Direction` doesn't implement `std::fmt::Display`*. `hole()` in `src/emit/format.ts` uses `typeOf` for plain variables, and TS has narrowed `d` to the literal `"north"`. That's not an enum any more, just text. *Hint:* also check `literalEnumOf(cx, declaredType(cx, e))`. Don't switch to `declaredType` everywhere, though: after `if (x !== null)` the narrowed type is the right one.
   *Check:* `run` prints `North`, and `pnpm test` still passes. This is a real contribution.

3. **Explore.** In the experiment, print `checker.getContextualType` for the arguments of `console.log(u.name)`. It's `any`, because the prelude declares `log(...a: any[])`. An `any` slot tells `coerce` nothing (see its first line). So why does `console.log` still print correctly? Follow `console` in `methodCall` (`src/emit/calls.ts`): its arguments never reach `coerce`. Which function decides how each one is printed instead?
