// Shared parser/composer for the free-form `orders.notes` column.
// Encoded format: "N shots · Oat milk · rest of notes" (any segment optional).

export type MilkChoice = "Oat" | "Fresh" | null;

export type ParsedNotes = {
  shots: number | null;
  milk: MilkChoice;
  rest: string;
};

const MILK_RE = /\b(oat|fresh)\s*milk\b/i;
const SHOTS_RE = /(\d+)\s*shots?/i;

export function parseOrderNotes(notes: string | null): ParsedNotes {
  if (!notes) return { shots: null, milk: null, rest: "" };
  let working = notes;

  let shots: number | null = null;
  const sm = working.match(SHOTS_RE);
  if (sm) {
    shots = Number(sm[1]);
    working = working.replace(sm[0], "");
  }

  let milk: MilkChoice = null;
  const mm = working.match(MILK_RE);
  if (mm) {
    milk = (mm[1][0].toUpperCase() + mm[1].slice(1).toLowerCase()) as "Oat" | "Fresh";
    working = working.replace(mm[0], "");
  }

  const rest = working.replace(/^[\s·,-]+|[\s·,-]+$/g, "").replace(/\s*·\s*·\s*/g, " · ").trim();
  return { shots, milk, rest };
}

export function composeOrderNotes(shots: number | null, milk: MilkChoice, rest: string): string | null {
  const parts: string[] = [];
  if (shots != null && shots > 0) parts.push(`${shots} shot${shots === 1 ? "" : "s"}`);
  if (milk) parts.push(`${milk} milk`);
  const r = rest.trim();
  if (r) parts.push(r);
  return parts.length > 0 ? parts.join(" · ") : null;
}

// Pricing
export const SHOT_PRICE = 1;
export const OAT_MILK_PRICE = 1;

export function extrasTotal(shots: number | null, milk: MilkChoice): number {
  // First shot is included in the base drink price; each additional shot is +$1.
  const extraShots = shots != null && shots > 1 ? shots - 1 : 0;
  const milkUp = milk === "Oat" ? OAT_MILK_PRICE : 0;
  return extraShots * SHOT_PRICE + milkUp;
}
