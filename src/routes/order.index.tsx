import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useMenuItems } from "@/lib/menu";
import { composeOrderNotes, extrasTotal, OAT_MILK_PRICE, SHOT_PRICE, type MilkChoice } from "@/lib/order-notes";

const searchSchema = z.object({
  drink: z.string().optional(),
});

export const Route = createFileRoute("/order/")({
  validateSearch: searchSchema,
  head: () => ({ meta: [{ title: "Order — RC4 Coffee Academy" }] }),
  component: OrderPage,
});

const orderSchema = z.object({
  customer_name: z.string().trim().min(1, "Please enter your name").max(80),
  drink: z.string().min(1, "Pick a drink"),
  temperature: z.enum(["Iced", "Hot"]),
  shots: z.number().int().min(1).max(4),
  milk: z.enum(["Oat", "Fresh"]),
  notes: z.string().max(300).optional(),
});

function OrderPage() {
  const { drink: initialDrink } = Route.useSearch();
  const navigate = useNavigate();
  const menuResult = useMenuItems();
  const drinks = menuResult?.items ?? [];
  const menuLoading = menuResult?.loading ?? true;
  const [name, setName] = useState("");
  const [drink, setDrink] = useState<string>(initialDrink ?? "");
  const [temperature, setTemperature] = useState<"Iced" | "Hot">("Hot");
  const [shots, setShots] = useState<number>(1);
  const [milk, setMilk] = useState<"Oat" | "Fresh">("Fresh");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Default selection once menu loads
  useEffect(() => {
    if (!drink && drinks.length > 0) setDrink(drinks[0].id);
  }, [drinks, drink]);

  const selected = drinks.find((d) => d.id === drink) ?? drinks[0];
  const extras = extrasTotal(shots, milk as MilkChoice);
  const total = (selected?.price ?? 0) + extras;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) { toast.error("Pick a drink"); return; }
    const parsed = orderSchema.safeParse({ customer_name: name, drink, temperature, shots, milk, notes });
    if (!parsed.success) {
      toast.error(parsed.error.issues[0].message);
      return;
    }
    const combinedNotes = composeOrderNotes(parsed.data.shots, parsed.data.milk, parsed.data.notes ?? "");
    setSubmitting(true);
    const { data, error } = await supabase
      .from("orders")
      .insert({
        customer_name: parsed.data.customer_name,
        drink: selected.name,
        size: parsed.data.temperature,
        notes: combinedNotes,
      })
      .select("id")
      .single();
    setSubmitting(false);
    if (error || !data) {
      toast.error("Could not place order. Try again.");
      return;
    }
    navigate({ to: "/order/confirmed", search: { id: data.id } });
  };

  return (
    <main className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
      <h1 className="text-4xl font-semibold">Place your order</h1>
      <p className="mt-2 text-muted-foreground">Pay at pickup. We'll text your name when it's ready.</p>

      <form onSubmit={submit} className="mt-8 space-y-6 rounded-2xl border border-border bg-card p-6 sm:p-8">
        <Field label="Your name">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={80}
            className="w-full rounded-lg border border-input bg-background px-4 py-2.5 outline-none ring-ring/30 focus:ring-2"
            placeholder="e.g. Aria"
          />
        </Field>

        <Field label="Drink">
          <div className="grid gap-2 sm:grid-cols-2">
            {menuLoading && <div className="text-sm text-muted-foreground sm:col-span-2">Loading menu…</div>}
            {!menuLoading && drinks.length === 0 && (
              <div className="text-sm text-muted-foreground sm:col-span-2">No drinks available right now.</div>
            )}
            {drinks.map((d) => (
              <label
                key={d.id}
                className={`flex cursor-pointer items-center justify-between rounded-lg border px-4 py-3 transition-colors ${
                  drink === d.id ? "border-primary bg-secondary" : "border-border hover:border-primary/40"
                }`}
              >
                <span className="font-medium">{d.name}</span>
                <span className="text-sm text-muted-foreground">${d.price.toFixed(2)}</span>
                <input type="radio" name="drink" value={d.id} checked={drink === d.id} onChange={() => setDrink(d.id)} className="sr-only" />
              </label>
            ))}
          </div>
        </Field>

        <Field label="Temperature">
          <div className="flex gap-2">
            {(["Iced", "Hot"] as const).map((t) => (
              <button
                type="button"
                key={t}
                onClick={() => setTemperature(t)}
                className={`flex-1 rounded-lg border px-4 py-2.5 font-medium transition-colors ${
                  temperature === t ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary/40"
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </Field>

        <Field
          label="Espresso shots"
          hint={`First shot included · +$${SHOT_PRICE.toFixed(2)} per extra shot`}
        >
          <div className="flex gap-2">
            {[1, 2, 3, 4].map((n) => (
              <button
                type="button"
                key={n}
                onClick={() => setShots(n)}
                className={`flex-1 rounded-lg border px-4 py-2.5 font-medium tabular-nums transition-colors ${
                  shots === n ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary/40"
                }`}
              >
                {n}
                {n > 1 && (
                  <span className={`ml-1 text-xs font-normal ${shots === n ? "text-primary-foreground/80" : "text-muted-foreground"}`}>
                    +${((n - 1) * SHOT_PRICE).toFixed(2)}
                  </span>
                )}
              </button>
            ))}
          </div>
        </Field>

        <Field label="Milk" hint={`Oat milk +$${OAT_MILK_PRICE.toFixed(2)}`}>
          <div className="flex gap-2">
            {(["Fresh", "Oat"] as const).map((m) => (
              <button
                type="button"
                key={m}
                onClick={() => setMilk(m)}
                className={`flex-1 rounded-lg border px-4 py-2.5 font-medium transition-colors ${
                  milk === m ? "border-primary bg-primary text-primary-foreground" : "border-border hover:border-primary/40"
                }`}
              >
                {m} milk
                {m === "Oat" && (
                  <span className={`ml-1 text-xs font-normal ${milk === m ? "text-primary-foreground/80" : "text-muted-foreground"}`}>
                    +${OAT_MILK_PRICE.toFixed(2)}
                  </span>
                )}
              </button>
            ))}
          </div>
        </Field>

        <Field label="Notes (optional)">
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={300}
            rows={3}
            placeholder="Extra hot, light ice, etc."
            className="w-full resize-none rounded-lg border border-input bg-background px-4 py-2.5 outline-none ring-ring/30 focus:ring-2"
          />
        </Field>

        {selected && (
          <div className="rounded-xl border border-border bg-secondary/40 p-4 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">{selected.name}</span>
              <span className="tabular-nums">${selected.price.toFixed(2)}</span>
            </div>
            {shots > 1 && (
              <div className="mt-1 flex justify-between">
                <span className="text-muted-foreground">+{shots - 1} extra shot{shots - 1 > 1 ? "s" : ""}</span>
                <span className="tabular-nums">${((shots - 1) * SHOT_PRICE).toFixed(2)}</span>
              </div>
            )}
            {milk === "Oat" && (
              <div className="mt-1 flex justify-between">
                <span className="text-muted-foreground">Oat milk</span>
                <span className="tabular-nums">${OAT_MILK_PRICE.toFixed(2)}</span>
              </div>
            )}
            <div className="mt-2 flex justify-between border-t border-border pt-2 font-medium">
              <span>Total</span>
              <span className="tabular-nums">${total.toFixed(2)}</span>
            </div>
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-full bg-primary py-3 font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {submitting ? "Placing order..." : selected ? `Order ${selected.name} ($${total.toFixed(2)})` : "Order"}
        </button>
      </form>
    </main>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <label className="block text-sm font-medium">{label}</label>
        {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
      </div>
      {children}
    </div>
  );
}
