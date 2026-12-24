# 4. Context and signatures

Module 3 asked "what type is this value?". This module asks two other questions, and the emitter asks them on every line:

- **What type does this spot expect?** (the *contextual* type)
- **Which function does this call reach, and what does each parameter want?** (the *resolved signature*)

## The idea

In TypeScript, `"hi"` is `"hi"` wherever you put it. In Rust the same literal prints differently by place: `"hi".to_string()` where a `String` is expected, `"hi"` where a `&str` is expected, `Some("hi".to_string())` where an `Option<String>` is expected. So before printing a value, the emitter finds out what its *slot* wants. `coerce(cx, expr, slotType)` in `src/emit/coerce.ts` does that, and almost every value goes through it.

## getContextualType: what does this spot expect?

`checker.getContextualType(expr)` returns the type the surroundings expect for `expr`: the annotation in `const n: u8 = 5`, the parameter type in `f(5)`, the field type in `{ age: 5 }`. Parentheses have no contextual type of their own, so we climb past them first (`src/emit/value-state.ts:119`):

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

For a call, `checker.getResolvedSignature(call)` gives the `ts.Signature` TypeScript picked, with the right overload chosen and generics inferred. Its `parameters` are symbols. `checker.getTypeOfSymbolAtLocation(param, call)` gives a parameter's type *at this call*, with the generics filled in. For `xs.push(x)` on an `i32[]`, that's `i32`, not `T`. Arguments are fitted to those types (`src/emit/calls.ts:181`):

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

When the two disagree and no pattern unpacked the value (`while (x !== null) use(x)`, or `x === null ? 0 : x + 1`), the compiler uses both: `isNarrowedOption` in `value-state.ts` spots exactly that case (declared nullable, narrowed non-null), and `emitRaw` in `expressions.ts` then reads the Option with `x.unwrap()`. TypeScript's own check is what makes that unwrap safe. Places that need the Option itself (`x ?? y`, `x?.y`, `x === null`) call `emitPlace` instead, which never unwraps.

## Experiment

```
node learn/experiments/04-context.ts
```

For each literal in `learn/experiments/programs/marks.ts` it prints its own type and the type expected there. Then, for each call, it prints the chosen signature's parameters. Notes:
- `7` has type `7` but is expected to be a `u8`. That's how `const small: u8 = 7` knows to print a `u8`.
- `{ name: "Asha" }` is expected to be a `Ref<User>`, and that is how the object literal finds the struct name `User`.
- `Box.new(x: 3)`: the generic `T` was inferred as the literal `3`.

## Exercises

1. **Solved: `?.` calls skip the std mapping** (book bug 7). `u.email?.toUpperCase()` used to print `it.to_upper_case()`, which doesn't exist in Rust: the `?.` branch in `methodCall` printed `snake(method)` itself, so prelude methods never reached `emitStdMethod`. Sketch your fix first. Then compare: `git show 94762f6 -- src/emit/calls.ts src/emit/stdlib.ts`.
   *Think about:* `emitStdMethod` now takes the receiver text as an optional last parameter (`"it"` inside the closure). Why is the *text* passed in, while the *type* is still read from `obj`?

2. **Solved: an enum value printed with `{}`** (book bug 3).
   ```ts
   type Direction = "north" | "south";
   const d: Direction = "north";
   console.log(d);
   ```
   rustc used to say *`Direction` doesn't implement `std::fmt::Display`*. `hole()` in `src/emit/format.ts` reads `typeOf` for plain variables, and TS had narrowed `d` to the literal `"north"`, which is just text. The fix checks `literalEnumOf(cx, declaredType(cx, e))` first (`git show 94762f6 -- src/emit/format.ts`).
   *Think about:* why not use `declaredType` for everything in `hole()`? (What does a variable look like after `if (x !== null)`?)

3. **Explore.** In the experiment, print `checker.getContextualType` for the arguments of `console.log(u.name)`. It's `any`, because the prelude declares `log(...a: any[])`. An `any` slot tells `coerce` nothing (see its first line). So why does `console.log` still print correctly? Follow `console` in `methodCall` (`src/emit/calls.ts`): its arguments never reach `coerce`. Which function decides how each one is printed instead?
