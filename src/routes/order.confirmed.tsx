import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { CheckCircle2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/order/confirmed")({
  validateSearch: z.object({ id: z.string() }),
  head: () => ({ meta: [{ title: "Order confirmed" }] }),
  component: ConfirmedPage,
});

type Order = { customer_name: string; drink: string; size: string; notes: string | null; status: string; queue_number: number | null };

function ConfirmedPage() {
  const { id } = Route.useSearch();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    let attempts = 0;
    const maxAttempts = 10;

    const poll = async () => {
      while (!cancelled && attempts < maxAttempts) {
        attempts++;
        const { data } = await supabase
          .from("orders")
          .select("customer_name,drink,size,notes,status,queue_number")
          .eq("id", id)
          .maybeSingle();
        if (cancelled) return;
        if (data) {
          setOrder(data as Order);
          if (data.queue_number != null) {
            setLoading(false);
            return;
          }
        }
        await new Promise((r) => setTimeout(r, 800));
      }
      if (!cancelled) setLoading(false);
    };

    poll();
    return () => { cancelled = true; };
  }, [id]);

  return (
    <main className="mx-auto max-w-xl px-4 py-16 text-center sm:px-6">
      <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-secondary text-primary">
        <CheckCircle2 className="h-8 w-8" />
      </div>
      <h1 className="text-4xl font-semibold">Order sent</h1>
      <p className="mt-2 text-muted-foreground">Show this number at the counter when you collect.</p>

      {loading ? (
        <div className="mt-8 h-32 animate-pulse rounded-2xl bg-muted" />
      ) : order ? (
        <>
          <div className="mt-8 rounded-3xl border border-border bg-card p-8">
            <div className="text-xs font-medium uppercase tracking-widest text-muted-foreground">Your queue number</div>
            <div className="mt-2 font-display text-7xl font-semibold text-primary tabular-nums">
              {order.queue_number ?? "—"}
            </div>
          </div>
          <div className="mt-6 rounded-2xl border border-border bg-card p-6 text-left">
            <Row label="Name" value={order.customer_name} />
            <Row label="Drink" value={`${order.drink} (${order.size})`} />
            {order.notes && <Row label="Notes" value={order.notes} />}
            <Row label="Status" value={<span className="capitalize">{order.status}</span>} />
            <p className="mt-4 text-xs text-muted-foreground">Order #{id.slice(0, 8)}</p>
          </div>
        </>
      ) : (
        <p className="mt-8 text-muted-foreground">Order not found.</p>
      )}

      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link to="/order/receipt" search={{ id }} className="rounded-full bg-primary px-6 py-2.5 text-sm font-medium text-primary-foreground hover:opacity-90">
          View receipt
        </Link>
        <Link to="/status" search={{ q: id.slice(0, 8) }} className="rounded-full border border-border px-6 py-2.5 text-sm font-medium hover:bg-secondary">
          Track order
        </Link>
        <Link to="/" className="rounded-full border border-border px-6 py-2.5 text-sm font-medium hover:bg-secondary">
          Back to menu
        </Link>
      </div>
    </main>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between border-b border-border py-2 last:border-0">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  );
}
