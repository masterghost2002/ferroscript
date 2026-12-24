type Expr = { kind: "num"; value: i64 } | { kind: "add"; left: Expr; right: Expr };
const e: Expr = { kind: "num", value: 1 };
