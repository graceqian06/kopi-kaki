import { createFileRoute, Link } from "@tanstack/react-router";
import { DRINKS } from "@/lib/menu";
import { ArrowRight, Coffee } from "lucide-react";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Menu — Hearth & Bean" },
      { name: "description", content: "Browse our handcrafted espresso menu and place an order." },
    ],
  }),
  component: MenuPage,
});

function MenuPage() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
      <section className="mb-14 max-w-2xl">
        <p className="mb-3 text-sm font-medium uppercase tracking-[0.2em] text-primary/70">Today's pour</p>
        <h1 className="text-5xl font-semibold leading-[1.05] text-foreground sm:text-6xl">
          Slow coffee,
          <br />
          <span className="italic text-primary">made with care.</span>
        </h1>
        <p className="mt-5 text-lg text-muted-foreground">
          Order ahead and skip the line, or join one of our weekly tasting sessions.
        </p>
      </section>

      <h2 className="mb-6 text-2xl font-semibold">The Menu</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        {DRINKS.map((d) => (
          <Link
            key={d.id}
            to="/order"
            search={{ drink: d.id }}
            className="group flex items-start gap-4 rounded-2xl border border-border bg-card p-5 transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-lg"
          >
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-secondary text-primary">
              <Coffee className="h-5 w-5" />
            </div>
            <div className="flex-1">
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="font-display text-xl font-semibold">{d.name}</h3>
                <span className="font-medium text-primary">${d.price.toFixed(2)}</span>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">{d.desc}</p>
            </div>
          </Link>
        ))}
      </div>

      <div className="mt-10">
        <Link
          to="/order"
          className="inline-flex items-center gap-2 rounded-full bg-primary px-6 py-3 font-medium text-primary-foreground transition-opacity hover:opacity-90"
        >
          Place an order <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    </main>
  );
}
