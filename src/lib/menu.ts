export const DRINKS = [
  { id: "latte", name: "Latte", price: 5.0, desc: "Silky steamed milk over a double shot of espresso." },
  { id: "americano", name: "Americano", price: 4.0, desc: "Espresso lengthened with hot water. Bold and clean." },
  { id: "matcha-latte", name: "Matcha Latte", price: 5.5, desc: "Ceremonial-grade matcha whisked with oat milk." },
  { id: "mocha", name: "Mocha", price: 5.5, desc: "Espresso, dark chocolate, and steamed milk." },
] as const;

export type DrinkId = (typeof DRINKS)[number]["id"];
