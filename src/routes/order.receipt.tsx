import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { z } from "zod";
import { Receipt, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/order/receipt")({
  validateSearch: z.object({ id: z.string() }),
  head: () => ({ meta: [{ title: "Order receipt" }] }),
  component: ReceiptPage,
});

type Order = {
  customer_name: string;
  drink: string;
  size: string;
  notes: string | null;
  status: string;
  queue_number: number | null;
  created_at: string;
};

function ReceiptPage() {
  const { id } = Route.useSearch();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchOrder = async () => {
    setLoading(true);
    const { data } = await supabase
      .from("orders")
      .select("customer_name,drink,size,notes,status,queue_number,created_at")
      .eq("id", id)
      .maybeSingle();
    if (data) setOrder(data as Order);
    setLoading(false);
  };

  useEffect(() => {
    fetchOrder();
    const channel = supabase
      .channel(`order-receipt-${id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "orders", filter: `id=eq.${id}` },
        () => fetchOrder()
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  return (
    <main className="mx-auto max-w-xl px-4 py-16 sm:px-6">
      <div className="mb-8 flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Receipt className="h-4 w-4" />
          <span>Receipt</span>
        </div>
        <button
          onClick={fetchOrder}
          className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-xs font-medium hover:bg-secondary"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {loading && !order ? (
        <div className="h-64 animate-pulse rounded-3xl bg-muted" />
      ) : order ? (
        <div className="rounded-3xl border border-border bg-card p-8 text-center">
          <div className="text-xs font-medium uppercase tracking-widest text-muted-foreground">
            Receipt #
          </div>
          <div className="mt-2 font-display text-7xl font-semibold text-primary tabular-nums">
            {order.queue_number ?? "—"}
          </div>

          <div className="mt-6 inline-flex rounded-full bg-secondary px-4 py-1.5 text-sm font-medium capitalize">
            {order.status}
          </div>

          <div className="mt-8 space-y-2 text-left">
            <Row label="Name" value={order.customer_name} />
            <Row label="Drink" value={`${order.drink} (${order.size})`} />
            {order.notes && <Row label="Notes" value={order.notes} />}
            <Row label="Order ID" value={id.slice(0, 8)} />
            <Row label="Placed" value={new Date(order.created_at).toLocaleString()} />
          </div>
        </div>
      ) : (
        <p className="text-center text-muted-foreground">Order not found.</p>
      )}

      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Link
          to="/status"
          search={{ q: id.slice(0, 8) }}
          className="rounded-full bg-primary px-6 py-2.5 text-sm font-medium text-primary-foreground hover:opacity-90"
        >
          Track order
        </Link>
        <Link
          to="/"
          className="rounded-full border border-border px-6 py-2.5 text-sm font-medium hover:bg-secondary"
        >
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
