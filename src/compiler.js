// TypeScript -> Rust. Steps: parse + type-check with TypeScript, work out what gets changed, print Rust.
const ts = require("typescript"), path = require("path");
const K = ts.SyntaxKind, F = ts.TypeFlags;
const PRELUDE = path.join(__dirname, "..", "rust.d.ts");
const OPTIONS = { strict: true, noLib: true, noEmit: true, target: ts.ScriptTarget.ES5, ignoreDeprecations: "5.0", types: [], moduleDetection: ts.ModuleDetectionKind.Force };

const FLOATS = new Set(["f32", "f64"]);
const NUMS = new Set("i8 u8 i16 u16 i32 u32 i64 u64 i128 u128 isize usize f32 f64".split(" "));
const TRAITS = { Clone: "Clone", Copy: "Copy", Debug: "std::fmt::Debug", Display: "std::fmt::Display", Default: "Default", PartialEq: "PartialEq", Eq: "Eq", PartialOrd: "PartialOrd", Ord: "Ord", Hash: "std::hash::Hash", Send: "Send", Sync: "Sync" };
const WRAP = { Box: "Box", Rc: "std::rc::Rc", Arc: "std::sync::Arc", RefCell: "std::cell::RefCell", Mutex: "std::sync::Mutex", JoinHandle: "std::thread::JoinHandle", Map: "std::collections::HashMap", Set: "std::collections::HashSet" };
const MUTATING = new Set("push pop shift unshift insert remove clear reverse sort set delete add".split(" "));
const KEYWORDS = new Set("as break const continue crate dyn else enum extern false fn for if impl in let loop match mod move mut pub ref return static struct trait true type unsafe use where while async await box final macro override priv typeof unsized virtual yield try abstract become do gen".split(" "));

class CompileError extends Error { constructor(node, msg) { super(msg); this.node = node; } }
const fail = (node, msg) => { throw new CompileError(node, msg); };
const snake = s => { const r = s.replace(/([a-z0-9])([A-Z])/g, "$1_$2").replace(/([A-Z])([A-Z][a-z])/g, "$1_$2").toLowerCase(); return KEYWORDS.has(r) ? "r#" + r : r; };
const pascal = s => s.replace(/(^|[^a-zA-Z0-9]+)([a-zA-Z0-9])/g, (_, a, b) => b.toUpperCase()).replace(/^\d/, "N$&");
const fmtEsc = s => rstr(s).slice(1, -1).replace(/[{}]/g, "$&$&");
const rstr = s => '"' + s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n").replace(/\r/g, "\\r").replace(/\t/g, "\\t").replace(/\0/g, "\\0") + '"';

