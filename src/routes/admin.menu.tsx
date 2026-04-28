import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Plus, X, GripVertical, ArrowUp, ArrowDown } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/admin/menu")({
  component: MenuAdminPage,
});

type Item = {
  id: string;
  name: string;
  description: string;
  price: number;
  available: boolean;
  sort_order: number;
};

function MenuAdminPage() {
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);

  const load = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("menu_items")
      .select("id,name,description,price,available,sort_order")
      .order("sort_order", { ascending: true });
    if (error) toast.error(error.message);
    setItems(((data ?? []) as Item[]).map((d) => ({ ...d, price: Number(d.price) })));
    setLoading(false);
  };
  useEffect(() => { load(); }, []);

  const updateField = async (item: Item, patch: Partial<Item>) => {
    const next = { ...item, ...patch };
    setItems((prev) => prev.map((i) => (i.id === item.id ? next : i)));
    const { error } = await supabase.from("menu_items").update(patch).eq("id", item.id);
    if (error) {
      toast.error(error.message);
      load();
    }
  };

  const remove = async (item: Item) => {
    if (!confirm(`Delete "${item.name}"? This can't be undone.`)) return;
    const { error } = await supabase.from("menu_items").delete().eq("id", item.id);
    if (error) { toast.error(error.message); return; }
    toast.success("Deleted");
    load();
  };

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold">Menu</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Add, edit, or hide drinks. Hidden items disappear from the public menu.
          </p>
        </div>
        <button
          onClick={() => setAdding(true)}
          className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
        >
          <Plus className="h-4 w-4" /> Add item
        </button>
      </div>

      {loading ? (
        <div className="mt-6 h-40 animate-pulse rounded-2xl bg-muted" />
      ) : items.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-border bg-card/50 p-10 text-center text-sm text-muted-foreground">
          No items yet. Click "Add item" to create your first drink.
        </div>
      ) : (
        <div className="mt-6 space-y-3">
          {items.map((item) => (
            <ItemRow key={item.id} item={item} onUpdate={updateField} onDelete={remove} />
          ))}
        </div>
      )}

      {adding && (
        <AddDrawer
          existingIds={items.map((i) => i.id)}
          nextSort={(items[items.length - 1]?.sort_order ?? 0) + 10}
          onClose={() => setAdding(false)}
          onAdded={() => { setAdding(false); load(); }}
        />
      )}
    </main>
  );
}

function ItemRow({ item, onUpdate, onDelete }: {
  item: Item;
  onUpdate: (item: Item, patch: Partial<Item>) => void;
  onDelete: (item: Item) => void;
}) {
  const [name, setName] = useState(item.name);
  const [desc, setDesc] = useState(item.description);
  const [price, setPrice] = useState(item.price.toFixed(2));

  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-start gap-3">
        <GripVertical className="mt-2 h-4 w-4 text-muted-foreground" />
        <div className="flex-1 min-w-[200px] space-y-2">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => name !== item.name && onUpdate(item, { name: name.trim() })}
            placeholder="Drink name"
            className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm font-medium"
          />
          <textarea
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            onBlur={() => desc !== item.description && onUpdate(item, { description: desc.trim() })}
            placeholder="Description"
            rows={2}
            className="w-full resize-none rounded-lg border border-input bg-background px-3 py-2 text-sm"
          />
        </div>
        <div className="flex flex-col items-end gap-2">
          <div className="flex items-center gap-1">
            <span className="text-sm text-muted-foreground">$</span>
            <input
              type="number"
              step="0.01"
              min="0"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              onBlur={() => {
                const v = Number(price);
                if (!isNaN(v) && v !== item.price) onUpdate(item, { price: v });
                else setPrice(item.price.toFixed(2));
              }}
              className="w-24 rounded-lg border border-input bg-background px-3 py-2 text-right text-sm font-medium"
            />
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={item.available}
              onChange={(e) => onUpdate(item, { available: e.target.checked })}
            />
            <span className={item.available ? "text-primary font-medium" : "text-muted-foreground"}>
              {item.available ? "Visible" : "Hidden"}
            </span>
          </label>
          <input
            type="number"
            value={item.sort_order}
            onChange={(e) => onUpdate(item, { sort_order: Number(e.target.value) })}
            title="Sort order (lower = first)"
            className="w-20 rounded-lg border border-input bg-background px-2 py-1 text-right text-xs"
          />
          <button
            onClick={() => onDelete(item)}
            className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1 text-xs text-destructive hover:bg-destructive/10"
          >
            <X className="h-3 w-3" /> Delete
          </button>
        </div>
      </div>
    </div>
  );
}

function AddDrawer({ existingIds, nextSort, onClose, onAdded }: {
  existingIds: string[];
  nextSort: number;
  onClose: () => void;
  onAdded: () => void;
}) {
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [price, setPrice] = useState("5.00");
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const trimmedName = name.trim();
    if (!trimmedName) { toast.error("Enter a name"); return; }
    const numPrice = Number(price);
    if (isNaN(numPrice) || numPrice < 0) { toast.error("Invalid price"); return; }
    let id = trimmedName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    if (!id) { toast.error("Name must contain letters or numbers"); return; }
    let suffix = 2;
    const baseId = id;
    while (existingIds.includes(id)) { id = `${baseId}-${suffix++}`; }

    setBusy(true);
    const { error } = await supabase.from("menu_items").insert({
      id,
      name: trimmedName,
      description: desc.trim(),
      price: numPrice,
      available: true,
      sort_order: nextSort,
    });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success("Added");
    onAdded();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-t-2xl border border-border bg-background sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-border p-4">
          <div className="font-semibold">Add menu item</div>
          <button onClick={onClose} className="rounded-full p-1.5 hover:bg-secondary"><X className="h-4 w-4" /></button>
        </div>
        <div className="space-y-3 p-4">
          <div>
            <label className="mb-1 block text-xs font-medium uppercase tracking-wider text-muted-foreground">Name</label>
            <input value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium uppercase tracking-wider text-muted-foreground">Description</label>
            <textarea value={desc} onChange={(e) => setDesc(e.target.value)} rows={3} className="w-full resize-none rounded-lg border border-input bg-background px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium uppercase tracking-wider text-muted-foreground">Price ($)</label>
            <input type="number" step="0.01" min="0" value={price} onChange={(e) => setPrice(e.target.value)} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" />
          </div>
          <button onClick={submit} disabled={busy} className="mt-2 w-full rounded-full bg-primary py-2.5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50">
            {busy ? "…" : "Add item"}
          </button>
        </div>
      </div>
    </div>
  );
}
