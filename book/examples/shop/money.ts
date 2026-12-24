export const TAX_RATE = 0.18;

export function withTax(price: f64): f64 {
  return price * (1 + TAX_RATE);
}
