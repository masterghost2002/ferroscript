interface U { n: Option<string> }
function f(u: Ref<U>): usize { return u.n.length; }