function compile(file) {
  const program = ts.createProgram([PRELUDE, file], OPTIONS), ck = program.getTypeChecker();
  const sf = program.getSourceFile(file), errors = [];
  if (!sf) return { errors: [{ line: 0, col: 0, msg: "File not found: " + file }] };
  const at = n => { const p = sf.getLineAndCharacterOfPosition(n.getStart ? n.getStart(sf) : n); return { line: p.line + 1, col: p.character + 1 }; };
  for (const d of ts.getPreEmitDiagnostics(program)) {
    if (d.code === 2352) continue; // number casts like `x as f64` are fine in Rust
    const msg = ts.flattenDiagnosticMessageText(d.messageText, "\n");
    errors.push(d.file === sf ? { ...at(d.start), msg } : { line: 0, col: 0, msg });
  }
  if (errors.length) return { errors };

  // ---------------- type helpers ----------------
  const sym = n => { let s = ck.getSymbolAtLocation(n); return s; };
  const typeOf = n => ck.getTypeAtLocation(n);
  const declOf = n => { const s = sym(n); return s && (s.valueDeclaration || s.declarations?.[0]); };
  const isUser = d => d && d.getSourceFile() === sf;
  const strip = n => { while (ts.isParenthesizedExpression(n) || ts.isSatisfiesExpression(n)) n = n.expression; return n; };
  const isNull = t => !!(t.flags & (F.Null | F.Undefined));
  const nullable = t => !!t && (isNull(t) || (t.isUnion() && t.types.some(isNull)));
  const nonNull = t => ck.getNonNullableType(t);
  const has = (t, p) => !!t && !(t.flags & F.Any) && !!ck.getPropertyOfType(nonNull(t), p);
  const isRefT = t => has(t, "__ref") || has(t, "__mut");
  const parts = t => t.isUnion() || t.isIntersection() ? t.types.flatMap(parts) : [t];
  const flagAll = (t, f) => { const v = parts(nonNull(t)); return v.length > 0 && v.some(x => x.flags & f) };
  const isNum = t => flagAll(t, F.NumberLike) && !flagAll(t, F.EnumLike), isBool = t => flagAll(t, F.BooleanLike);
  const isStrT = t => { const v = nonNull(t); return !!(v.flags & F.StringLike) || (v.isIntersection() && v.types.some(x => x.flags & F.StringLike)) || (v.isUnion() && v.types.every(isStrT) && !litEnum(v)); };
  const rs = t => { // the i32 / str / char mark
    if (!t) return null; const p = has(t, "__rs") && ck.getPropertyOfType(nonNull(t), "__rs"); if (!p) return null;
    const l = parts(ck.getTypeOfSymbol(p)).find(x => x.isStringLiteral()); return l ? l.value : null;
  };
  const isArr = t => parts(nonNull(t)).some(x => ck.isArrayType(x)), isTuple = t => parts(nonNull(t)).some(x => ck.isTupleType(x));
  const named = (t, n) => parts(nonNull(t)).some(x => x.symbol?.name === n && !isUser(x.symbol.declarations?.[0]));
  const elemT = t => ck.getIndexTypeOfType(nonNull(t), ts.IndexKind.Number);
  const typeArgs = t => { const o = parts(nonNull(t)).find(x => x.objectFlags & ts.ObjectFlags.Reference); return o ? ck.getTypeArguments(o) : []; };

  // ---------------- look at all declarations first ----------------
  const enums = new Map(), variantOf = new Map(), structs = new Map(), traits = new Map(), units = new Set();
  const walk = (n, f) => { f(n); ts.forEachChild(n, c => walk(c, f)); };
  const jsdocDerives = n => ts.getJSDocTags(n).filter(t => t.tagName.text === "derive").flatMap(t => (typeof t.comment === "string" ? t.comment : "").split(/[\s,]+/).filter(Boolean));
  walk(sf, n => {
    if (ts.isTypeAliasDeclaration(n) && ts.isUnionTypeNode(n.type)) {
      const tn = n.type.types;
      if (tn.every(x => ts.isLiteralTypeNode(x) && ts.isStringLiteral(x.literal))) enums.set(n.name.text, { name: n.name.text, node: n, lits: tn.map(x => x.literal.text) });
      else if (tn.every(ts.isTypeLiteralNode)) {
        const isTag = m => ts.isPropertySignature(m) && m.type && ts.isLiteralTypeNode(m.type) && ts.isStringLiteral(m.type.literal);
        const tag = tn[0].members.filter(isTag).map(m => m.name.text).find(name => tn.every(v => v.members.some(m => isTag(m) && m.name.text === name)));
        if (!tag) return;
        const e = { name: n.name.text, node: n, tag, variants: [] }; enums.set(e.name, e);
        for (const v of tn) { const value = v.members.find(m => m.name.text === tag).type.literal.text, x = { e, value, rust: pascal(value), fields: v.members.filter(m => m.name.text !== tag) }; e.variants.push(x); variantOf.set(v, x); }
      }
    }
    if (ts.isInterfaceDeclaration(n)) (n.members.some(m => ts.isMethodSignature(m)) ? traits : structs).set(n.name.text, n);
    if (ts.isClassDeclaration(n) && n.name) (n.modifiers?.some(m => m.kind === K.AbstractKeyword) ? traits : structs).set(n.name.text, n);
    if (ts.isTypeAliasDeclaration(n) && ts.isTypeLiteralNode(n.type)) structs.set(n.name.text, n);
    if (ts.isEnumDeclaration(n)) units.add(n.name.text);
  });
  function litEnum(t) { // "up" | "down"  -> the enum it came from
    const v = parts(t).filter(x => !isNull(x)); if (!v.length || !v.every(x => x.isStringLiteral())) return null;
    if (t.aliasSymbol && enums.get(t.aliasSymbol.name)?.lits) return enums.get(t.aliasSymbol.name);
    if (v.length < 2) return null;
    for (const e of enums.values()) if (e.lits && v.every(x => e.lits.includes(x.value))) return e; return null;
  }
  const variantFor = t => { for (const p of parts(t)) for (const d of p.symbol?.declarations || []) if (variantOf.has(d)) return variantOf.get(d); return null; };
  const structFor = t => { for (const p of parts(nonNull(t))) { const d = p.symbol?.declarations?.[0]; if (!isUser(d)) continue; const n = ts.isTypeLiteralNode(d) ? d.parent : d; const name = n.name?.text; if (structs.has(name) && structs.get(name) === n) return n; } return null; };
  const isCopy = t => { t = nonNull(t); if (has(t, "__box") || has(t, "__rc") || has(t, "__arc")) return false; if (isNum(t) || isBool(t) || rs(t) === "char" || rs(t) === "str" || litEnum(t) || flagAll(t, F.EnumLike)) return true; const s = structFor(t); return !!s && jsdocDerives(s).includes("Copy"); };
  const isPrim = t => { t = nonNull(t); return !has(t, "__rc") && !has(t, "__arc") && (isNum(t) || isBool(t) || rs(t) === "char" || !!litEnum(t) || flagAll(t, F.EnumLike)); };

  // ---------------- borrowed variables that TypeScript doesn't know about (loop items etc.) ----------------
  const refSyms = new Set(), unwrapped = new Set(), counterKind = new Map();
  const declaredType = e => { // the type before TypeScript narrowed it
    e = strip(e);
    if (ts.isIdentifier(e) || (ts.isPropertyAccessExpression(e) && !e.questionDotToken)) {
      const s = sym(ts.isIdentifier(e) ? e : e.name); if (s && s.valueDeclaration) { const t = ck.getTypeOfSymbol(s); if (!(t.flags & F.Any)) return t; }
    }
    return typeOf(e);
  };
  const isOpt = e => { e = strip(e); if (ts.isIdentifier(e) && unwrapped.has(sym(e))) return false; if (ts.isPropertyAccessExpression(e) && propOpen.has(sym(e.name)) && narrowedField(e)) return false; return nullable(declaredType(e)); };
  const isRef = e => {
    e = strip(e);
    if (e.kind === K.ThisKeyword) return !ctx.ownThis;
    if (ts.isIdentifier(e) && refSyms.has(sym(e))) return true;
    if (ts.isPropertyAccessExpression(e) && narrowedField(e)) return true;
    if (ts.isStringLiteral(e)) return false;
    return isRefT(declaredType(e));
  };
  const isBorrowedText = e => { e = strip(e); return ts.isStringLiteralLike(e) || rs(declaredType(e)) === "str" || isRef(e) || isTopStr(e); };
  const isTopStr = e => ts.isIdentifier(e) && topConst.has(sym(e));

  // ---------------- number kinds: which of i32, f64, usize... is this expression ----------------
  const ARITH = new Set([K.PlusToken, K.MinusToken, K.AsteriskToken, K.SlashToken, K.PercentToken, K.AsteriskAsteriskToken, K.AmpersandToken, K.BarToken, K.CaretToken, K.LessThanLessThanToken, K.GreaterThanGreaterThanToken]);
  const BITS = new Set([K.AmpersandToken, K.BarToken, K.CaretToken, K.LessThanLessThanToken, K.GreaterThanGreaterThanToken]);
  function numKind(e) { // null = plain literal, takes the kind of whatever is around it
    e = strip(e);
    if (ts.isNumericLiteral(e)) return null;
    if (ts.isPrefixUnaryExpression(e)) return numKind(e.operand);
    if (ts.isAsExpression(e)) return rs(typeOf(e.type)) || "f64";
    if (ts.isNonNullExpression(e)) return numKind(e.expression);
    if (ts.isConditionalExpression(e)) return numKind(e.whenTrue) || numKind(e.whenFalse);
    if (ts.isBinaryExpression(e)) { if (ARITH.has(e.operatorToken.kind) || e.operatorToken.kind === K.QuestionQuestionToken) return numKind(e.left) || numKind(e.right) || (BITS.has(e.operatorToken.kind) ? "i32" : null); return "f64"; }
    const own = rs(typeOf(e)); if (own && own !== "str") return own;
    if (ts.isIdentifier(e)) {
      const s = sym(e), d = s?.valueDeclaration; if (counterKind.has(s)) return counterKind.get(s);
      if (d && ts.isVariableDeclaration(d) && !d.type) {
        if (ts.isForOfStatement(d.parent.parent)) return elemKind(d.parent.parent.expression);
        if (d.initializer) return numKind(d.initializer) || "f64";
      }
      if (d && ts.isParameter(d) && !d.type && ts.isArrowFunction(d.parent)) {
        const c = d.parent.parent, i = d.parent.parameters.indexOf(d);
        if (ts.isCallExpression(c) && ts.isPropertyAccessExpression(c.expression) && isArr(typeOf(c.expression.expression))) return c.expression.name.text === "reduce" && i === 0 ? numKind(c) || "f64" : elemKind(c.expression.expression);
      }
      return "f64";
    }
    if (ts.isElementAccessExpression(e)) return elemKind(e.expression);
    if (ts.isCallExpression(e) && ts.isPropertyAccessExpression(e.expression)) {
      const o = e.expression.expression, m = e.expression.name.text;
      if (ts.isIdentifier(o) && o.text === "Math" && /abs|min|max|pow/.test(m)) return e.arguments.map(numKind).find(Boolean) || null;
      if (m === "reduce") return numKind(e.arguments[1]) || rs(ck.getContextualType(e)) || elemKind(o);
      if (isArr(typeOf(o)) && /^(pop|shift|remove|get|first|last|find)$/.test(m)) return elemKind(o);
    }
    return "f64";
  }
  function elemKind(e) {
    e = strip(e); const t = elemT(typeOf(e)), k = t && rs(t); if (k) return k;
    if (ts.isArrayLiteralExpression(e)) return e.elements.map(x => ts.isSpreadElement(x) ? elemKind(x.expression) : numKind(x)).find(Boolean) || "f64";
    if (ts.isIdentifier(e)) { const d = declOf(e); if (d && ts.isVariableDeclaration(d) && !d.type && d.initializer) return elemKind(d.initializer); }
    if (ts.isCallExpression(e)) {
      if (ts.isIdentifier(e.expression) && e.expression.text === "range") return e.arguments.map(numKind).find(Boolean) || "i32";
      if (ts.isPropertyAccessExpression(e.expression)) { const m = e.expression.name.text; if (m === "map" && ts.isArrowFunction(e.arguments[0]) && !ts.isBlock(e.arguments[0].body)) return numKind(e.arguments[0].body) || "f64"; if (/filter|slice|concat/.test(m)) return elemKind(e.expression.expression); }
    }
    return "f64";
  }
  const numLit = (text, k) => { if (!FLOATS.has(k)) return text; if (/^0[xob]/i.test(text)) text = String(Number(text)); return /[.e]/i.test(text) ? text.replace(/^\./, "0.").replace(/\.$/, ".0") : text + ".0"; };

  // ---------------- what gets changed? decides `mut` and `&self` vs `&mut self` ----------------
  const mutated = new Set(), mutMethods = new Set();
  const rootOf = e => { for (;;) { e = strip(e); if (ts.isPropertyAccessExpression(e) || ts.isElementAccessExpression(e) || ts.isNonNullExpression(e)) e = e.expression; else return e; } };
  const methodDecls = [];
  walk(sf, n => { if ((ts.isMethodDeclaration(n) || ts.isMethodSignature(n)) && !(ts.getCombinedModifierFlags(n) & ts.ModifierFlags.Static)) methodDecls.push(n); });
  const parentsOf = c => (c.heritageClauses || []).flatMap(h => h.types.map(t => declOf(t.expression))).filter(isUser);
  const enclosing = n => { for (n = n.parent; n; n = n.parent) if (ts.isFunctionLike(n) && !ts.isArrowFunction(n)) return n; return null; };
  function mark(e) {
    const r = rootOf(e);
    if (r.kind === K.ThisKeyword) { const m = enclosing(r); if (m) mutMethods.add(m); }
    else if (ts.isIdentifier(r)) {
      const s = sym(r); if (!s || mutated.has(s)) return; mutated.add(s);
      const d = s.valueDeclaration, loop = d && ts.isVariableDeclaration(d) && ts.isForOfStatement(d.parent.parent) && d.parent.parent;
      if (loop && !isPrim(typeOf(d))) mark(loop.expression);
      // changing a captured variable makes the closure itself need `mut`
      for (let p = r.parent; p && d && p !== d.parent; p = p.parent) if (ts.isArrowFunction(p) && !(d.pos >= p.pos && d.end <= p.end) && ts.isVariableDeclaration(p.parent)) mutated.add(sym(p.parent.name));
    }
  }
  const isAssign = n => ts.isBinaryExpression(n) && n.operatorToken.kind >= K.FirstAssignment && n.operatorToken.kind <= K.LastAssignment;
  for (let before = -1; before !== mutated.size + mutMethods.size;) {
    before = mutated.size + mutMethods.size;
    walk(sf, n => {
      if (isAssign(n)) mark(n.left);
      if ((ts.isPrefixUnaryExpression(n) || ts.isPostfixUnaryExpression(n)) && (n.operator === K.PlusPlusToken || n.operator === K.MinusMinusToken)) mark(n.operand);
      if (!ts.isCallExpression(n)) return;
      if (ts.isPropertyAccessExpression(n.expression)) {
        const d = declOf(n.expression.name), o = n.expression.expression;
        if (isUser(d) ? mutMethods.has(d) : MUTATING.has(n.expression.name.text) && !has(typeOf(o), "borrow")) mark(o);
      }
      if (ts.isIdentifier(n.expression) && n.expression.text === "mut") return mark(n.arguments[0]);
      const sig = ck.getResolvedSignature(n); n.arguments.forEach((a, i) => { const p = sig?.parameters[i]; if (p && has(ck.getTypeOfSymbolAtLocation(p, n), "__mut") && !has(typeOf(a), "__mut")) mark(a); });
    });
    for (const m of methodDecls) for (const p of parentsOf(m.parent)) for (const x of p.members) if (x.name?.text === m.name.text) { if (mutMethods.has(m)) mutMethods.add(x); if (mutMethods.has(x)) mutMethods.add(m); }
  }

  // ---------------- types to Rust ----------------
  const isTraitName = n => traits.has(n);
  function rtype(n, pos = "") { // pos: param | behind (inside & or Box)
    if (!n) return "()";
    switch (n.kind) {
      case K.NumberKeyword: return "f64"; case K.StringKeyword: return "String"; case K.BooleanKeyword: return "bool";
      case K.VoidKeyword: return "()"; case K.NeverKeyword: return "!"; case K.ThisType: return "Self";
      case K.AnyKeyword: case K.UnknownKeyword: fail(n, "`any` has no meaning in Rust. Give a real type.");
    }
    if (ts.isParenthesizedTypeNode(n) || ts.isTypeOperatorNode(n)) return rtype(n.type, pos);
    if (ts.isArrayTypeNode(n)) return `Vec<${rtype(n.elementType)}>`;
    if (ts.isTupleTypeNode(n)) return `(${n.elements.map(x => rtype(ts.isNamedTupleMember(x) ? x.type : x)).join(", ")}${n.elements.length === 1 ? "," : ""})`;
    if (ts.isUnionTypeNode(n)) {
      const rest = n.types.filter(x => !(x.kind === K.UndefinedKeyword || (ts.isLiteralTypeNode(x) && x.literal.kind === K.NullKeyword)));
      if (rest.length !== 1) fail(n, "Give this union a name first: type Name = ... Rust needs a named enum."); return `Option<${rtype(rest[0])}>`;
    }
    if (ts.isFunctionTypeNode(n)) return fnType(n, pos, "Fn");
    if (ts.isTypeReferenceNode(n)) {
      const name = n.typeName.getText(sf), a = n.typeArguments || [];
      if (NUMS.has(name) || name === "char") return name; if (name === "str") return "&str";
      if (name === "Ref" || name === "Mut") { const m = name === "Mut" ? "&mut " : "&"; if (a[0].kind === K.StringKeyword && name === "Ref") return "&str"; if (ts.isTypeReferenceNode(a[0]) && a[0].typeName.text === "Option") fail(n, "Ref<Option<T>> isn't supported yet. Use Option<Ref<T>>."); return m + rtype(a[0], "behind"); }
      if (name === "FnMut") return fnType(ts.isParenthesizedTypeNode(a[0]) ? a[0].type : a[0], pos, "FnMut");
      if (name === "Option") return `Option<${rtype(a[0])}>`; if (name === "Result") return `Result<${rtype(a[0])}, ${rtype(a[1])}>`;
      if (name === "Vec" || name === "Array") return `Vec<${rtype(a[0])}>`;
      if (WRAP[name] && !structs.has(name)) return `${WRAP[name]}<${a.map(x => rtype(x, "behind")).join(", ")}>`;
      const full = name + (a.length ? `<${a.map(x => rtype(x)).join(", ")}>` : "");
      if (isTraitName(name)) { if (pos === "behind") return "dyn " + full; if (pos === "param") return "impl " + full; fail(n, `"${name}" can be many different types, so Rust needs a pointer here. Use Box<${name}>.`); }
      return full;
    }
    fail(n, `This type isn't supported yet: ${n.getText(sf)}`);
  }
  function fnType(n, pos, kind) { const r = n.type.kind === K.VoidKeyword ? "" : " -> " + rtype(n.type), s = `${kind}(${n.parameters.map(p => rtype(p.type)).join(", ")})${r}`; return pos === "param" ? "impl " + s : pos === "behind" ? "dyn " + s : `Box<dyn ${s}>`; }
  function inferred(t, n) { // return type nobody wrote down
    if (t.flags & F.Void) return "()"; if (nullable(t)) return `Option<${inferred(nonNull(t), n)}>`; if (isRefT(t)) fail(n, "Write the return type here.");
    if (isNum(t)) return rs(t) || fail(n, "Write the return type here (i32, f64, ...)."); if (isBool(t)) return "bool"; if (litEnum(t)) return litEnum(t).name; if (isStrT(t)) return rs(t) === "str" ? "&str" : rs(t) || "String";
    const s = structFor(t); if (s && !s.typeParameters) return s.name.text; fail(n, "Write the return type here.");
  }
  const generics = (n, use) => { const p = n.typeParameters; if (!p?.length) return ""; return "<" + p.map(x => { if (use || !x.constraint) return x.name.text; const c = ts.isIntersectionTypeNode(x.constraint) ? x.constraint.types : [x.constraint]; return x.name.text + ": " + c.map(k => TRAITS[k.getText(sf)] || k.getText(sf)).join(" + "); }).join(", ") + ">"; };

  // ---------------- expressions ----------------
  let ctx = { fn: null, ownThis: false, ctor: null, loops: [], narrow: new Map() };
  const topConst = new Map(); let labelN = 0;
  const M = n => `\u0001${at(n).line}\u0002`; // remembers the TypeScript line for error messages
  const keyOf = e => strip(e).getText(sf);
  const narrowedField = e => ctx.narrow.get(keyOf(e.expression))?.get(e.name.text);
  const ctxType = e => { let p = e.parent; while (ts.isParenthesizedExpression(p)) { e = p; p = p.parent; } return ck.getContextualType(e); };
  const val = (e, t = ctxType(e)) => coerce(e, t);

  function coerce(e, t) { // print `e` so it fits where a `t` is needed
    const x = strip(e);
    if (!t || (t.flags & (F.Any | F.Void))) return ex(x);
    if (ts.isConditionalExpression(x)) return `if ${cond(x.condition)} { ${coerce(x.whenTrue, t)} } else { ${coerce(x.whenFalse, t)} }`;
    if (nullable(t)) { if (x.kind === K.NullKeyword || (ts.isIdentifier(x) && x.text === "undefined")) return "None"; if (isOpt(x)) return raw(x); return `Some(${coerce(x, nonNull(t))})`; }
    if (t.flags & F.TypeParameter) return ex(x);
    const boxed = has(t, "__box");
    if (boxed && !has(declaredType(x), "__box") && !ts.isTaggedTemplateExpression(x)) return `Box::new(${ex(x, rs(t), t)})`;
    if (isRefT(t)) {
      if (isStrT(t) && has(t, "__ref")) return textRef(x);
      if (isRef(x)) return raw(x); return (has(t, "__mut") ? "&mut " : "&") + wrap(x, ex(x, rs(t), t));
    }
    if (rs(t) === "str") return textRef(x);
    if (isStrT(t) && rs(t) !== "char") return ownText(x);
    if (ts.isArrowFunction(x) && ck.getSignaturesOfType(nonNull(t), ts.SignatureKind.Call).length && !isParamSlot(x)) return `Box::new(${ex(x)})`;
    if (isRef(x) && !isPrim(t) && x.kind !== K.ThisKeyword && !isCopy(t)) fail(x, `"${x.getText(sf)}" is only borrowed here, but this place needs to own it. Use clone(${x.getText(sf)}).`);
    if (isRef(x) && isCopy(t) && !isPrim(t)) return "*" + raw(x);
    return ex(x, rs(t), t);
  }
  const isParamSlot = x => ts.isCallExpression(x.parent) || (ts.isVariableDeclaration(x.parent) && !x.parent.type);
  const textRef = x => ts.isStringLiteralLike(x) ? rstr(x.text) : isBorrowedText(x) ? raw(x) : "&" + wrap(x, ex(x));
  const ownText = x => ts.isStringLiteralLike(x) ? rstr(x.text) + ".to_string()" : isBorrowedText(x) ? raw(x) + ".to_string()" : ex(x);
  const wrap = (x, s) => { x = strip(x); return ts.isBinaryExpression(x) || ts.isPrefixUnaryExpression(x) || ts.isAsExpression(x) || ts.isConditionalExpression(x) || ts.isArrowFunction(x) || /^[*&-]/.test(s) ? `(${s})` : s; };
  const recv = e => { const x = strip(e); if (ts.isNumericLiteral(x)) return numLit(x.text, "f64"); return wrap(x, raw(x)); };

  function fieldName(n) { return snake(n.text); }
  function raw(e, want, t) { // print without the automatic `*`
    e = strip(e);
    if (ts.isIdentifier(e)) {
      if (e.text === "undefined") return "None"; const s = sym(e);
      if (topConst.has(s)) return topConst.get(s);
      return snake(e.text);
    }
    if (ts.isPropertyAccessExpression(e)) return prop(e);
    if (ts.isCallExpression(e)) return call(e, want);
    if (ts.isElementAccessExpression(e)) return index(e);
    return ex(e, want, t);
  }
  function ex(e, want, t) {
    e = strip(e);
    switch (e.kind) {
      case K.NumericLiteral: return numLit(e.text, want || rs(ck.getContextualType(e)) || "f64");
      case K.StringLiteral: case K.NoSubstitutionTemplateLiteral: {
        const c = t || ctxType(e), en = c && litEnum(c); if (en) return `${en.name}::${pascal(e.text)}`;
        if (want === "char" || rs(c) === "char") return "'" + (e.text === "'" ? "\\'" : rstr(e.text).slice(1, -1).replace('\\"', '"')) + "'"; return rstr(e.text) + (want === "str" ? "" : ".to_string()");
      }
      case K.TrueKeyword: return "true"; case K.FalseKeyword: return "false"; case K.NullKeyword: return "None";
      case K.ThisKeyword: return "self";
      case K.TemplateExpression: return `format!(${format([e])})`;
      case K.TaggedTemplateExpression: return rawRust(e);
      case K.AwaitExpression: fail(e, "async/await isn't supported yet.");
      case K.NonNullExpression: return `${raw(e.expression)}.unwrap()`;
      case K.AsExpression: { const to = typeOf(e.type); if (isNum(to)) { const s = strip(e.expression); return `(${ts.isNumericLiteral(s) ? s.text : ts.isBinaryExpression(s) ? `(${ex(s)})` : ex(s)} as ${rtype(e.type)})`; } return coerce(e.expression, to); }
      case K.ArrowFunction: return arrow(e);
      case K.ConditionalExpression: return `if ${cond(e.condition)} { ${val(e.whenTrue)} } else { ${val(e.whenFalse)} }`;
      case K.PrefixUnaryExpression: {
        if (e.operator === K.ExclamationToken) return "!" + wrap(e.operand, cond(e.operand)); if (e.operator === K.TildeToken) return "!" + wrap(e.operand, ex(e.operand, want));
        if (e.operator === K.MinusToken) return "-" + wrap(e.operand, ex(e.operand, want || rs(ck.getContextualType(e)))); if (e.operator === K.PlusToken) return ex(e.operand, want);
        fail(e, "Rust has no ++ or -- inside an expression. Put it on its own line.");
      }
      case K.PostfixUnaryExpression: fail(e, "Rust has no ++ or -- inside an expression. Put it on its own line.");
      case K.BinaryExpression: return binary(e, want);
      case K.ArrayLiteralExpression: return array(e, t);
      case K.ObjectLiteralExpression: return object(e, t || ck.getContextualType(e));
      case K.NewExpression: return construct(e);
      case K.Identifier: case K.PropertyAccessExpression: case K.CallExpression: case K.ElementAccessExpression: {
        if ((ts.isIdentifier(e) || ts.isPropertyAccessExpression(e)) && isOpt(e) && !nullable(typeOf(e)) ) fail(e, `"${e.getText(sf)}" may be empty. Rust needs a check on its own: if (${e.getText(sf)} !== null) { ... } on a plain variable, or use ${e.getText(sf)}! if you are sure.`);
        const s = raw(e, want); return isRef(e) && isPrim(declaredType(e)) ? "*" + s : s;
      }
    }
    fail(e, `This isn't supported yet: ${K[e.kind]}. You can write it in Rust with rust\`...\`.`);
  }
  function rawRust(e) {
    if (e.tag.getText(sf) !== "rust") fail(e, "Only rust`...` works here."); const t = e.template;
    return ts.isNoSubstitutionTemplateLiteral(t) ? t.text : t.head.text + t.templateSpans.map(s => raw(s.expression) + s.literal.text).join("");
  }
  const printable = t => { if (nullable(t)) return false; if (litEnum(t) || flagAll(t, F.EnumLike)) return false; if (isNum(t) || isBool(t) || isStrT(t)) return true; if (t.flags & F.TypeParameter) return /Display/.test(t.symbol.declarations[0].constraint?.getText(sf) || ""); if (t.flags & F.Any) return true; const s = structFor(t); return !!s && ts.isClassDeclaration(s) && s.members.some(m => m.name?.text === "toString"); };
  const hole = e => printable(ts.isIdentifier(strip(e)) && !isOpt(e) ? typeOf(e) : declaredType(e)) ? "{}" : "{:?}";
  function format(list, sep = " ") { // "text {} text {:?}", a, b
    const a = [], one = e => { const x = strip(e); if (ts.isStringLiteralLike(x)) return fmtEsc(x.text); if (ts.isTemplateExpression(x)) return fmtEsc(x.head.text) + x.templateSpans.map(s => one(s.expression) + fmtEsc(s.literal.text)).join(""); a.push(show(x)); return hole(x); };
    return `"${list.map(one).join(sep)}"${a.map(x => ", " + x).join("")}`;
  }
  const show = e => { const x = strip(e); return isOpt(x) && (ts.isIdentifier(x) || ts.isPropertyAccessExpression(x)) ? raw(x) : ts.isStringLiteralLike(x) ? rstr(x.text) : isStrT(typeOf(x)) && !isOpt(x) ? (ts.isTemplateExpression(x) ? ex(x) : raw(x)) : ex(x); };
  function arrow(e, how = "ref") { // how: params of array callbacks are borrowed unless they are simple values
    const ps = e.parameters.map(p => { const n = pattern(p.name, sym(p.name)); return (mutated.has(sym(p.name)) && !isRefT(typeOf(p)) && !refSyms.has(sym(p.name)) ? "mut " : "") + n + (p.type ? ": " + rtype(p.type) : ""); });
    const old = ctx; ctx = { ...ctx, fn: e, loops: [] };
    try {
      if (!ts.isBlock(e.body)) { const r = ck.getSignatureFromDeclaration(e), ct = ck.getContextualType(e), cs = ct && ck.getSignaturesOfType(nonNull(ct), ts.SignatureKind.Call)[0], rt = e.type ? typeOf(e.type) : cs && ck.getReturnTypeOfSignature(cs); const isVoid = rt && rt.flags & F.Void; const b = isAssign(e.body) || isVoid ? `{ ${stmtExpr(e.body)}; }` : coerce(e.body, rt); return `|${ps.join(", ")}| ${e.type && !b.startsWith("{") ? `-> ${rtype(e.type)} { ${b} }` : b}`; }
      return `|${ps.join(", ")}| ${e.type && e.type.kind !== K.VoidKeyword ? `-> ${rtype(e.type)} ` : ""}{\n${body(e.body)}}`;
    } finally { ctx = old; }
  }
  function pattern(n) {
    if (ts.isIdentifier(n)) return snake(n.text);
    if (ts.isArrayBindingPattern(n)) return `(${n.elements.map(x => ts.isOmittedExpression(x) ? "_" : (mutated.has(sym(x.name)) ? "mut " : "") + pattern(x.name)).join(", ")})`;
    const s = structFor(typeOf(n)); if (!s) fail(n, "Can't unpack this type."); return `${s.name.text} { ${n.elements.map(x => { const f = (x.propertyName || x.name).text; return x.propertyName ? `${snake(f)}: ${pattern(x.name)}` : snake(f); }).join(", ")}, .. }`;
  }

  function binary(e, want) {
    const op = e.operatorToken.kind, l = strip(e.left), r = strip(e.right), o = ts.tokenToString(op);
    if (isAssign(e)) fail(e, "Rust can't use an assignment as a value. Put it on its own line.");
    if (op === K.AmpersandAmpersandToken || op === K.BarBarToken) { if (!isBool(typeOf(l)) || !isBool(typeOf(r))) fail(e, `${o} only works on true/false in Rust. For a default value use ??`); const side = x => ts.isBinaryExpression(x) && x.operatorToken.kind !== op && [K.AmpersandAmpersandToken, K.BarBarToken].includes(x.operatorToken.kind) ? `(${cond(x)})` : cond(x); return `${side(l)} ${o} ${side(r)}`; }
    if (op === K.QuestionQuestionToken) { const R = coerce(r, nonNull(typeOf(l))); return ts.isNumericLiteral(r) ? `${recv(l)}.unwrap_or(${numLit(r.text, numKind(l) || want || "f64")})` : r.kind === K.TrueKeyword || r.kind === K.FalseKeyword ? `${recv(l)}.unwrap_or(${R})` : `${recv(l)}.unwrap_or_else(|| ${R})`; }
    if ([K.EqualsEqualsEqualsToken, K.EqualsEqualsToken, K.ExclamationEqualsEqualsToken, K.ExclamationEqualsToken].includes(op)) {
      const not = op === K.ExclamationEqualsEqualsToken || op === K.ExclamationEqualsToken, nul = x => x.kind === K.NullKeyword || (ts.isIdentifier(x) && x.text === "undefined");
      if (nul(r) || nul(l)) return `${recv(nul(r) ? l : r)}.${not ? "is_some" : "is_none"}()`;
      const v = tagTest(l, r); if (v) return `${not ? "!" : ""}matches!(${raw(v.obj)}, ${v.path} { .. })`;
      const eq = not ? "!=" : "==";
      for (const [a, b] of [[l, r], [r, l]]) if (ts.isStringLiteralLike(b)) { const en = litEnum(declaredType(a)); if (en) return `${ex(a)} ${eq} ${en.name}::${pascal(b.text)}`; if (rs(declaredType(a)) === "char") return `${ex(a)} ${eq} ${ex(b, "char")}`; return `${isRef(a) && !isRefT(declaredType(a)) ? "*" : ""}${raw(a)} ${eq} ${rstr(b.text)}`; }
      if (!isPrim(typeOf(l)) && !(isStrT(typeOf(l)) && isRefT(declaredType(l)) && isRefT(declaredType(r)))) { if (isOpt(l) !== isOpt(r)) return isOpt(l) ? `${raw(l)} ${eq} Some(${ex(r)})` : `Some(${ex(l)}) ${eq} ${raw(r)}`; const a = isRef(l), b = isRef(r); return `${a && !b ? "*" : ""}${raw(l)} ${eq} ${b && !a ? "*" : ""}${raw(r)}`; }
      if (isOpt(l) !== isOpt(r)) { const k = numKind(l) || numKind(r); return isOpt(l) ? `${raw(l)} ${eq} Some(${ex(r, k)})` : `Some(${ex(l, k)}) ${eq} ${raw(r)}`; }
      const k = numKind2(l, r); return `${sub(l, k, e)} ${eq} ${sub(r, k, e)}`;
    }
    if (op === K.PlusToken && (isStrT(typeOf(l)) || isStrT(typeOf(r)))) { const bits = []; const flat = x => { x = strip(x); if (ts.isBinaryExpression(x) && x.operatorToken.kind === K.PlusToken && isStrT(typeOf(x))) { flat(x.left); flat(x.right); } else bits.push(x); }; flat(e); return `format!(${format(bits, "")})`; }
    const k = numKind2(l, r) || want || (BITS.has(op) ? "i32" : "f64");
    if (op === K.AsteriskAsteriskToken) return power(l, r, k);
    if (ARITH.has(op) || [K.LessThanToken, K.GreaterThanToken, K.LessThanEqualsToken, K.GreaterThanEqualsToken].includes(op)) return `${sub(l, k, e)} ${o} ${sub(r, k, e)}`;
    fail(e, `The ${o} operator isn't supported.`);
  }
  const numKind2 = (l, r) => isNum(typeOf(l)) && isNum(typeOf(r)) ? numKind(l) || numKind(r) : null;
  const power = (l, r, k) => { const b = wrap(l, ex(l, k)), lit = ts.isNumericLiteral(strip(l)) ? `${b}_${k}`.replace("._", "_") : b; return FLOATS.has(k) ? `${lit}.powf(${ex(r, k)})` : `${lit}.pow(${ts.isNumericLiteral(strip(r)) ? r.text : `(${ex(r)}) as u32`})`; };
  function sub(x, k) { // brackets only where Rust and TypeScript could read it differently
    const p = ts.isParenthesizedExpression(x.parent), s = ex(x, k); return (ts.isBinaryExpression(x) && (p || !(ARITH.has(x.operatorToken.kind) && ARITH.has(x.parent.operatorToken?.kind) && ![K.AmpersandToken, K.BarToken, K.CaretToken, K.LessThanLessThanToken, K.GreaterThanGreaterThanToken].includes(x.parent.operatorToken.kind)))) || ts.isConditionalExpression(x) ? `(${s})` : s;
  }
  function tagTest(l, r) { // shape.kind === "circle"
    if (ts.isStringLiteralLike(l)) [l, r] = [r, l]; if (!ts.isPropertyAccessExpression(l) || !ts.isStringLiteralLike(r)) return null;
    const v = variantFor(declaredType(l.expression)); if (!v || v.e.tag !== l.name.text) return null; const x = v.e.variants.find(x => x.value === r.text); return x && { obj: l.expression, x, path: `${v.e.name}::${x.rust}` };
  }
  function cond(e) { const x = strip(e); if (!isBool(typeOf(x))) fail(x, `Rust conditions must be true/false. Write the check out, like ${x.getText(sf)} ${isOpt(x) ? "!== null" : "!== 0"}.`); return ex(x); }

  function prop(e) {
    const o = strip(e.expression), n = e.name.text, t = declaredType(o);
    if (ts.isIdentifier(o)) {
      if (units.has(o.text)) return `${o.text}::${n}`; if (o.text === "Math") return `std::f64::consts::${n}`;
      const d = declOf(o); if (isUser(d) && ts.isClassDeclaration(d)) return `${o.text}::${n.toUpperCase() === n ? n : snake(n).toUpperCase()}`;
    }
    if (e.questionDotToken) return `${recv(o)}.as_ref().${nullable(ck.getTypeOfSymbol(sym(e.name))) ? "and_then" : "map"}(|it| it.${snake(n)}.clone())`;
    const b = narrowedField(e); if (b) return b;
    if (isOpt(o)) fail(o, `"${o.getText(sf)}" may be empty. Check it first with if (${o.getText(sf)} !== null), or use ?. or !`);
    if (o.kind === K.ThisKeyword && ctx.ctor) { if (ctx.ctor.has(n)) return snake(n); }
    const d = declOf(e.name);
    if (!isUser(d)) { if (n === "length") return isStrT(t) ? `${recv(o)}.chars().count()` : `${recv(o)}.len()`; if (n === "size") return `${recv(o)}.len()`; }
    if (d && ts.isGetAccessor(d)) return `${recv(o)}.${snake(n)}()`;
    const v = variantFor(t); if (v) fail(e, n === v.e.tag ? `Use switch (${o.getText(sf)}.${n}) or === to look at "${n}".` : `Check ${o.getText(sf)}.${v.e.tag} with a switch or if before reading "${n}".`);
    return `${recv(o)}.${snake(n)}`;
  }
  function index(e) {
    const o = e.expression, i = strip(e.argumentExpression), t = typeOf(o);
    if (isTuple(t)) { if (!ts.isNumericLiteral(i)) fail(i, "A tuple needs a fixed number here."); return `${recv(o)}.${i.text}`; }
    if (!isArr(t)) fail(e, "Only arrays can use [ ]. For maps use .get(key)."); const k = numKind(i); return `${recv(o)}[${k === "usize" || k === null ? ex(i, "usize") : `(${ex(i)}) as usize`}]`;
  }
  function array(e, t = ctxType(e)) {
    if (t && isTuple(t)) return `(${e.elements.map(x => val(x)).join(", ")}${e.elements.length === 1 ? "," : ""})`;
    const k = elemKind(e), et = t && elemT(t), item = x => isNum(typeOf(x)) && !(et && nullable(et)) ? ex(x, (et && rs(et)) || k) : coerce(x, et || typeOf(x)); if (!e.elements.some(ts.isSpreadElement)) return `vec![${e.elements.map(item).join(", ")}]`;
    return `{ let mut list = Vec::new(); ${e.elements.map(x => ts.isSpreadElement(x) ? `list.extend(${recv(x.expression)}.iter().cloned());` : `list.push(${item(x)});`).join(" ")} list }`;
  }
  function object(e, t) {
    if (!t) fail(e, "Say what type this object is, like const p: Point = { ... }"); t = nonNull(t);
    const get = n => e.properties.find(p => p.name?.text === n), v = variantFor(t); let name, fields, decl;
    if (v) { const lit = get(v.e.tag), text = lit && lit.initializer && strip(lit.initializer).text, x = v.e.variants.find(x => x.value === text); if (!x) fail(e, `Set "${v.e.tag}" to a fixed text.`); name = `${v.e.name}::${x.rust}`; fields = x.fields; if (!fields.length) return name; }
    else { decl = structFor(t); if (!decl) fail(e, "Give this object a named type (an interface)."); if (ts.isClassDeclaration(decl)) fail(e, `Use new ${decl.name.text}(...) here.`); name = decl.name.text; fields = (decl.members || decl.type.members); }
    const out = [], spread = e.properties.filter(ts.isSpreadAssignment); if (spread.length && (spread.length > 1 || e.properties[0] !== spread[0])) fail(e, "Put one ...spread first.");
    for (const p of e.properties) { if (ts.isSpreadAssignment(p)) continue; const n = p.name.text; if (v && n === v.e.tag) continue; const x = ts.isShorthandPropertyAssignment(p) ? p.name : p.initializer; const ft = ts.isShorthandPropertyAssignment(p) ? propType(t, n, v, e) : ck.getContextualType(p.initializer); const s = ts.isShorthandPropertyAssignment(p) ? shorthand(p, ft) : coerce(x, ft); out.push(s === snake(n) ? s : `${snake(n)}: ${s}`); }
    if (!spread.length) for (const f of fields) if (f.questionToken && !get(f.name.text)) out.push(`${snake(f.name.text)}: None`);
    if (spread.length) out.push(`..${ex(spread[0].expression)}`); return `${name} { ${out.join(", ")} }`;
  }
  const propType = (t, n) => { for (const p of parts(t)) { const s = ck.getPropertyOfType(p, n); if (s) return ck.getTypeOfSymbol(s); } };
  function shorthand(p, ft) { // { name } : the identifier is both field and value
    const s = ck.getShorthandAssignmentValueSymbol(p), st = ck.getTypeOfSymbol(s), n = snake(p.name.text); if (nullable(ft) && !nullable(st)) return `Some(${n})`; if (has(ft, "__box") && !has(st, "__box")) return `Box::new(${n})`; if (isStrT(ft) && !rs(ft) && (rs(st) === "str" || isRefT(st))) return n + ".to_string()"; if (isPrim(st) && (refSyms.has(s) || isRefT(st)) && !isRefT(ft)) return "*" + n; return n;
  }
  function construct(e) {
    const n = e.expression.getText(sf); if (n === "Map" || n === "Set") return `${WRAP[n]}::${e.typeArguments ? `<${e.typeArguments.map(x => rtype(x)).join(", ")}>::` : ""}new()`;
    const d = declOf(e.expression); if (!isUser(d)) fail(e, `new ${n}() isn't supported.`); return `${n}::new(${args(e)})`;
  }
  function args(e) {
    const sig = ck.getResolvedSignature(e), a = e.arguments || [], ps = (sig?.declaration?.parameters || []).filter(p => p.name.text !== "this"), user = isUser(sig?.declaration);
    const out = a.map((x, i) => { if (ts.isSpreadElement(x)) fail(x, "Rust functions take a fixed number of values. Pass the array itself."); const p = sig.parameters[i], t = p && ck.getTypeOfSymbolAtLocation(p, e); const s = coerce(x, t); return user && ps[i]?.initializer ? `Some(${s})` : s; });
    if (user && ts.isFunctionLike(sig.declaration)) for (let i = a.length; i < ps.length; i++) out.push("None"); return out.join(", ");
  }
  const fnReturn = () => { let n = ctx.fn; while (n && ts.isArrowFunction(n) && !n.type) n = enclosing(n); return n?.type; };
  function call(e, want) {
    const c = strip(e.expression), a = e.arguments;
    if (ts.isIdentifier(c) && !isUser(declOf(c))) {
      const x = a[0];
      switch (c.text) {
        case "ref": return isRef(x) ? raw(x) : "&" + wrap(x, raw(x)); case "mut": return isRef(x) ? raw(x) : "&mut " + wrap(x, raw(x));
        case "clone": return `${recv(x)}.clone()`; case "move": return "move " + ex(x); case "drop": return `drop(${raw(x)})`;
        case "Try": return `${raw(x)}?`; case "parse": return `${recv(x)}.parse::<${e.typeArguments ? rtype(e.typeArguments[0]) : "_"}>().map_err(|e| e.to_string())`;
        case "Ok": case "Err": { if (!x) return "Ok(())"; const t = typeArgs(ck.getContextualType(e) || typeOf(e))[c.text === "Ok" ? 0 : 1]; return `${c.text}(${coerce(x, t)})`; }
        case "range": { const k = elemKind(e); return `(${ex(a[0], k)}..${ex(a[1], k)})`; }
        case "spawn": return `std::thread::spawn(${ex(x)})`;
        case "match": { const arm = n => { const p = a[1].properties.find(p => p.name.text === n), f = p && strip(p.initializer); if (!f || !ts.isArrowFunction(f)) fail(e, `match needs { Ok: v => ..., Err: e => ... }`); const v = f.parameters[0] ? pattern(f.parameters[0].name) : "_"; const old = ctx; const b = ts.isBlock(f.body) ? (ctx = { ...ctx, fn: f }, fail(f.body, "Use a single expression in each match arm.")) : ex(f.body); ctx = old; return `${n}(${v}) => ${isStatementCall(f.body) ? `{ ${b}; }` : isStrT(typeOf(f.body)) ? ownText(strip(f.body)) : b},`; }; return `match ${raw(x)} {\n${arm("Ok")}\n${arm("Err")}\n}`; }
      }
    }
    if (ts.isPropertyAccessExpression(c)) {
      const o = strip(c.expression), m = c.name.text;
      if (ts.isIdentifier(o) && o.text === "console") return `${m === "error" ? "eprintln" : "println"}!(${a.length ? format(a) : ""})`;
      if (ts.isIdentifier(o) && o.text === "Math") { const k = a.map(numKind).find(Boolean) || want || "f64"; if (m === "pow") return power(a[0], a[1], k); const s = strip(a[0]); return `${ts.isNumericLiteral(s) ? numLit(s.text, k) + "_" + k : !numKind(s) ? `(${wrap(s, ex(s, k))} as ${k})` : wrap(s, ex(s, k))}.${m}(${a[1] ? ex(a[1], k) : ""})`; }
      if (ts.isIdentifier(o) && WRAP[o.text] && !isUser(declOf(o))) { const w = WRAP[o.text]; if (m === "new") { return `${w}::new(${val(a[0], unmark(ck.getContextualType(e), a[0]))})`; } return `${w}::${snake(m)}(${isRef(a[0]) ? "" : "&"}${raw(a[0])})`; }
      if (e.questionDotToken || c.questionDotToken) { const r = ck.getReturnTypeOfSignature(ck.getResolvedSignature(e)); return `${recv(o)}.as_ref().${nullable(nonNull(r)) ? "and_then" : "map"}(|it| it.${snake(m)}(${args(e)}))`; }
      const d = declOf(c.name);
      if (isUser(d)) {
        if (ts.isIdentifier(o) && isUser(declOf(o)) && ts.isClassDeclaration(declOf(o))) return `${o.text}::${snake(m)}(${args(e)})`;
        if (isOpt(o)) fail(o, `"${o.getText(sf)}" may be empty. Check it first with if (${o.getText(sf)} !== null), or use ?. or !`);
        if (ts.isPropertySignature(d) || ts.isPropertyDeclaration(d)) return `(${recv(o)}.${snake(m)})(${args(e)})`; return `${recv(o)}.${snake(m)}(${args(e)})`;
      }
      return std(e, o, m, a);
    }
    if (!ts.isIdentifier(c)) return `(${ex(c)})(${args(e)})`; return `${raw(c)}(${args(e)})`;
  }
  const unmark = (t, x) => { if (!t) return typeOf(x); const want = isStrT(typeOf(x)) || ts.isObjectLiteralExpression(strip(x)) || ts.isNumericLiteral(strip(x)) || ts.isArrayLiteralExpression(strip(x)); if (!want) return undefined; const u = parts(nonNull(t)).filter(p => !(p.symbol?.name === "__type" && !isUser(p.symbol.declarations?.[0]))); const w = u.find(p => ["RefCell", "Mutex"].includes(p.symbol?.name) && !isUser(p.symbol.declarations[0])); return w && !has(t, "__rc") && !has(t, "__arc") ? ck.getTypeArguments(w)[0] : isNum(t) ? t : u[0]; };
  const isStatementCall = b => { const t = typeOf(b); return !!(t.flags & F.Void); };

  function callback(f, simple, owned) { // prints an array callback; items that aren't simple values arrive borrowed
    f = strip(f); if (!ts.isArrowFunction(f)) return raw(f); if (!owned) f.parameters.forEach(p => { if (ts.isIdentifier(p.name) && !simple) refSyms.add(sym(p.name)); if (!ts.isIdentifier(p.name)) p.name.elements.forEach(x => refSyms.add(sym(x.name))); }); return arrow(f);
  }
  function std(e, o, m, a) {
    const t = typeOf(o), r = recv(o), v = i => args1(e, i);
    if (named(t, "RefCell") || named(t, "Mutex") || named(t, "JoinHandle")) { const s = `${r}.${snake(m)}(${args(e)})`; return m === "lock" || m === "join" ? s + ".unwrap()" : s; }
    if (named(t, "Result")) { if (m === "ok") return `${r}.ok()`; return `${r}.${snake(m)}(${args(e)})`; }
    if (isArr(t)) {
      const et = elemT(t), simple = isPrim(et), it = simple ? `${r}.iter().copied()` : `${r}.iter()`, key = i => borrowed(a[i], simple && elemKind(o));
      const isRange = ts.isCallExpression(o) && ts.isIdentifier(o.expression) && o.expression.text === "range", src = isRange ? r : it, own = simple || isRange;
      const f = a[0] && strip(a[0]), P = f && ts.isArrowFunction(f) && f.parameters[0] ? f.parameters[0].name : null;
      const pat = s => own ? s.replace(/^\|([^|:]+)\|/, "|&$1|") : s; // filter/find hand out one more borrow
      switch (m) {
        case "push": case "unshift": case "insert": { const i = m === "insert" ? 1 : 0, x = simple && isNum(et) ? ex(a[i], rs(et) || elemKind(o)) : v(i); return m === "push" ? `${r}.push(${x})` : `${r}.insert(${m === "insert" ? v(0) : 0}, ${x})`; }
        case "pop": case "reverse": case "clear": return `${r}.${m}()`; case "isEmpty": return `${r}.is_empty()`; case "remove": return `${r}.remove(${v(0)})`;
        case "shift": return `(if ${r}.is_empty() { None } else { Some(${r}.remove(0)) })`;
        case "get": return `${r}.get(${v(0)}).cloned()`; case "first": case "last": return `${r}.${m}().cloned()`;
        case "includes": return isStrT(et) && !rs(et) ? `${r}.iter().any(|it| it == ${textRef(strip(a[0]))})` : `${r}.contains(${key(0)})`; case "indexOf": return `${r}.iter().position(|it| it == ${key(0)})`;
        case "join": return `${r}.iter().map(|it| it.to_string()).collect::<Vec<_>>().join(${v(0)})`;
        case "slice": return `${r}[${v(0)}..${a[1] ? ex(a[1], "usize") : ""}].to_vec()`; case "concat": return `[${wrap(o, raw(o))}.as_slice(), ${raw(a[0])}.as_slice()].concat()`;
        case "sort": {
          if (!f) return FLOATS.has(elemKind(o)) && isNum(et) ? `${r}.sort_by(|a, b| a.total_cmp(b))` : `${r}.sort()`;
          const b = f.body && strip(f.body); if (!ts.isArrowFunction(f) || !ts.isBinaryExpression(b) || b.operatorToken.kind !== K.MinusToken) fail(f, "Write the sort like (a, b) => a.age - b.age"); f.parameters.forEach(p => refSyms.add(sym(p.name)));
          return `${r}.sort_by(|${f.parameters.map(p => snake(p.name.text)).join(", ")}| ${recv(b.left)}.partial_cmp(${borrowed(b.right)}).unwrap())`;
        }
        case "map": { if (f && ts.isArrowFunction(f) && f.parameters.length === 2) { const cb = callback(f, own).replace(/^\|([^|]+), ([^|]+)\|/, "|($2, $1)|"); return `${src}.enumerate().map(${cb}).collect::<Vec<_>>()`; } return `${src}.map(${callback(a[0], own)}).collect::<Vec<_>>()`; }
        case "filter": return `${src}.filter(${pat(callback(a[0], own))})${own ? "" : ".cloned()"}.collect::<Vec<_>>()`;
        case "find": return `${src}.find(${pat(callback(a[0], own))})${own ? "" : ".cloned()"}`; case "findIndex": return `${src}.position(${callback(a[0], own)})`;
        case "forEach": return `${src}.for_each(${callback(a[0], own)})`; case "some": return `${src}.any(${callback(a[0], own)})`; case "every": return `${src}.all(${callback(a[0], own)})`;
        case "reduce": { const k = numKind(e); if (ts.isArrowFunction(f) && f.parameters[1] && !own) refSyms.add(sym(f.parameters[1].name)); const start = isNum(typeOf(a[1])) ? (ts.isNumericLiteral(strip(a[1])) ? `${numLit(strip(a[1]).text, k)}_${k}` : ex(a[1], k)) : isStrT(typeOf(a[1])) ? ownText(strip(a[1])) : ex(a[1]); return `${src}.fold(${start}, ${arrow(f)})`; }
      }
    }
    if (named(t, "Map") || named(t, "Set")) {
      const kt = typeArgs(t)[0], key = a[0] && (isStrT(kt) && !rs(kt) ? textRef(strip(a[0])) : borrowed(a[0], rs(kt)));
      switch (m) { case "get": return `${r}.get(${key}).cloned()`; case "set": return `${r}.insert(${v(0)}, ${v(1)})`; case "add": return `${r}.insert(${v(0)})`; case "has": return `${r}.contains${named(t, "Map") ? "_key" : ""}(${key})`; case "delete": return `${r}.remove(${key})`; case "clear": return `${r}.clear()`; case "keys": return `${r}.keys().cloned().collect::<Vec<_>>()`; case "values": return `${r}.${named(t, "Map") ? "values" : "iter"}().cloned().collect::<Vec<_>>()`; case "entries": return `${r}.iter().map(|(k, v)| (k.clone(), v.clone())).collect::<Vec<_>>()`; }
    }
    if (isStrT(t)) {
      const s = ts.isStringLiteralLike(o) ? rstr(o.text) : r;
      switch (m) { case "toUpperCase": return `${s}.to_uppercase()${rs(t) === "char" ? ".to_string()" : ""}`; case "toLowerCase": return `${s}.to_lowercase()${rs(t) === "char" ? ".to_string()" : ""}`; case "trim": return `${s}.trim().to_string()`; case "repeat": return `${s}.repeat(${v(0)})`; case "split": return `${s}.split(${v(0)}).map(|it| it.to_string()).collect::<Vec<_>>()`; case "includes": return `${s}.contains(${v(0)})`; case "startsWith": return `${s}.starts_with(${v(0)})`; case "endsWith": return `${s}.ends_with(${v(0)})`; case "replaceAll": return `${s}.replace(${v(0)}, ${v(1)})`; case "chars": return `${s}.chars().collect::<Vec<_>>()`; case "isEmpty": return `${s}.is_empty()`; case "toString": return `${s}.to_string()`; }
    }
    if (m === "toString") return `${r}.to_string()`; if (m === "toFixed") return `format!("{:.${strip(a[0]).text ?? fail(a[0], "toFixed needs a fixed number.")}}", ${ex(o)})`;
    fail(e, `.${m}() isn't supported yet.`);
  }
  const args1 = (e, i) => { const sig = ck.getResolvedSignature(e), p = sig.parameters[i]; return coerce(e.arguments[i], ck.getTypeOfSymbolAtLocation(p, e)); };
  const borrowed = (x, k) => { x = strip(x); return isRef(x) ? raw(x) : "&" + wrap(x, ts.isStringLiteralLike(x) ? ex(x) : ex(x, k || undefined)); };

  // ---------------- statements ----------------
  const body = b => b.statements.map((s, i) => stmt(s, i === b.statements.length - 1 && isFnBody(b))).join("");
  const isFnBody = b => ts.isFunctionLike(b.parent) || b.parent === sf;
  const block = s => ts.isBlock(s) ? s.statements.map(x => stmt(x)).join("") : stmt(s);
  const contains = (n, f) => { let hit = false; walk(n, x => { if (f(x)) hit = true; }); return hit; };
  const changes = (n, s) => contains(n, x => (isAssign(x) && rootOf(x.left).kind === K.Identifier && sym(rootOf(x.left)) === s) || ((ts.isPrefixUnaryExpression(x) || ts.isPostfixUnaryExpression(x)) && [K.PlusPlusToken, K.MinusMinusToken].includes(x.operator) && sym(rootOf(x.operand)) === s) || (ts.isCallExpression(x) && ((ts.isPropertyAccessExpression(x.expression) && sym(rootOf(x.expression.expression)) === s && (MUTATING.has(x.expression.name.text) || mutMethods.has(declOf(x.expression.name)))) || (x.arguments.some(q => sym(rootOf(q)) === s && mutated.has(s) && !isPrim(typeOf(q)))))));
  function stmt(n, last) { try { return stmt1(n, last); } catch (e) { errors.push(e instanceof CompileError ? { ...at(e.node), msg: e.message } : { ...at(n), msg: "ts2rs itself broke on this line, so this is a bug in the compiler: " + e.message }); return ""; } }
  const withNarrow = (key, map, f) => { const old = ctx; ctx = { ...ctx, narrow: new Map(ctx.narrow).set(key, map) }; try { return f(); } finally { ctx = old; } };
  function variantPat(obj, x, scope) { // only names the fields that the code really uses
    const key = keyOf(obj), map = new Map(), pre = ts.isIdentifier(strip(obj)) ? snake(strip(obj).text) : "it";
    walk(scope, n => { if (ts.isPropertyAccessExpression(n) && keyOf(n.expression) === key && n.name.text !== x.e.tag && x.fields.some(f => f.name.text === n.name.text)) map.set(n.name.text, `${pre}_${n.name.text.replace(/([A-Z])/g, "_$1").toLowerCase()}`); });
    const fs = [...map].map(([f, b]) => `${snake(f)}: ${b}`), all = map.size === x.fields.length; return { key, map, pat: `${x.e.name}::${x.rust}` + (x.fields.length ? ` { ${fs.concat(all ? [] : [".."]).join(", ")} }` : "") };
  }
  const scrut = (obj, scope) => { obj = strip(obj); const root = rootOf(obj), w = contains(scope, q => (isAssign(q) && keyOf(rootOf(q.left)) === keyOf(root)) || (ts.isCallExpression(q) && ts.isPropertyAccessExpression(q.expression) && keyOf(rootOf(q.expression.expression)) === keyOf(root) && MUTATING.has(q.expression.name.text) && q.expression.expression !== root)); return isRef(obj) && ts.isIdentifier(obj) ? (w ? `&mut *${raw(obj)}` : raw(obj)) : obj.kind === K.ThisKeyword ? "self" : (w ? "&mut " : "&") + raw(obj); };

  function stmtExpr(e) {
    e = strip(e);
    if (isAssign(e)) {
      const l = strip(e.left), op = e.operatorToken.kind, o = ts.tokenToString(op);
      let left = ts.isIdentifier(l) || ts.isPropertyAccessExpression(l) || ts.isElementAccessExpression(l) ? raw(l) : fail(l, "Can't assign to this."); if (isRef(l) && !(ts.isIdentifier(l) && mutated.has(sym(l)) && has(ck.getTypeOfSymbol(sym(l)), "__ref"))) left = "*" + left;
      if (op === K.EqualsToken) { const lt = declaredType(l); return `${left} = ${isNum(lt) && !nullable(lt) ? ex(e.right, numKind(l)) : isRefT(lt) && has(lt, "__mut") ? ex(e.right) : coerce(e.right, lt)}`; }
      if (op === K.PlusEqualsToken && isStrT(typeOf(l))) { const r = strip(e.right); return isNum(typeOf(r)) || rs(typeOf(r)) === "char" ? `${raw(l)}.push_str(&${ex(r)}.to_string())` : `${raw(l)}.push_str(${textRef(r)})`; }
      if (op === K.AsteriskAsteriskEqualsToken || op === K.QuestionQuestionEqualsToken || op === K.BarBarEqualsToken || op === K.AmpersandAmpersandEqualsToken || op === K.GreaterThanGreaterThanGreaterThanEqualsToken) fail(e, `${o} isn't supported.`);
      return `${left} ${o} ${ex(e.right, numKind(l))}`;
    }
    if ((ts.isPrefixUnaryExpression(e) || ts.isPostfixUnaryExpression(e)) && [K.PlusPlusToken, K.MinusMinusToken].includes(e.operator)) return `${isRef(e.operand) ? "*" : ""}${raw(e.operand)} ${e.operator === K.PlusPlusToken ? "+=" : "-="} ${numLit("1", numKind(e.operand))}`;
    return ex(e);
  }
  function errValue(e) { e = strip(e); if (ts.isNewExpression(e) && e.expression.getText(sf) === "Error") e = strip(e.arguments[0]); return e; }
  const nullTest = c => { c = strip(c); if (!ts.isBinaryExpression(c)) return null; const r = strip(c.right); if (!(r.kind === K.NullKeyword || (ts.isIdentifier(r) && r.text === "undefined"))) return null; const ne = [K.ExclamationEqualsEqualsToken, K.ExclamationEqualsToken].includes(c.operatorToken.kind); return { v: strip(c.left), ne }; };
  const ends = s => { const l = ts.isBlock(s) ? s.statements[s.statements.length - 1] : s; return !!l && (ts.isReturnStatement(l) || ts.isThrowStatement(l) || ts.isBreakStatement(l) || ts.isContinueStatement(l)); };
  const unwrapping = (s, f) => { unwrapped.add(s); try { return f(); } finally { unwrapped.delete(s); } };

  function stmt1(n, last) {
    const m = M(n);
    if (ts.isVariableStatement(n)) return n.declarationList.declarations.map(d => m + variable(d) + "\n").join("");
    if (ts.isExpressionStatement(n)) return m + stmtExpr(n.expression) + (ts.isTaggedTemplateExpression(n.expression) && /[;}]\s*$/.test(rawRust(n.expression)) ? "" : ";") + "\n";
    if (ts.isReturnStatement(n)) {
      const rt = ctx.fn && (ctx.fn.type ? typeOf(ctx.fn.type) : ck.getReturnTypeOfSignature(ck.getSignatureFromDeclaration(ctx.fn))); let v = n.expression ? coerce(n.expression, rt) : "";
      if (v.startsWith("match ") && !last) v = `(${v})`; return m + (last && v ? v : `return${v ? " " + v : ""};`) + "\n";
    }
    if (ts.isThrowStatement(n)) { const e = errValue(n.expression), r = fnReturn(); if (r && ts.isTypeReferenceNode(r) && r.typeName.getText(sf) === "Result") return `${m}return Err(${coerce(e, typeOf(r.typeArguments[1]))});\n`; return `${m}panic!("{}", ${show(e)});\n`; }
    if (ts.isIfStatement(n)) return m + ifStmt(n) + "\n";
    if (ts.isWhileStatement(n)) {
      const c = strip(n.expression), nt = nullTest(c), head = c.kind === K.TrueKeyword ? "loop" : null;
      if (nt && nt.ne && ts.isBinaryExpression(nt.v) && isAssign(nt.v)) { const s = sym(nt.v.left); return `${m}while let Some(${mutated.has(s) && changes(n.statement, s) ? "mut " : ""}${snake(nt.v.left.text)}) = ${raw(nt.v.right)} {\n${unwrapping(s, () => inLoop(n, {}, () => block(n.statement)))}}\n`; }
      return `${m}${label(n)}${head || "while " + cond(c)} {\n${inLoop(n, {}, () => block(n.statement))}}\n`;
    }
    if (ts.isDoStatement(n)) { if (contains(n.statement, ts.isContinueStatement)) fail(n, "continue inside do/while isn't supported. Use while (true)."); return `${m}${label(n)}loop {\n${inLoop(n, {}, () => block(n.statement))}if !(${cond(n.expression)}) { break; }\n}\n`; }
    if (ts.isForOfStatement(n)) return forOf(n, m);
    if (ts.isForStatement(n)) return forLoop(n, m);
    if (ts.isSwitchStatement(n)) return m + switchStmt(n) + "\n";
    if (ts.isBlock(n)) return `${m}{\n${block(n)}}\n`;
    if (ts.isLabeledStatement(n)) return stmt1(n.statement);
    if (ts.isBreakStatement(n) || ts.isContinueStatement(n)) { const isB = ts.isBreakStatement(n), top = ctx.loops[ctx.loops.length - 1]; if (n.label) return `${m}${isB ? "break" : "continue"} '${snake(n.label.text)};\n`; if (isB && top === "switch") fail(n, "break is only allowed as the last line of a case."); const L = [...ctx.loops].reverse().find(x => x !== "switch") || {}; return m + (isB ? `break${L.brk ? " " + L.brk : ""};` : L.cont ? `break ${L.cont};` : "continue;") + "\n"; }
    if (ts.isFunctionDeclaration(n)) return func(n);
    if (ts.isClassDeclaration(n) || ts.isInterfaceDeclaration(n) || ts.isTypeAliasDeclaration(n) || ts.isEnumDeclaration(n)) return declaration(n);
    if (ts.isEmptyStatement(n)) return "";
    if (ts.isTryStatement(n)) fail(n, "Rust has no try/catch. Return a Result, then use Try(...) or match(...)."); fail(n, `This isn't supported yet: ${K[n.kind]}.`);
  }
  const label = n => ts.isLabeledStatement(n.parent) ? `'${snake(n.parent.label.text)}: ` : "";
  const inLoop = (n, info, f) => { const old = ctx; ctx = { ...ctx, loops: [...ctx.loops, info] }; try { return f(); } finally { ctx = old; } };
  function variable(d) {
    const i = d.initializer, id = ts.isIdentifier(d.name), s = id && sym(d.name), t = d.type && typeOf(d.type);
    const guard = i && ts.isCallExpression(strip(i)) && ts.isPropertyAccessExpression(strip(i).expression) && /^(borrowMut|lock)$/.test(strip(i).expression.name.text), mu = id && ((mutated.has(s) && !(isRefT(ck.getTypeOfSymbol(s)))) || guard) ? "mut " : "";
    const ty = d.type ? ": " + rtype(d.type) : ""; if (!i) return `let ${mutated.has(s) ? "mut " : ""}${pattern(d.name)}${ty};`;
    if (ts.isArrowFunction(strip(i))) return `let ${mu}${pattern(d.name)}${ty} = ${ty ? coerce(i, t) : ex(i)};`;
    let v; if (t) v = coerce(i, t); else { const x = strip(i), it = declaredType(x); v = isStrT(it) && !isOpt(x) && rs(it) !== "char" && !litEnum(it) ? (ts.isStringLiteralLike(x) ? ownText(x) : raw(x)) : isOpt(x) || isRefT(it) ? raw(x) : ex(x); if (isRef(x) && !isRefT(it) && !isPrim(it) && id) refSyms.add(s); }
    return `let ${mu}${pattern(d.name)}${ty} = ${v};`;
  }
  function ifStmt(n) {
    const c = strip(n.expression), nt = nullTest(c), other = () => !n.elseStatement ? "" : ts.isIfStatement(n.elseStatement) ? " else " + ifStmt(n.elseStatement) : ` else {\n${block(n.elseStatement)}}`;
    if (nt && ts.isIdentifier(nt.v)) {
      const s = sym(nt.v), name = snake(nt.v.text), mu = x => changes(x, s) ? "mut " : "", copy = isCopy(ck.getTypeOfSymbol(s));
      if (nt.ne) return `if let Some(${mu(n.thenStatement)}${name}) = ${name} {\n${unwrapping(s, () => block(n.thenStatement))}}${other()}`;
      if (n.elseStatement && !ts.isIfStatement(n.elseStatement)) return `if let Some(${mu(n.elseStatement)}${name}) = ${name} {\n${unwrapping(s, () => block(n.elseStatement))}} else {\n${block(n.thenStatement)}}`;
      if (!n.elseStatement && ends(n.thenStatement)) { const r = `let Some(${mutated.has(s) ? "mut " : ""}${name}) = ${name} else {\n${block(n.thenStatement)}};`; unwrapped.add(s); return r; }
    }
    if (nt && nt.ne && ts.isPropertyAccessExpression(nt.v) && contains(n.thenStatement, x => ts.isPropertyAccessExpression(x) && keyOf(x) === keyOf(nt.v))) { // this.next !== null : borrow what is inside
      const par = keyOf(nt.v.expression), b = snake(nt.v.name.text), w = contains(n.thenStatement, q => (isAssign(q) && strip(q.left) !== nt.v && keyOf(q.left).startsWith(keyOf(nt.v))) || (ts.isCallExpression(q) && ts.isPropertyAccessExpression(q.expression) && keyOf(q.expression.expression).startsWith(keyOf(nt.v)) && (MUTATING.has(q.expression.name.text) || mutMethods.has(declOf(q.expression.name)))));
      return `if let Some(${b}) = &${w ? "mut " : ""}${raw(nt.v)} {\n${withNarrow(par, new Map(ctx.narrow.get(par) || []).set(nt.v.name.text, b), () => { const s = sym(nt.v.name); return unwrapProp(s, () => block(n.thenStatement)); })}}${other()}`;
    }
    if (ts.isBinaryExpression(c) && c.operatorToken.kind === K.EqualsEqualsEqualsToken) { const v = tagTest(strip(c.left), strip(c.right)); if (v) { const p = variantPat(v.obj, v.x, n.thenStatement); if (p.map.size) return `if let ${p.pat} = ${scrut(v.obj, n.thenStatement)} {\n${withNarrow(p.key, p.map, () => block(n.thenStatement))}}${other()}`; } }
    return `if ${cond(c)} {\n${block(n.thenStatement)}}${other()}`;
  }
  const propOpen = new Set(); const unwrapProp = (s, f) => { propOpen.add(s); try { return f(); } finally { propOpen.delete(s); } };
  function forOf(n, m) {
    const d = n.initializer.declarations[0], x = strip(n.expression), t = typeOf(x), id = ts.isIdentifier(d.name), s = id && sym(d.name), b = () => inLoop(n, {}, () => block(n.statement)), L = m + label(n);
    if (isStrT(t)) fail(x, "Use text.chars() to loop over text.");
    const call = ts.isCallExpression(x) && (ts.isPropertyAccessExpression(x.expression) ? x.expression.name.text : x.expression.text), names = () => d.name.elements.filter(q => q.name).forEach(q => refSyms.add(sym(q.name)));
    if (call === "range") return `${L}for ${mutated.has(s) ? "mut " : ""}${pattern(d.name)} in ${raw(x)} {\n${b()}}\n`;
    if (call === "entries" && !id) { names(); return `${L}for ${pattern(d.name)} in ${recv(x.expression.expression)}.iter() {\n${b()}}\n`; }
    if (call === "chars") return `${L}for ${pattern(d.name)} in ${recv(x.expression.expression)}.chars() {\n${b()}}\n`;
    const et = elemT(t); if (!id) { names(); return `${L}for ${pattern(d.name)} in ${recv(x)}.iter() {\n${b()}}\n`; }
    if (isPrim(et)) return `${L}for ${mutated.has(s) ? "mut " : ""}${snake(d.name.text)} in ${recv(x)}.iter().copied() {\n${b()}}\n`; refSyms.add(s); return `${L}for ${snake(d.name.text)} in ${recv(x)}.${mutated.has(s) ? "iter_mut" : "iter"}() {\n${b()}}\n`;
  }
  function forLoop(n, m) {
    const d = n.initializer && ts.isVariableDeclarationList(n.initializer) && n.initializer.declarations.length === 1 && n.initializer.declarations[0], c = n.condition && strip(n.condition), inc = n.incrementor && strip(n.incrementor);
    if (d && d.initializer && c && ts.isBinaryExpression(c) && inc) {
      const s = sym(d.name), is = x => ts.isIdentifier(x) && sym(x) === s, op = c.operatorToken.kind, bound = strip(c.right), k = (d.type && (rs(typeOf(d.type)) || "f64")) || numKind(d.initializer) || (contains(c.left, is) && op !== K.GreaterThanEqualsToken && op !== K.GreaterThanToken && numKind(bound)) || "i32";
      if (!d.type) counterKind.set(s, k);
      const step = (ts.isPrefixUnaryExpression(inc) || ts.isPostfixUnaryExpression(inc)) && is(inc.operand) ? (inc.operator === K.PlusPlusToken ? 1 : -1) : ts.isBinaryExpression(inc) && is(inc.left) && inc.operatorToken.kind === K.PlusEqualsToken && ts.isNumericLiteral(inc.right) ? Number(inc.right.text) : 0;
      const root = x => { const ids = []; walk(x, q => { if (ts.isIdentifier(q) || q.kind === K.ThisKeyword) ids.push(q); }); return ids; }, stable = !contains(bound, q => ts.isCallExpression(q)) && root(bound).every(q => q.kind === K.ThisKeyword ? !contains(n.statement, z => (isAssign(z) && rootOf(z.left).kind === K.ThisKeyword) || (ts.isCallExpression(z) && ts.isPropertyAccessExpression(z.expression) && rootOf(z.expression.expression).kind === K.ThisKeyword)) : (ts.isPropertyAccessExpression(q.parent) && q.parent.name === q) || !changes(n.statement, sym(q)));
      if (is(strip(c.left)) && stable && !changes(n.statement, s) && !FLOATS.has(k) && step) {
        const a = ex(d.initializer, k), b = ex(bound, k), p = (x, q) => ts.isNumericLiteral(strip(q)) || ts.isIdentifier(strip(q)) || ts.isPropertyAccessExpression(strip(q)) ? x : `(${x})`; let r = null;
        if (step > 0 && op === K.LessThanToken) r = `${p(a, d.initializer)}..${p(b, bound)}`; if (step > 0 && op === K.LessThanEqualsToken) r = `${p(a, d.initializer)}..=${p(b, bound)}`; if (r && step > 1) r = `(${r}).step_by(${step})`; if (step === -1 && op === K.GreaterThanEqualsToken) r = `(${p(b, bound)}..=${p(a, d.initializer)}).rev()`; if (step === -1 && op === K.GreaterThanToken) r = `(${p(b, bound)} + 1..=${p(a, d.initializer)}).rev()`;
        if (r) return `${m}${label(n)}for ${snake(d.name.text)} in ${r} {\n${inLoop(n, {}, () => block(n.statement))}}\n`;
      }
    }
    const hasC = contains(n.statement, ts.isContinueStatement), id = ++labelN, info = hasC ? { brk: `'loop${id}`, cont: `'step${id}` } : {};
    const init = !n.initializer ? "" : ts.isVariableDeclarationList(n.initializer) ? n.initializer.declarations.map(q => { const k = counterKind.get(sym(q.name)); return m + (k && !q.type ? `let mut ${snake(q.name.text)}: ${k} = ${ex(q.initializer, k)};` : variable(q)) + "\n"; }).join("") : m + stmtExpr(n.initializer) + ";\n";
    const b = inLoop(n, info, () => block(n.statement)); return `${m}{\n${init}${m}${hasC ? `'loop${id}: ` : label(n)}${c ? "while " + cond(c) : "loop"} {\n${hasC ? `'step${id}: {\n${b}}\n` : b}${inc ? m + stmtExpr(inc) + ";\n" : ""}}\n}\n`;
  }
  function switchStmt(n) {
    const x = strip(n.expression), cs = n.caseBlock.clauses, groups = []; let open = [];
    for (const c of cs) { open.push(c); if (c.statements.length || c === cs[cs.length - 1]) { groups.push({ labels: open, body: c.statements, c }); open = []; } }
    const v = ts.isPropertyAccessExpression(x) && variantFor(declaredType(x.expression)), tag = v && v.e.tag === x.name.text, xt = declaredType(x), en = litEnum(xt), text = !en && isStrT(xt) && rs(xt) !== "char";
    const flat = b => { let s = [...b]; if (s.length === 1 && ts.isBlock(s[0])) s = [...s[0].statements]; return s; };
    const arms = groups.map((g, i) => {
      let s = flat(g.body); if (s.length && ts.isBreakStatement(s[s.length - 1]) && !s[s.length - 1].label) s.pop(); else if (i < groups.length - 1 && !(s.length && (ends(s[s.length - 1]) || contains(s[s.length - 1], ts.isReturnStatement)))) fail(g.c, "Every case needs a break or return. Rust never falls through.");
      const run = () => inLoop(n, "switch", () => s.map(q => stmt(q)).join("")), def = g.labels.some(ts.isDefaultClause); if (def) return `_ => {\n${run()}}\n`;
      if (tag) { const xs = g.labels.map(l => v.e.variants.find(q => q.value === strip(l.expression).text)); if (xs.length > 1) return `${xs.map(q => `${q.e.name}::${q.rust}${q.fields.length ? " { .. }" : ""}`).join(" | ")} => {\n${run()}}\n`; const p = variantPat(x.expression, xs[0], g.c); return `${M(g.c)}${p.pat} => {\n${withNarrow(p.key, p.map, run)}}\n`; }
      return `${M(g.c)}${g.labels.map(l => { const q = strip(l.expression); return en ? `${en.name}::${pascal(q.text)}` : text ? rstr(q.text) : rs(xt) === "char" ? ex(q, "char") : ex(q, numKind(x)); }).join(" | ")} => {\n${run()}}\n`;
    });
    const full = cs.some(ts.isDefaultClause) || (tag ? v.e.variants.length === cs.length : en ? en.lits.length === cs.length : false) || (flagAll(xt, F.EnumLike) && parts(xt).length === cs.length);
    return `match ${tag ? scrut(x.expression, n.caseBlock) : text ? (isBorrowedText(x) && isRefT(xt) || rs(xt) === "str" ? raw(x) : `${raw(x)}.as_str()`) : ex(x)} {\n${arms.join("")}${full ? "" : "_ => {}\n"}}`;
  }

  // ---------------- functions, classes, types ----------------
  function func(n, o = {}) {
    if (n.modifiers?.some(m => m.kind === K.AsyncKeyword)) fail(n, "async functions aren't supported yet."); if (n.asteriskToken) fail(n, "Generator functions aren't supported.");
    const ps = [], pre = [], own = n.parameters.find(p => p.name.text === "this"); if (o.self) ps.push(own?.type && /^Own\b/.test(own.type.getText(sf)) ? (mutMethods.has(n) ? "mut self" : "self") : mutMethods.has(n) ? "&mut self" : "&self");
    for (const p of n.parameters) {
      if (p === own) continue; if (p.dotDotDotToken) fail(p, "Rust has no ...rest parameters. Take an array instead."); const s = sym(p.name), t = p.type, isFnMut = t && ts.isTypeReferenceNode(t) && t.typeName.getText(sf) === "FnMut"; if (!t && !p.initializer) fail(p, "Write the type of this parameter.");
      const mu = (mutated.has(s) && !isRefT(ck.getTypeOfSymbol(s))) || isFnMut ? "mut " : "", ty = t ? rtype(t, "param") : inferredInit(p.initializer);
      if (p.initializer) { ps.push(`${snake(p.name.text)}: Option<${ty}>`); const k = snake(p.name.text), v = coerce(p.initializer, t ? typeOf(t) : undefined); pre.push(`${M(p)}let ${mu}${k} = ${k}.${/^[\w.]+$/.test(v) ? `unwrap_or(${v})` : `unwrap_or_else(|| ${v})`};\n`); }
      else ps.push(`${mu}${pattern(p.name)}: ${p.questionToken ? `Option<${rtype(t)}>` : ty}`);
    }
    const sig = ck.getSignatureFromDeclaration(n), ret = n.type ? (n.type.kind === K.VoidKeyword ? "()" : rtype(n.type)) : inferred(ck.getReturnTypeOfSignature(sig), n.name || n), head = `${M(n)}${o.pub === false ? "" : "pub "}fn ${snake(n.name.text)}${generics(n)}(${ps.join(", ")})${ret === "()" ? "" : " -> " + ret}`;
    if (!n.body) return head + ";\n"; const old = ctx; ctx = { fn: n, ownThis: !!own, ctor: null, loops: [], narrow: new Map() }; try { return `${head} {\n${pre.join("")}${body(n.body)}}\n\n`; } finally { ctx = old; }
  }
  const inferredInit = e => { const t = typeOf(e); return isNum(t) ? numKind(e) || "f64" : isBool(t) ? "bool" : isStrT(t) ? "String" : ts.isNewExpression(e) && (WRAP[e.expression.text] || structs.has(e.expression.text)) ? `${WRAP[e.expression.text] || e.expression.text}${e.typeArguments ? `<${e.typeArguments.map(x => rtype(x)).join(", ")}>` : ""}` : fail(e, "Write the type here."); };
  const info = new Map(); // struct/enum name -> text of all field types, used to pick derives
  function derives(name, n) {
    const reach = (x, seen = new Set()) => { if (seen.has(x)) return ""; seen.add(x); const t = info.get(x) || ""; return t + " " + [...info.keys()].filter(k => k !== x && new RegExp(`\\b${k}\\b`).test(t)).map(k => reach(k, seen)).join(" "); }, t = reach(name), d = [];
    if (!/\bdyn\b|Mutex|JoinHandle|&mut /.test(t)) d.push("Debug", "Clone", "PartialEq"); else if (!/dyn|JoinHandle/.test(t)) d.push("Debug"); if (d.length > 1 && !/\bf(32|64)\b|HashMap|HashSet|RefCell/.test(t)) d.push("Eq", "Hash"); for (const x of jsdocDerives(n)) if (!d.includes(x)) d.push(x); return d.length ? `#[derive(${d.join(", ")})]\n` : "";
  }
  const fieldType = m => { if (!m.type && !m.initializer) fail(m, "Write the type of this field."); const t = m.type ? rtype(m.type) : inferredInit(m.initializer); return m.questionToken ? `Option<${t}>` : t; };
  const isStatic = m => !!(ts.getCombinedModifierFlags(m) & ts.ModifierFlags.Static);
  const classFields = n => { const c = n.members.find(ts.isConstructorDeclaration), pp = c ? c.parameters.filter(p => ts.isParameterPropertyDeclaration(p, c)) : []; return [...pp, ...n.members.filter(m => ts.isPropertyDeclaration(m) && !isStatic(m))]; };
  function gather(n) { try {
    if (ts.isTypeAliasDeclaration(n)) { const e = enums.get(n.name.text); if (e) info.set(e.name, e.lits ? "" : e.variants.flatMap(v => v.fields.map(fieldType)).join(" ")); else if (ts.isTypeLiteralNode(n.type)) info.set(n.name.text, n.type.members.map(fieldType).join(" ")); }
    else if (ts.isInterfaceDeclaration(n) && structs.has(n.name.text)) info.set(n.name.text, n.members.map(fieldType).join(" ")); else if (ts.isClassDeclaration(n) && structs.has(n.name.text)) info.set(n.name.text, classFields(n).map(fieldType).join(" "));
  } catch (e) { if (!(e instanceof CompileError)) throw e; } }
  walk(sf, gather);

  function declaration(n) {
    const m = M(n), name = n.name.text, g = generics(n), u = generics(n, true);
    if (ts.isEnumDeclaration(n)) { const vs = n.members.map((x, i) => { if (x.initializer && ts.isStringLiteral(x.initializer)) return x.name.text; return x.name.text + (x.initializer ? ` = ${x.initializer.getText(sf)}` : ""); }); return `${m}#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]\npub enum ${name} { ${vs.join(", ")} }\n\n`; }
    const struct = ms => `${m}${derives(name, n)}pub struct ${name}${g} {\n${ms.map(f => `${M(f)}pub ${snake(f.name.text)}: ${fieldType(f)},\n`).join("")}}\n\n`;
    if (ts.isTypeAliasDeclaration(n)) {
      const e = enums.get(name); if (e?.lits) return `${m}#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]\npub enum ${name} { ${e.lits.map(pascal).join(", ")} }\n\n`;
      if (e) return `${m}${derives(name, n)}pub enum ${name}${g} {\n${e.variants.map(v => v.rust + (v.fields.length ? ` { ${v.fields.map(f => `${snake(f.name.text)}: ${fieldType(f)}`).join(", ")} }` : "") + ",\n").join("")}}\n\n`;
      if (ts.isTypeLiteralNode(n.type)) return struct(n.type.members); return `${m}pub type ${name}${g} = ${rtype(n.type)};\n\n`;
    }
    const heirs = (n.heritageClauses || []).flatMap(h => h.types);
    if (ts.isInterfaceDeclaration(n)) { if (!traits.has(name)) { if (heirs.length) fail(n, "Rust structs can't extend each other. Put one inside the other as a field."); return struct(n.members); } if (!n.members.every(ts.isMethodSignature)) fail(n, "An interface with methods becomes a Rust trait, and traits can't have fields. Use a method instead."); return `${m}pub trait ${name}${g}${heirs.length ? ": " + heirs.map(h => h.getText(sf)).join(" + ") : ""} {\n${n.members.map(x => func(x, { self: true, pub: false })).join("")}}\n\n`; }
    // class
    if (traits.has(name)) { if (n.members.some(x => !ts.isMethodDeclaration(x))) fail(n, "An abstract class becomes a Rust trait, so it can only have methods."); return `${m}pub trait ${name}${g} {\n${n.members.map(x => func(x, { self: !isStatic(x), pub: false })).join("")}}\n\n`; }
    const fields = classFields(n), ctor = n.members.find(ts.isConstructorDeclaration), methods = n.members.filter(x => ts.isMethodDeclaration(x) || ts.isGetAccessor(x)); if (n.members.some(ts.isSetAccessor)) fail(n, "Setters aren't supported. Use a normal method.");
    const impls = heirs.map(h => { const tn = h.expression.getText(sf), d = traits.get(tn); if (!d) fail(h, `Rust has no class inheritance. Make "${tn}" an interface or abstract class, or keep it as a field.`); return { h, tn, d, names: d.members.map(x => x.name.text) }; });
    let out = `${m}${derives(name, n)}pub struct ${name}${g} {\n${fields.map(f => `${M(f)}pub ${snake(f.name.text)}: ${fieldType(f)},\n`).join("")}}\n\n${m}impl${g} ${name}${u} {\n`;
    for (const f of n.members.filter(x => ts.isPropertyDeclaration(x) && isStatic(x))) out += `${M(f)}pub const ${f.name.text.toUpperCase() === f.name.text ? f.name.text : snake(f.name.text).toUpperCase()}: ${constType(f)} = ${constVal(f)};\n`;
    out += constructor(n, ctor, fields); for (const x of methods) if (!impls.some(i => i.names.includes(x.name.text))) out += func(x, { self: !isStatic(x) }); out += "}\n\n";
    for (const i of impls) out += `${M(i.h)}impl${g} ${i.h.getText(sf)} for ${name}${u} {\n${methods.filter(x => i.names.includes(x.name.text)).map(x => func(x, { self: true, pub: false })).join("")}}\n\n`;
    if (methods.some(x => x.name.text === "toString")) out += `${m}impl${g} std::fmt::Display for ${name}${u} {\nfn fmt(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result { f.write_str(&${name}::to_string(self)) }\n}\n\n`; return out;
  }
  function constructor(n, c, fields) {
    const old = ctx, ready = new Set(); ctx = { fn: c || null, ownThis: false, ctor: ready, loops: [], narrow: new Map() };
    try {
      let b = "", ps = []; const names = fields.map(f => f.name.text);
      for (const p of c?.parameters || []) { const k = snake(p.name.text); ps.push(p.initializer ? `${k}: Option<${p.type ? rtype(p.type) : inferredInit(p.initializer)}>` : `${mutated.has(sym(p.name)) ? "mut " : ""}${k}: ${p.questionToken ? `Option<${rtype(p.type)}>` : rtype(p.type, "param")}`); if (p.initializer) b += `${M(p)}let ${k} = ${k}.unwrap_or_else(|| ${coerce(p.initializer, p.type && typeOf(p.type))});\n`; if (ts.isParameterPropertyDeclaration(p, c)) ready.add(p.name.text); }
      const set = (f, v, at) => { const nm = f.name.text, k = snake(nm); if (ready.has(nm)) { b += `${M(at)}${k} = ${v};\n`; return; } if (v !== k) b += `${M(at)}let mut ${k}${f.type ? ": " + fieldType(f) : ""} = ${v};\n`; ready.add(nm); };
      for (const f of fields) if (f.initializer && !ts.isParameter(f)) set(f, f.type ? coerce(f.initializer, typeOf(f)) : isNum(typeOf(f)) ? ex(f.initializer) : coerce(f.initializer, typeOf(f)), f);
      for (const s of c?.body.statements || []) { const e = ts.isExpressionStatement(s) && strip(s.expression); if (e && ts.isCallExpression(e) && e.expression.kind === K.SuperKeyword) continue; if (e && isAssign(e) && e.operatorToken.kind === K.EqualsToken && ts.isPropertyAccessExpression(e.left) && e.left.expression.kind === K.ThisKeyword) { const f = fields.find(q => q.name.text === e.left.name.text); set(f, coerce(e.right, ck.getTypeOfSymbol(sym(e.left.name))), s); } else b += stmt(s); }
      for (const f of fields) if (f.questionToken && !ready.has(f.name.text)) b += `let ${snake(f.name.text)} = None;\n`;
      return `${M(c || n)}pub fn new(${ps.join(", ")}) -> Self {\n${b}Self { ${names.map(snake).join(", ")} }\n}\n\n`;
    } finally { ctx = old; }
  }
  const constType = d => d.type ? (d.type.kind === K.StringKeyword ? "&'static str" : rtype(d.type).replace("&str", "&'static str")) : isStrT(typeOf(d)) ? "&'static str" : inferredInit(d.initializer);
  const constVal = d => { const i = strip(d.initializer); return ts.isStringLiteralLike(i) ? rstr(i.text) : ex(i, d.type ? rs(typeOf(d.type)) : undefined); };

  // ---------------- whole file ----------------
  const isConst = e => !contains(e, x => !(ts.isNumericLiteral(x) || ts.isStringLiteralLike(x) || ts.isBinaryExpression(x) || ts.isPrefixUnaryExpression(x) || ts.isParenthesizedExpression(x) || (ts.isToken(x) && !ts.isIdentifier(x)) || (ts.isIdentifier(x) && topConst.has(sym(x)))));
  for (const s of sf.statements) if (ts.isVariableStatement(s) && s.declarationList.flags & ts.NodeFlags.Const) for (const d of s.declarationList.declarations) if (d.initializer && ts.isIdentifier(d.name) && isConst(d.initializer) && !litEnum(typeOf(d))) topConst.set(sym(d.name), d.name.text.toUpperCase() === d.name.text ? d.name.text : snake(d.name.text).toUpperCase().replace("R#", ""));
  let items = "", mainBody = ""; const hasMain = sf.statements.some(s => ts.isFunctionDeclaration(s) && s.name?.text === "main");
  for (const s of sf.statements) {
    try {
      if (ts.isExportDeclaration(s)) continue; if (ts.isImportDeclaration(s)) fail(s, "Imports aren't supported yet. Keep the program in one file.");
      if (ts.isFunctionDeclaration(s) || ts.isClassDeclaration(s) || ts.isInterfaceDeclaration(s) || ts.isTypeAliasDeclaration(s) || ts.isEnumDeclaration(s)) { items += stmt(s); continue; }
      if (ts.isVariableStatement(s) && s.declarationList.declarations.every(d => topConst.has(sym(d.name)))) { for (const d of s.declarationList.declarations) items += `${M(s)}pub const ${topConst.get(sym(d.name))}: ${constType(d)} = ${constVal(d)};\n\n`; continue; }
      const e = ts.isExpressionStatement(s) && strip(s.expression); if (e && ts.isTaggedTemplateExpression(e) && /^\s*(\/\/|#|use |pub |fn |struct |enum |impl|trait |mod |unsafe |static |const |macro_rules!|extern )/.test(rawRust(e))) { items += M(s) + rawRust(e) + "\n\n"; continue; }
      if (hasMain && e && ts.isCallExpression(e) && e.expression.getText(sf) === "main") continue; if (hasMain) fail(s, "Move this inside main()."); mainBody += stmt(s);
    } catch (e) { if (!(e instanceof CompileError)) throw e; errors.push({ ...at(e.node), msg: e.message }); }
  }
  if (errors.length) return { errors };
  let text = "#![allow(dead_code, unused_mut, unused_parens, unused_variables, unused_assignments, unused_must_use)]\n\n" + items; if (!hasMain) text += `fn main() {\n${mainBody}}\n`;
  return finish(text, errors);
}

function finish(text, errors) { // indent, and split off the line numbers
  const out = [], map = []; let depth = 0, line = 0;
  for (const l0 of text.replace(/\n{3,}/g, "\n\n").split("\n")) {
    const ms = [...l0.matchAll(/\u0001(\d+)\u0002/g)]; if (ms.length) line = Number(ms[0][1]); const l = l0.replace(/\u0001\d+\u0002/g, "").trim(); if (!l && (!out.length || !out[out.length - 1])) continue; if (l.startsWith("}") && out.length && !out[out.length - 1]) { out.pop(); map.pop(); }
    const bare = l.replace(/"(\\.|[^"\\])*"/g, "").replace(/'(\\.|[^'\\])'/g, "").replace(/\/\/.*/, ""), lead = (bare.match(/^[})\]]+/) || [""])[0].length, delta = (bare.match(/[{([]/g) || []).length - (bare.match(/[})\]]/g) || []).length;
    out.push(l ? "    ".repeat(Math.max(0, depth - (lead ? 1 : 0))) + l : ""); map.push(line); depth = Math.max(0, depth + Math.sign(delta) * Math.min(Math.abs(delta), 1));
  }
  return { rust: out.join("\n").trimEnd() + "\n", map, errors };
}
module.exports = { compile };
