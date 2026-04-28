import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Plus, ArrowRightLeft, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/admin/signups")({
  component: SignupsPage,
});

type Session = {
  id: string;
  label: string;
  session_date: string;
  year: number;
  week_number: number;
  max_capacity: number;
  published: boolean;
};
type Signup = {
  id: string;
  session_id: string;
  name: string;
  telegram_handle: string;
  status: string;
  admin_override: boolean;
  created_at: string;
  sessions: { label: string; session_date: string } | null;
};

function SignupsPage() {
  const [signups, setSignups] = useState<Signup[]>([]);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [adding, setAdding] = useState(false);
  const [moving, setMoving] = useState<Signup | null>(null);

  const load = async () => {
    const [s, sess] = await Promise.all([
      supabase.from("session_signups").select("*,sessions(label,session_date)").order("created_at", { ascending: false }),
      supabase.from("sessions").select("*").order("session_date", { ascending: true }),
    ]);
    setSignups((s.data ?? []) as unknown as Signup[]);
    setSessions((sess.data ?? []) as Session[]);
  };
  useEffect(() => { load(); }, []);

  const counts = useMemo(() => {
    const m = new Map<string, number>();
    signups.filter((s) => s.status === "accepted").forEach((s) => m.set(s.session_id, (m.get(s.session_id) ?? 0) + 1));
    return m;
  }, [signups]);

  const update = async (id: string, status: "accepted" | "rejected") => {
    const { error } = await supabase.from("session_signups").update({ status }).eq("id", id);
    if (error) toast.error("Update failed");
    else { toast.success(status === "accepted" ? "Confirmed" : "Rejected"); load(); }
  };

  const move = async (signup: Signup, newSessionId: string) => {
    const { error } = await supabase
      .from("session_signups")
      .update({ session_id: newSessionId, admin_override: true })
      .eq("id", signup.id);
    if (error) { toast.error(error.message); return; }
    toast.success("Moved");
    setMoving(null);
    load();
  };

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-3xl font-semibold">Sessions & signups</h1>
          <p className="mt-1 text-sm text-muted-foreground">Confirm, reject, add walk-ins, or move people between sessions.</p>
        </div>
        <button onClick={() => setAdding(true)} className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90">
          <Plus className="h-4 w-4" /> Add walk-in
        </button>
      </div>

      {/* Session capacity overview */}
      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {sessions.map((s) => {
          const used = counts.get(s.id) ?? 0;
          const full = used >= s.max_capacity;
          return (
            <div key={s.id} className="rounded-2xl border border-border bg-card p-4">
              <div className="font-medium">{s.label}</div>
              <div className="text-sm text-muted-foreground">{s.session_date} · Week {s.week_number}</div>
              <div className={`mt-2 text-sm font-medium ${full ? "text-destructive" : "text-primary"}`}>
                {used} / {s.max_capacity} confirmed
              </div>
            </div>
          );
        })}
      </div>

      <h2 className="mt-10 text-lg font-semibold">All signups</h2>
      <div className="mt-3 space-y-3">
        {signups.length === 0 && (
          <div className="rounded-2xl border border-dashed border-border bg-card/50 p-10 text-center text-muted-foreground">No signups yet.</div>
        )}
        {signups.map((s) => (
          <div key={s.id} className="flex flex-wrap items-center gap-4 rounded-2xl border border-border bg-card p-4">
            <div className="flex-1 min-w-[200px]">
              <div className="font-medium">
                {s.name} <span className="text-muted-foreground">— {s.telegram_handle}</span>
                {s.admin_override && <span className="ml-2 rounded-full bg-accent/30 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider">override</span>}
              </div>
              <div className="mt-0.5 text-sm text-muted-foreground">{s.sessions?.label} · {s.sessions?.session_date}</div>
              <div className="mt-1 text-xs text-muted-foreground">{new Date(s.created_at).toLocaleString()}</div>
            </div>
            <StatusBadge status={s.status} />
            {s.status !== "accepted" && (
              <button onClick={() => update(s.id, "accepted")} className="rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90">
                Confirm
              </button>
            )}
            {s.status !== "rejected" && (
              <button onClick={() => update(s.id, "rejected")} className="rounded-full border border-border px-4 py-2 text-sm font-medium hover:bg-secondary">
                Reject
              </button>
            )}
            <button onClick={() => setMoving(s)} className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-2 text-sm hover:bg-secondary" title="Move to another session">
              <ArrowRightLeft className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>

      {adding && <AddDrawer sessions={sessions} onClose={() => setAdding(false)} onAdded={() => { setAdding(false); load(); }} />}
      {moving && <MoveDrawer signup={moving} sessions={sessions} onClose={() => setMoving(null)} onMove={(sid) => move(moving, sid)} />}
    </main>
  );
}

function AddDrawer({ sessions, onClose, onAdded }: { sessions: Session[]; onClose: () => void; onAdded: () => void }) {
  const [name, setName] = useState("");
  const [handle, setHandle] = useState("");
  const [sessionId, setSessionId] = useState(sessions[0]?.id ?? "");
  const [autoConfirm, setAutoConfirm] = useState(true);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!name.trim() || !handle.trim() || !sessionId) { toast.error("Fill in all fields"); return; }
    setBusy(true);
    const { error } = await supabase.from("session_signups").insert({
      session_id: sessionId,
      name: name.trim(),
      telegram_handle: handle.trim().startsWith("@") ? handle.trim() : `@${handle.trim()}`,
      status: autoConfirm ? "accepted" : "pending",
      admin_override: true,
    });
    setBusy(false);
    if (error) {
      if (error.code === "23505") toast.error("This handle already has an active signup for that session.");
      else toast.error(error.message);
      return;
    }
    toast.success("Walk-in added");
    onAdded();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-t-2xl border border-border bg-background sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-border p-4">
          <div className="font-semibold">Add walk-in</div>
          <button onClick={onClose} className="rounded-full p-1.5 hover:bg-secondary"><X className="h-4 w-4" /></button>
        </div>
        <div className="space-y-3 p-4">
          <Field label="Name">
            <input value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" />
          </Field>
          <Field label="Telegram handle">
            <input value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="@username" className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" />
          </Field>
          <Field label="Session">
            <select value={sessionId} onChange={(e) => setSessionId(e.target.value)} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm">
              {sessions.map((s) => <option key={s.id} value={s.id}>{s.label} — {s.session_date}</option>)}
            </select>
          </Field>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={autoConfirm} onChange={(e) => setAutoConfirm(e.target.checked)} />
            Auto-confirm (bypass lockout rule)
          </label>
          <button onClick={submit} disabled={busy} className="mt-2 w-full rounded-full bg-primary py-2.5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50">
            {busy ? "…" : "Add signup"}
          </button>
        </div>
      </div>
    </div>
  );
}

