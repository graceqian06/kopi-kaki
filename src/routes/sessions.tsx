import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { z } from "zod";
import { toast } from "sonner";
import { Calendar, Users, Lock } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/sessions")({
  head: () => ({
    meta: [
      { title: "Weekly Sessions — RC4 Coffee Academy" },
      { name: "description", content: "Reserve a seat at one of our weekly tasting sessions." },
    ],
  }),
  component: SessionsPage,
});

type Session = { id: string; label: string; session_date: string; week_number: number; year: number; max_capacity: number; special_drink: string };
type Signup = { id: string; session_id: string; telegram_handle: string; status: string; sessions: { week_number: number; year: number } | null };

const signupSchema = z.object({
  name: z.string().trim().min(1, "Enter your name").max(80),
  telegram_handle: z
    .string()
    .trim()
    .min(1, "Enter your Telegram handle")
    .max(40)
    .transform((v) => v.replace(/^@+/, ""))
    .pipe(
      z
        .string()
        .min(1, "Enter your Telegram handle")
        .regex(/^[A-Za-z0-9_]+$/, "Invalid Telegram handle")
    )
    .transform((v) => "@" + v),
});

function SessionsPage() {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [signups, setSignups] = useState<Signup[]>([]);
  const [name, setName] = useState("");
  const [handle, setHandle] = useState("");
  const [loading, setLoading] = useState(true);

  // Restore saved name/handle so refresh preserves "Pending / Accepted" status
  useEffect(() => {
    try {
      const savedName = localStorage.getItem("rc4_name") ?? "";
      const savedHandle = localStorage.getItem("rc4_handle") ?? "";
      if (savedName) setName(savedName);
      if (savedHandle) setHandle(savedHandle);
    } catch {}
  }, []);

  useEffect(() => { try { localStorage.setItem("rc4_name", name); } catch {} }, [name]);
  useEffect(() => { try { localStorage.setItem("rc4_handle", handle); } catch {} }, [handle]);

  const load = async () => {
    const today = new Date().toISOString().slice(0, 10);
    const [s1, s2] = await Promise.all([
      supabase.from("sessions").select("*").eq("published", true).gte("session_date", today).order("session_date"),
      supabase.from("session_signups").select("id,session_id,telegram_handle,status,sessions(week_number,year)"),
    ]);
    setSessions((s1.data ?? []) as Session[]);
    setSignups((s2.data ?? []) as unknown as Signup[]);
    setLoading(false);
  };

  useEffect(() => {
    load();
    // Realtime: refresh whenever sessions or signups change anywhere
    const channel = supabase
      .channel("sessions-public")
      .on("postgres_changes", { event: "*", schema: "public", table: "session_signups" }, () => load())
      .on("postgres_changes", { event: "*", schema: "public", table: "sessions" }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, []);

  const normHandle = useMemo(() => handle.trim().replace(/^@/, "").toLowerCase(), [handle]);

  // Map of session_id -> accepted count
  const acceptedCount = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of signups) if (s.status === "accepted") m.set(s.session_id, (m.get(s.session_id) ?? 0) + 1);
    return m;
  }, [signups]);

  // Weeks where THIS handle is locked out (was accepted in week N -> locked in N+1)
  const lockedWeeks = useMemo(() => {
    const set = new Set<string>(); // "year-week"
    if (!normHandle) return set;
    for (const s of signups) {
      if (s.telegram_handle.replace(/^@/, "").toLowerCase() !== normHandle) continue;
      if (s.status !== "accepted" || !s.sessions) continue;
      const next = nextWeek(s.sessions.year, s.sessions.week_number);
      set.add(`${next.year}-${next.week}`);
    }
    return set;
  }, [signups, normHandle]);

  const userSignupBySession = useMemo(() => {
    const m = new Map<string, Signup>();
    if (!normHandle) return m;
    for (const s of signups) {
      if (s.telegram_handle.replace(/^@/, "").toLowerCase() === normHandle) m.set(s.session_id, s);
    }
    return m;
  }, [signups, normHandle]);

  const unpoll = async (signupId: string) => {
    if (!confirm("Remove your request from this session?")) return;
    const { error } = await supabase.from("session_signups").delete().eq("id", signupId);
    if (error) { toast.error(error.message || "Could not remove request."); return; }
    toast.success("Request removed.");
    load();
  };

  const join = async (session: Session) => {
    const parsed = signupSchema.safeParse({ name, telegram_handle: handle });
    if (!parsed.success) { toast.error(parsed.error.issues[0].message); return; }
    // schema already normalises to "@handle" (strips extra @ and re-prepends)

    if (lockedWeeks.has(`${session.year}-${session.week_number}`)) {
      toast.error("You're locked out of this week (joined the previous week).");
      return;
    }
    // Note: full sessions still allow signup → user is waitlisted by the DB trigger.
    if (userSignupBySession.has(session.id)) {
      toast.error("You already requested this session.");
      return;
    }
    const { data, error } = await supabase.from("session_signups").insert({
      session_id: session.id,
      name: parsed.data.name,
      telegram_handle: parsed.data.telegram_handle,
    }).select("status").single();
    if (error) {
      if (error.code === "23505") {
        toast.error("You already have a request for this session.");
      } else if (error.message?.includes("already signed up for another slot")) {
        toast.error("You've already signed up for another slot this week.");
      } else {
        toast.error(error.message || "Could not sign up.");
      }
      return;
    }
    if (data?.status === "accepted") {
      toast.success("Confirmed! Your seat is reserved 🎉");
    } else if (data?.status === "waitlisted") {
      toast.success("You're on the waitlist — we'll let you know if a seat opens.");
    } else {
      toast.success("Signup submitted!");
    }
    load();
  };

  // Group sessions by week
  const grouped = useMemo(() => {
    const g = new Map<string, { year: number; week: number; special: string; sessions: Session[] }>();
    for (const s of sessions) {
      const key = `${s.year}-${s.week_number}`;
      if (!g.has(key)) g.set(key, { year: s.year, week: s.week_number, special: s.special_drink ?? "", sessions: [] });
      g.get(key)!.sessions.push(s);
    }
    for (const v of g.values()) v.sessions.sort((a, b) => a.label.localeCompare(b.label));
    // Newest week first
    return Array.from(g.values()).sort((a, b) => (b.year - a.year) || (b.week - a.week));
  }, [sessions]);

  return (
    <main className="mx-auto max-w-5xl px-4 py-12 sm:px-6">
      <h1 className="text-4xl font-semibold">Weekly Tasting Sessions</h1>
      <p className="mt-2 max-w-xl text-muted-foreground">
        Three sessions a week, six seats each. Once accepted, you'll skip the next week to give others a turn.
      </p>

      <div className="mt-8 grid gap-3 rounded-2xl border border-border bg-card p-5 sm:grid-cols-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Your name"
          maxLength={80}
          className="rounded-lg border border-input bg-background px-4 py-2.5 outline-none ring-ring/30 focus:ring-2"
        />
        <input
          value={handle}
          onChange={(e) => setHandle(e.target.value)}
          placeholder="@telegram_handle"
          maxLength={40}
          className="rounded-lg border border-input bg-background px-4 py-2.5 outline-none ring-ring/30 focus:ring-2"
        />
      </div>

      {/* Your status — visible whenever a handle is entered/remembered */}
      {normHandle && userSignupBySession.size > 0 && (
        <div className="mt-4 rounded-2xl border border-border bg-card p-4">
          <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Your requests</div>
          <ul className="mt-2 space-y-1.5 text-sm">
            {Array.from(userSignupBySession.values()).map((sg) => {
              const sess = sessions.find((x) => x.id === sg.session_id);
              return (
                <li key={sg.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {sess ? `${sess.label.split(" - ")[0]} · ${new Date(sess.session_date).toLocaleDateString(undefined, { month: "short", day: "numeric" })}` : "Session"}
                  </span>
                  <span className="flex items-center gap-2">
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      sg.status === "accepted" ? "bg-primary/15 text-primary" :
                      sg.status === "rejected" ? "bg-destructive/15 text-destructive" :
                      sg.status === "waitlisted" ? "bg-accent/30 text-foreground" :
                      "bg-secondary text-secondary-foreground"
                    }`}>
                      {sg.status === "accepted" ? "Confirmed ✓" :
                       sg.status === "rejected" ? "Not selected" :
                       sg.status === "waitlisted" ? "Waitlisted" :
                       "Pending review"}
                    </span>
                    <button
                      onClick={() => unpoll(sg.id)}
                      className="rounded-full border border-border px-2.5 py-0.5 text-xs font-medium text-muted-foreground hover:bg-destructive/10 hover:text-destructive hover:border-destructive/40 transition-colors"
                    >
                      Unpoll
                    </button>
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">Updates live as soon as anything changes. Your handle is remembered on this device.</p>
        </div>
      )}

      {loading ? (
        <div className="mt-8 h-40 animate-pulse rounded-2xl bg-muted" />
      ) : grouped.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-dashed border-border bg-card/50 p-10 text-center text-muted-foreground">
          No sessions open right now. Check back soon — we release the week's slots on Sunday evenings.
        </div>
      ) : (
        <div className="mt-10 space-y-10">
          {grouped.map((wk) => (
            <section key={`${wk.year}-${wk.week}`}>
              <div className="mb-4">
                <h2 className="flex items-center gap-2 text-2xl font-semibold">
                  Week {wk.week}
                  {lockedWeeks.has(`${wk.year}-${wk.week}`) && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-destructive/10 px-3 py-1 text-xs font-medium text-destructive">
                      <Lock className="h-3 w-3" /> Locked for you
                    </span>
                  )}
                </h2>
                {wk.special && (
                  <p className="mt-1 text-base text-primary">
                    Featuring <span className="font-medium">{wk.special}</span>
                  </p>
                )}
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                {wk.sessions.map((s) => {
                  const taken = acceptedCount.get(s.id) ?? 0;
                  const remaining = Math.max(0, s.max_capacity - taken);
                  const userStatus = userSignupBySession.get(s.id)?.status;
                  const locked = lockedWeeks.has(`${s.year}-${s.week_number}`);
                  const full = remaining <= 0;
                  const fillPct = Math.min(100, (taken / s.max_capacity) * 100);
                  return (
                    <div key={s.id} className="flex flex-col rounded-2xl border border-border bg-card p-5">
                      <div className="mb-3 flex items-center gap-2 text-sm text-muted-foreground">
                        <Calendar className="h-4 w-4" />
                        {new Date(s.session_date).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" })}
                      </div>
                      <h3 className="font-display text-lg font-semibold">{s.label.split(" - ")[0]}</h3>
                      <div className="mt-3 flex items-center gap-2 text-sm">
                        <Users className="h-4 w-4 text-primary" />
                        <span className="font-medium">{remaining}</span>
                        <span className="text-muted-foreground">of {s.max_capacity} seats left</span>
                      </div>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
                        <div className="h-full bg-primary transition-all" style={{ width: `${fillPct}%` }} />
                      </div>
                      <button
                        onClick={() => join(s)}
                        disabled={locked || !!userStatus}
                        className="mt-4 rounded-full bg-primary py-2.5 text-sm font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {userStatus === "accepted" ? "Accepted ✓" :
                         userStatus === "rejected" ? "Rejected" :
                         userStatus === "waitlisted" ? "Waitlisted" :
                         userStatus === "pending" ? "Pending review" :
                         locked ? "Locked out" :
                         full ? "Full — join waitlist" : "Request seat"}
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </main>
  );
}

function nextWeek(year: number, week: number): { year: number; week: number } {
  // Approximate: ISO weeks usually 52, occasionally 53. Good enough for short horizon.
  const weeksInYear = isoWeeksInYear(year);
  if (week + 1 > weeksInYear) return { year: year + 1, week: 1 };
  return { year, week: week + 1 };
}

function isoWeeksInYear(year: number): number {
  const d = new Date(Date.UTC(year, 11, 28));
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day + 3);
  const firstThursday = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  const diff = (d.valueOf() - firstThursday.valueOf()) / 86400000;
  return 1 + Math.round(diff / 7);
}
