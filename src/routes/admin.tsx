import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { ChevronRight, History, RotateCcw, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/admin")({
  head: () => ({ meta: [{ title: "Admin — Hearth & Bean" }] }),
  component: AdminPage,
});

type Order = {
  id: string;
  customer_name: string;
  drink: string;
  size: string;
  notes: string | null;
  status: string;
  created_at: string;
  status_updated_at: string;
  preparing_at: string | null;
  ready_at: string | null;
  done_at: string | null;
  cancellation_requested: boolean;
  cancellation_requested_at: string | null;
  cancelled_at: string | null;
};
type Signup = {
  id: string;
  name: string;
  telegram_handle: string;
  status: string;
  created_at: string;
  sessions: { label: string; session_date: string } | null;
};
type AuditEntry = {
  id: string;
  from_status: string | null;
  to_status: string;
  note: string | null;
  created_at: string;
};

const ORDER_STATUSES = ["pending", "preparing", "ready", "done", "cancelled"] as const;
type OrderStatus = (typeof ORDER_STATUSES)[number];

function nextStatus(s: string): OrderStatus | null {
  // Linear flow excludes "cancelled" — it's a separate action
  const flow = ["pending", "preparing", "ready", "done"] as const;
  const i = flow.indexOf(s as (typeof flow)[number]);
  return i >= 0 && i < flow.length - 1 ? flow[i + 1] : null;
}

function AdminPage() {
  const [tab, setTab] = useState<"orders" | "signups">("orders");
  const [orders, setOrders] = useState<Order[]>([]);
  const [signups, setSignups] = useState<Signup[]>([]);
  const [auditFor, setAuditFor] = useState<Order | null>(null);

  const load = async () => {
    const [o, s] = await Promise.all([
      supabase.from("orders").select("*").order("created_at", { ascending: false }),
      supabase.from("session_signups").select("*,sessions(label,session_date)").order("created_at", { ascending: false }),
    ]);
    setOrders((o.data ?? []) as Order[]);
    setSignups((s.data ?? []) as unknown as Signup[]);
  };
  useEffect(() => { load(); }, []);

  const changeStatus = async (order: Order, to: OrderStatus, note?: string) => {
    if (to === order.status) return;
    const { error: upErr } = await supabase.from("orders").update({ status: to }).eq("id", order.id);
    if (upErr) { toast.error("Update failed"); return; }
    await supabase.from("order_audit_log").insert({
      order_id: order.id,
      from_status: order.status,
      to_status: to,
      note: note?.trim() || null,
    });
    toast.success(`Marked ${to}`);
    load();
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
            <OrderRow key={o.id} order={o} onChange={changeStatus} onAudit={() => setAuditFor(o)} />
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

      {auditFor && <AuditDrawer order={auditFor} onClose={() => setAuditFor(null)} />}
    </main>
  );
}

