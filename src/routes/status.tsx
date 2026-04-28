import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { Search, Coffee } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

const searchSchema = z.object({
  q: z.string().optional(),
});

export const Route = createFileRoute("/status")({
  validateSearch: searchSchema,
  head: () => ({
    meta: [
      { title: "Order Status — Hearth & Bean" },
      { name: "description", content: "Look up your coffee order by name or confirmation code." },
    ],
  }),
  component: StatusPage,
});

type Order = {
  id: string;
  customer_name: string;
  drink: string;
  size: string;
  notes: string | null;
  status: string;
  created_at: string;
};

const STATUS_STEPS = ["pending", "preparing", "ready", "done"] as const;

function StatusPage() {
  const { q } = Route.useSearch();
  const navigate = useNavigate();
  const [query, setQuery] = useState(q ?? "");
  const [results, setResults] = useState<Order[] | null>(null);
  const [loading, setLoading] = useState(false);

  const lookup = async (raw: string) => {
    const term = raw.trim();
    if (!term) { setResults(null); return; }
    setLoading(true);

    // Try as confirmation code first (8-char prefix of UUID)
    const isCode = /^[0-9a-f]{4,}$/i.test(term);
    let data: Order[] | null = null;

    if (isCode) {
      const { data: byId } = await supabase
        .from("orders")
        .select("*")
        .ilike("id", `${term.toLowerCase()}%`)
        .order("created_at", { ascending: false })
        .limit(10);
      data = (byId as Order[]) ?? [];
    }

    if (!data || data.length === 0) {
      const { data: byName } = await supabase
        .from("orders")
        .select("*")
        .ilike("customer_name", `%${term}%`)
        .order("created_at", { ascending: false })
        .limit(10);
      data = (byName as Order[]) ?? [];
    }

    setResults(data);
    setLoading(false);
  };

  // Auto-lookup when ?q= is present
  useEffect(() => {
    if (q) lookup(q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    navigate({ to: "/status", search: { q: query.trim() || undefined } });
  };

  return (
    <main className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
      <h1 className="text-4xl font-semibold">Order Status</h1>
      <p className="mt-2 text-muted-foreground">
        Look up your order by name or the 8-character confirmation code from your receipt.
      </p>

      <form onSubmit={submit} className="mt-6 flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="e.g. Aria or 3f8a1c2d"
            maxLength={80}
            className="w-full rounded-full border border-input bg-background py-3 pl-10 pr-4 outline-none ring-ring/30 focus:ring-2"
          />
        </div>
        <button
          type="submit"
          className="rounded-full bg-primary px-6 py-3 font-medium text-primary-foreground transition-opacity hover:opacity-90"
        >
          Look up
        </button>
      </form>

      <div className="mt-8">
        {loading && <div className="h-32 animate-pulse rounded-2xl bg-muted" />}

        {!loading && results !== null && results.length === 0 && (
          <div className="rounded-2xl border border-dashed border-border bg-card/50 p-10 text-center text-muted-foreground">
            No orders match "{q}". Try a different name or code.
          </div>
        )}

        {!loading && results && results.length > 0 && (
          <div className="space-y-4">
            {results.map((o) => <OrderCard key={o.id} order={o} />)}
          </div>
        )}
      </div>
    </main>
  );
}

function OrderCard({ order }: { order: Order }) {
  const stepIndex = STATUS_STEPS.indexOf(order.status as (typeof STATUS_STEPS)[number]);

  return (
    <div className="rounded-2xl border border-border bg-card p-5 sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-secondary text-primary">
            <Coffee className="h-5 w-5" />
          </div>
          <div>
            <div className="font-display text-lg font-semibold">
              {order.drink} <span className="text-muted-foreground">({order.size})</span>
            </div>
            <div className="text-sm text-muted-foreground">
              {order.customer_name} · #{order.id.slice(0, 8)}
            </div>
            {order.notes && (
              <div className="mt-1 text-sm italic text-muted-foreground">"{order.notes}"</div>
            )}
          </div>
        </div>
        <span className="rounded-full bg-primary/15 px-3 py-1 text-xs font-medium capitalize text-primary">
          {order.status}
        </span>
      </div>

      <div className="mt-5">
        <div className="flex justify-between text-xs font-medium uppercase tracking-wider text-muted-foreground">
          {STATUS_STEPS.map((s, i) => (
            <span key={s} className={i <= stepIndex ? "text-primary" : ""}>{s}</span>
          ))}
        </div>
        <div className="mt-2 flex items-center gap-1">
          {STATUS_STEPS.map((s, i) => (
            <div key={s} className="flex flex-1 items-center gap-1">
              <div
                className={`h-2 flex-1 rounded-full transition-colors ${
                  i <= stepIndex ? "bg-primary" : "bg-muted"
                }`}
              />
            </div>
          ))}
        </div>
        <div className="mt-3 text-xs text-muted-foreground">
          Placed {new Date(order.created_at).toLocaleString()}
        </div>
      </div>
    </div>
  );
}
