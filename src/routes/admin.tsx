import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/admin")({
  head: () => ({ meta: [{ title: "Admin — Hearth & Bean" }] }),
  component: AdminPage,
});

type Order = { id: string; customer_name: string; drink: string; size: string; notes: string | null; status: string; created_at: string };
type Signup = { id: string; name: string; telegram_handle: string; status: string; created_at: string; sessions: { label: string; session_date: string } | null };

const ORDER_STATUSES = ["pending", "preparing", "ready", "done"] as const;

function AdminPage() {
  const [tab, setTab] = useState<"orders" | "signups">("orders");
  const [orders, setOrders] = useState<Order[]>([]);
  const [signups, setSignups] = useState<Signup[]>([]);

  const load = async () => {
    const [o, s] = await Promise.all([
      supabase.from("orders").select("*").order("created_at", { ascending: false }),
      supabase.from("session_signups").select("*,sessions(label,session_date)").order("created_at", { ascending: false }),
    ]);
    setOrders((o.data ?? []) as Order[]);
    setSignups((s.data ?? []) as unknown as Signup[]);
  };

  useEffect(() => { load(); }, []);

  const updateOrder = async (id: string, status: string) => {
    const { error } = await supabase.from("orders").update({ status }).eq("id", id);
    if (error) toast.error("Update failed");
    else { toast.success("Updated"); load(); }
  };

  const updateSignup = async (id: string, status: "accepted" | "rejected") => {
    const { error } = await supabase.from("session_signups").update({ status }).eq("id", id);
    if (error) toast.error("Update failed");
    else { toast.success(status === "accepted" ? "Confirmed" : "Rejected"); load(); }
  };

  return (
    <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <h1 className="text-4xl font-semibold">Admin</h1>
      <p className="mt-2 text-muted-foreground">Manage orders and session signups.</p>

      <div className="mt-6 inline-flex rounded-full border border-border bg-card p-1">
        {(["orders", "signups"] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`rounded-full px-5 py-2 text-sm font-medium capitalize transition-colors ${
              tab === t ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            {t} ({t === "orders" ? orders.length : signups.length})
          </button>
        ))}
      </div>

      {tab === "orders" ? (
        <div className="mt-6 space-y-3">
          {orders.length === 0 && <Empty text="No orders yet." />}
          {orders.map((o) => (
            <div key={o.id} className="flex flex-wrap items-center gap-4 rounded-2xl border border-border bg-card p-4">
              <div className="flex-1 min-w-[200px]">
                <div className="font-medium">{o.customer_name} <span className="text-muted-foreground">— {o.drink} ({o.size})</span></div>
                {o.notes && <div className="mt-0.5 text-sm text-muted-foreground">"{o.notes}"</div>}
                <div className="mt-1 text-xs text-muted-foreground">{new Date(o.created_at).toLocaleString()}</div>
              </div>
              <select
                value={o.status}
                onChange={(e) => updateOrder(o.id, e.target.value)}
                className="rounded-lg border border-input bg-background px-3 py-2 text-sm capitalize"
              >
                {ORDER_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <StatusBadge status={o.status} />
            </div>
          ))}
        </div>
      ) : (
        <div className="mt-6 space-y-3">
          {signups.length === 0 && <Empty text="No signups yet." />}
          {signups.map((s) => (
            <div key={s.id} className="flex flex-wrap items-center gap-4 rounded-2xl border border-border bg-card p-4">
              <div className="flex-1 min-w-[200px]">
                <div className="font-medium">{s.name} <span className="text-muted-foreground">— {s.telegram_handle}</span></div>
                <div className="mt-0.5 text-sm text-muted-foreground">{s.sessions?.label} · {s.sessions?.session_date}</div>
                <div className="mt-1 text-xs text-muted-foreground">{new Date(s.created_at).toLocaleString()}</div>
              </div>
              <StatusBadge status={s.status} />
              {s.status !== "accepted" && (
                <button onClick={() => updateSignup(s.id, "accepted")} className="rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90">
                  Confirm
                </button>
              )}
              {s.status !== "rejected" && (
                <button onClick={() => updateSignup(s.id, "rejected")} className="rounded-full border border-border px-4 py-2 text-sm font-medium hover:bg-secondary">
                  Reject
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </main>
  );
}

function StatusBadge({ status }: { status: string }) {
  const cls =
    status === "accepted" || status === "ready" || status === "done"
      ? "bg-primary/15 text-primary"
      : status === "rejected"
      ? "bg-destructive/15 text-destructive"
      : "bg-secondary text-secondary-foreground";
  return <span className={`rounded-full px-3 py-1 text-xs font-medium capitalize ${cls}`}>{status}</span>;
}

function Empty({ text }: { text: string }) {
  return <div className="rounded-2xl border border-dashed border-border bg-card/50 p-10 text-center text-muted-foreground">{text}</div>;
}