function OrderRow({
  order,
  onChange,
  onAudit,
}: {
  order: Order;
  onChange: (o: Order, to: OrderStatus, note?: string) => void;
  onAudit: () => void;
}) {
  const [note, setNote] = useState("");
  const next = nextStatus(order.status);
  const i = ORDER_STATUSES.indexOf(order.status as OrderStatus);

  const stamps = [
    { key: "created", label: "Placed", at: order.created_at },
    { key: "preparing", label: "Preparing", at: order.preparing_at },
    { key: "ready", label: "Ready", at: order.ready_at },
    { key: "done", label: "Done", at: order.done_at },
  ];

  const cancelRequested = order.cancellation_requested && order.status !== "cancelled";

  return (
    <div className={`rounded-2xl border p-4 sm:p-5 ${cancelRequested ? "border-destructive/40 bg-destructive/5" : "border-border bg-card"}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex-1 min-w-[200px]">
          <div className="font-medium">
            {order.customer_name} <span className="text-muted-foreground">— {order.drink} ({order.size})</span>
          </div>
          {order.notes && <div className="mt-0.5 text-sm italic text-muted-foreground">"{order.notes}"</div>}
          <div className="mt-1 text-xs text-muted-foreground">
            #{order.id.slice(0, 8)} · placed {new Date(order.created_at).toLocaleString()}
          </div>
        </div>
        <StatusBadge status={order.status} />
      </div>

      {cancelRequested && (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          <span className="font-medium">⚠ Customer requested cancellation</span>
          <span className="text-xs opacity-80">
            {order.cancellation_requested_at && new Date(order.cancellation_requested_at).toLocaleString()}
          </span>
          <div className="ml-auto flex gap-2">
            <button
              onClick={() => onChange(order, "cancelled", "Cancellation approved")}
              className="rounded-full bg-destructive px-3 py-1.5 text-xs font-medium text-destructive-foreground hover:opacity-90"
            >
              Approve cancel
            </button>
          </div>
        </div>
      )}

      {/* Step progress with timestamps */}
      <div className="mt-4 grid grid-cols-4 gap-2">
        {stamps.map((s, idx) => {
          const reached = idx <= i;
          return (
            <div key={s.key} className="flex flex-col gap-1">
              <div className={`h-1.5 rounded-full transition-colors ${reached ? "bg-primary" : "bg-muted"}`} />
              <div className="flex items-baseline justify-between gap-1">
                <span className={`text-xs font-medium uppercase tracking-wider ${reached ? "text-foreground" : "text-muted-foreground"}`}>
                  {s.label}
                </span>
              </div>
              <span className="text-[11px] text-muted-foreground">
                {s.at ? new Date(s.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—"}
              </span>
            </div>
          );
        })}
      </div>

      {/* Controls */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Audit note (optional)"
          maxLength={200}
          className="min-w-0 flex-1 rounded-lg border border-input bg-background px-3 py-2 text-sm outline-none ring-ring/30 focus:ring-2"
        />
        {next && (
          <button
            onClick={() => { onChange(order, next, note); setNote(""); }}
            className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
          >
            Mark {next} <ChevronRight className="h-4 w-4" />
          </button>
        )}
        <select
          value={order.status}
          onChange={(e) => { onChange(order, e.target.value as OrderStatus, note); setNote(""); }}
          className="rounded-lg border border-input bg-background px-3 py-2 text-sm capitalize"
        >
          {ORDER_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        {order.status !== "pending" && (
          <button
            onClick={() => { onChange(order, "pending", note || "reverted"); setNote(""); }}
            title="Revert to pending"
            className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-2 text-sm hover:bg-secondary"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
        )}
        <button
          onClick={onAudit}
          className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-2 text-sm hover:bg-secondary"
        >
          <History className="h-4 w-4" /> Log
        </button>
      </div>
    </div>
  );
}

function AuditDrawer({ order, onClose }: { order: Order; onClose: () => void }) {
  const [entries, setEntries] = useState<AuditEntry[] | null>(null);

  useEffect(() => {
    supabase
      .from("order_audit_log")
      .select("id,from_status,to_status,note,created_at")
      .eq("order_id", order.id)
      .order("created_at", { ascending: false })
      .then(({ data }) => setEntries((data as AuditEntry[]) ?? []));
  }, [order.id]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[80vh] w-full max-w-md overflow-hidden rounded-t-2xl border border-border bg-background sm:rounded-2xl"
      >
        <div className="flex items-center justify-between border-b border-border p-4">
          <div>
            <div className="font-semibold">Audit log</div>
            <div className="text-xs text-muted-foreground">{order.customer_name} · #{order.id.slice(0, 8)}</div>
          </div>
          <button onClick={onClose} className="rounded-full p-1.5 hover:bg-secondary"><X className="h-4 w-4" /></button>
        </div>
        <div className="max-h-[60vh] overflow-y-auto p-4">
          {entries === null ? (
            <div className="h-20 animate-pulse rounded-lg bg-muted" />
          ) : entries.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No status changes yet.</p>
          ) : (
            <ol className="space-y-3">
              {entries.map((e) => (
                <li key={e.id} className="rounded-lg border border-border bg-card p-3">
                  <div className="flex items-center gap-2 text-sm">
                    {e.from_status && <span className="capitalize text-muted-foreground">{e.from_status}</span>}
                    {e.from_status && <ChevronRight className="h-3 w-3 text-muted-foreground" />}
                    <span className="font-medium capitalize text-primary">{e.to_status}</span>
                  </div>
                  {e.note && <p className="mt-1 text-sm italic">"{e.note}"</p>}
                  <p className="mt-1 text-xs text-muted-foreground">{new Date(e.created_at).toLocaleString()}</p>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const cls =
    status === "accepted" || status === "ready" || status === "done"
      ? "bg-primary/15 text-primary"
      : status === "rejected" || status === "cancelled"
      ? "bg-destructive/15 text-destructive"
      : "bg-secondary text-secondary-foreground";
  return <span className={`rounded-full px-3 py-1 text-xs font-medium capitalize ${cls}`}>{status}</span>;
}

function Empty({ text }: { text: string }) {
  return <div className="rounded-2xl border border-dashed border-border bg-card/50 p-10 text-center text-muted-foreground">{text}</div>;
}
