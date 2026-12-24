interface U { n: string }
function keep(u: U) {}
function f(u: Ref<U>) { keep(u); }
