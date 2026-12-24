@Derive(Copy)
class Money {
  constructor(public cents: i64) {}

  add(other: Money): Money {
    return new Money(this.cents + other.cents);
  }

  mul(times: i64): Money {
    return new Money(this.cents * times);
  }

  toString(): string {
    return `$${this.cents / 100}.${(this.cents % 100).toString().padStart(2, "0")}`;
  }
}

function main() {
  const price = new Money(1250);
  const tip = new Money(205);
  const total: Money = price + tip;
  console.log(`total ${total}, three meals ${price * 3}`);
  console.log(price.add(tip).cents, price.cents);
}
