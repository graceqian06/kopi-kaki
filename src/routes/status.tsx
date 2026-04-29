import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { Search, Coffee, Ban, AlertCircle } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { parseOrderNotes } from "@/lib/order-notes";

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
  cancellation_requested: boolean;
  cancellation_requested_at: string | null;
  cancelled_at: string | null;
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

  // Auto-lookup when ?q= is present, plus realtime + polling refresh
  useEffect(() => {
    if (!q) return;
    lookup(q);
    const channel = supabase
      .channel(`status-${q}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, () => lookup(q))
      .subscribe();
    const interval = setInterval(() => lookup(q), 5000);
    return () => {
      clearInterval(interval);
      supabase.removeChannel(channel);
    };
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
            {results.map((o) => <OrderCard key={o.id} order={o} onChanged={() => lookup(query || q || "")} />)}
          </div>
        )}
      </div>
    </main>
  );
}

// Notes are typically stored as "N shot(s) · rest" but customers/admins may
// edit them freely. Try the structured format first; if that fails, scan for
// any "N shot(s)" mention; otherwise return the raw note untouched.
function parseNotes(notes: string | null): { shots: number | null; rest: string } {
  if (!notes) return { shots: null, rest: "" };
  const structured = notes.match(/^\s*(\d+)\s*shots?\s*(?:·\s*(.*))?$/i);
  if (structured) {
    return { shots: Number(structured[1]), rest: (structured[2] ?? "").trim() };
  }
  const loose = notes.match(/(\d+)\s*shots?/i);
  if (loose) {
    const rest = notes.replace(loose[0], "").replace(/^[\s·,-]+|[\s·,-]+$/g, "").trim();
    return { shots: Number(loose[1]), rest };
  }
  return { shots: null, rest: notes.trim() };
}

function OrderCard({ order, onChanged }: { order: Order; onChanged: () => void }) {
  const cancelled = order.status === "cancelled";
  const stepIndex = cancelled ? -1 : STATUS_STEPS.indexOf(order.status as (typeof STATUS_STEPS)[number]);
  const canRequestCancel = !cancelled && !order.cancellation_requested && (order.status === "pending" || order.status === "preparing");
  const [submitting, setSubmitting] = useState(false);

  const requestCancel = async () => {
    if (!confirm("Request cancellation for this order? A barista will confirm shortly.")) return;
    setSubmitting(true);
    const { error } = await supabase
      .from("orders")
      .update({ cancellation_requested: true })
      .eq("id", order.id);

    if (!error) {
      await supabase.from("order_audit_log").insert({
        order_id: order.id,
        from_status: order.status,
        to_status: order.status,
        note: "Cancellation requested by customer",
      });
    }
    setSubmitting(false);

    if (error) {
      toast.error(error.message.includes("Cannot request cancellation") ? "Order is too far along to cancel." : "Could not submit request.");
      return;
    }
    toast.success("Cancellation requested. Awaiting confirmation.");
    onChanged();
  };

  const { shots, rest } = parseNotes(order.notes);
  const isTemp = order.size === "Iced" || order.size === "Hot";
  return (
    <div className="rounded-2xl border border-border bg-card p-5 sm:p-6">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${cancelled ? "bg-destructive/15 text-destructive" : "bg-secondary text-primary"}`}>
            {cancelled ? <Ban className="h-5 w-5" /> : <Coffee className="h-5 w-5" />}
          </div>
          <div>
            <div className="font-display text-lg font-semibold">
              {order.drink}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
              {isTemp ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 font-medium">
                  <span aria-hidden>{order.size === "Iced" ? "🧊" : "☕"}</span> {order.size}
                </span>
              ) : (
                <span className="inline-flex rounded-full bg-secondary px-2 py-0.5 font-medium">{order.size}</span>
              )}
              {shots != null && (
                <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2 py-0.5 font-medium tabular-nums">
                  {shots} shot{shots > 1 ? "s" : ""}
                </span>
              )}
            </div>
            <div className="mt-1.5 text-sm text-muted-foreground">
              {order.customer_name} · #{order.id.slice(0, 8)}
            </div>
            {rest && (
              <div className="mt-1 text-sm italic text-muted-foreground">"{rest}"</div>
            )}
          </div>
        </div>
        <span className={`rounded-full px-3 py-1 text-xs font-medium capitalize ${cancelled ? "bg-destructive/15 text-destructive" : "bg-primary/15 text-primary"}`}>
          {order.status}
        </span>
      </div>

      {!cancelled && (
        <div className="mt-5">
          <div className="flex justify-between text-xs font-medium uppercase tracking-wider text-muted-foreground">
            {STATUS_STEPS.map((s, i) => (
              <span key={s} className={i <= stepIndex ? "text-primary" : ""}>{s}</span>
            ))}
          </div>
          <div className="mt-2 flex items-center gap-1">
            {STATUS_STEPS.map((s, i) => (
              <div key={s} className="flex flex-1 items-center gap-1">
                <div className={`h-2 flex-1 rounded-full transition-colors ${i <= stepIndex ? "bg-primary" : "bg-muted"}`} />
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="mt-4 text-xs text-muted-foreground">
        Placed {new Date(order.created_at).toLocaleString()}
        {order.cancelled_at && <> · Cancelled {new Date(order.cancelled_at).toLocaleString()}</>}
      </div>

      {/* Cancellation banner / button */}
      {order.cancellation_requested && !cancelled && (
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <div className="font-medium">Cancellation requested</div>
            <div className="text-xs opacity-80">
              Submitted {order.cancellation_requested_at ? new Date(order.cancellation_requested_at).toLocaleString() : ""} · awaiting barista confirmation.
            </div>
          </div>
        </div>
      )}

      {canRequestCancel && (
        <button
          onClick={requestCancel}
          disabled={submitting}
          className="mt-4 inline-flex items-center gap-2 rounded-full border border-destructive/40 px-4 py-2 text-sm font-medium text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-50"
        >
          <Ban className="h-4 w-4" /> Request cancellation
        </button>
      )}

      {!canRequestCancel && !order.cancellation_requested && !cancelled && (
        <p className="mt-4 text-xs text-muted-foreground">This order is too far along to cancel — please speak with a barista.</p>
      )}
    </div>
  );
}