function MoveDrawer({ signup, sessions, onClose, onMove }: { signup: Signup; sessions: Session[]; onClose: () => void; onMove: (sid: string) => void }) {
  const [sid, setSid] = useState(signup.session_id);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-t-2xl border border-border bg-background sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-border p-4">
          <div>
            <div className="font-semibold">Move signup</div>
            <div className="text-xs text-muted-foreground">{signup.name} ({signup.telegram_handle})</div>
          </div>
          <button onClick={onClose} className="rounded-full p-1.5 hover:bg-secondary"><X className="h-4 w-4" /></button>
        </div>
        <div className="space-y-3 p-4">
          <Field label="Move to session">
            <select value={sid} onChange={(e) => setSid(e.target.value)} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm">
              {sessions.map((s) => <option key={s.id} value={s.id}>{s.label} — {s.session_date}</option>)}
            </select>
          </Field>
          <button onClick={() => onMove(sid)} disabled={sid === signup.session_id} className="w-full rounded-full bg-primary py-2.5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50">
            Move
          </button>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium uppercase tracking-wider text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

function StatusBadge({ status }: { status: string }) {
  const cls =
    status === "accepted" ? "bg-primary/15 text-primary"
    : status === "rejected" ? "bg-destructive/15 text-destructive"
    : "bg-secondary text-secondary-foreground";
  return <span className={`rounded-full px-3 py-1 text-xs font-medium capitalize ${cls}`}>{status}</span>;
}
