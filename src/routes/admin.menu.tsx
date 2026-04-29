import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Plus, X, GripVertical, ArrowUp, ArrowDown, Settings2, ChevronDown, ChevronUp, Trash2, Check } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllOptions, type GroupWithChoices } from "@/lib/options";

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
  const [groups, setGroups] = useState<GroupWithChoices[]>([]);
  const [itemGroups, setItemGroups] = useState<Record<string, string[]>>({});
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);

  const load = async () => {
    setLoading(true);
    const [itemsRes, optsRes, linksRes] = await Promise.all([
      supabase.from("menu_items").select("id,name,description,price,available,sort_order").order("sort_order", { ascending: true }),
      fetchAllOptions(),
      supabase.from("menu_item_option_groups").select("menu_item_id,group_id,sort_order").order("sort_order", { ascending: true }),
    ]);
    if (itemsRes.error) toast.error(itemsRes.error.message);
    setItems(((itemsRes.data ?? []) as Item[]).map((d) => ({ ...d, price: Number(d.price) })));
    setGroups(optsRes.groups);
    const map: Record<string, string[]> = {};
    for (const link of (linksRes.data ?? []) as { menu_item_id: string; group_id: string }[]) {
      (map[link.menu_item_id] ??= []).push(link.group_id);
    }
    setItemGroups(map);
    setLoading(false);
  };
  useEffect(() => {
    load();
    const channel = supabase
      .channel("admin-menu")
      .on("postgres_changes", { event: "*", schema: "public", table: "menu_items" }, () => load())
      .on("postgres_changes", { event: "*", schema: "public", table: "option_groups" }, () => load())
      .on("postgres_changes", { event: "*", schema: "public", table: "option_choices" }, () => load())
      .on("postgres_changes", { event: "*", schema: "public", table: "menu_item_option_groups" }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, []);

  const toggleGroup = async (itemId: string, groupId: string, attach: boolean) => {
    if (attach) {
      const sort_order = (itemGroups[itemId]?.length ?? 0) * 10;
      const { error } = await supabase.from("menu_item_option_groups").insert({ menu_item_id: itemId, group_id: groupId, sort_order });
      if (error) { toast.error(error.message); return; }
    } else {
      const { error } = await supabase.from("menu_item_option_groups").delete().eq("menu_item_id", itemId).eq("group_id", groupId);
      if (error) { toast.error(error.message); return; }
    }
    setItemGroups((prev) => {
      const next = { ...prev };
      const cur = new Set(next[itemId] ?? []);
      if (attach) cur.add(groupId); else cur.delete(groupId);
      next[itemId] = [...cur];
      return next;
    });
  };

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

  const persistOrder = async (ordered: Item[]) => {
    const updates = ordered
      .map((it, idx) => ({ it, newOrder: (idx + 1) * 10 }))
      .filter(({ it, newOrder }) => it.sort_order !== newOrder);
    if (updates.length === 0) return;
    const renumbered = ordered.map((it, idx) => ({ ...it, sort_order: (idx + 1) * 10 }));
    setItems(renumbered);
    const results = await Promise.all(
      updates.map(({ it, newOrder }) =>
        supabase.from("menu_items").update({ sort_order: newOrder }).eq("id", it.id)
      )
    );
    if (results.some((r) => r.error)) {
      toast.error("Failed to save order");
      load();
    }
  };

  const moveTo = (fromIdx: number, toIdx: number) => {
    if (fromIdx === toIdx || toIdx < 0 || toIdx >= items.length) return;
    const next = [...items];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    persistOrder(next);
  };

  const dragIdx = useRef<number | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold">Menu</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Drag to reorder. Expand any item to edit its customisation options inline.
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
          {items.map((item, idx) => (
            <div
              key={item.id}
              onDragOver={(e) => { e.preventDefault(); if (overIdx !== idx) setOverIdx(idx); }}
              onDrop={(e) => {
                e.preventDefault();
                const from = dragIdx.current;
                dragIdx.current = null;
                setOverIdx(null);
                if (from === null) return;
                moveTo(from, idx);
              }}
              className={overIdx === idx && dragIdx.current !== null && dragIdx.current !== idx ? "rounded-2xl ring-2 ring-primary" : ""}
            >
              <ItemRow
                item={item}
                isFirst={idx === 0}
                isLast={idx === items.length - 1}
                onUpdate={updateField}
                onDelete={remove}
                onMoveUp={() => moveTo(idx, idx - 1)}
                onMoveDown={() => moveTo(idx, idx + 1)}
                onDragStart={() => { dragIdx.current = idx; }}
                onDragEnd={() => { dragIdx.current = null; setOverIdx(null); }}
                allGroups={groups}
                attachedGroupIds={itemGroups[item.id] ?? []}
                onToggleGroup={(gid, attach) => toggleGroup(item.id, gid, attach)}
                reload={load}
              />
            </div>
          ))}
        </div>
      )}

      {adding && (
        <AddDrawer
          existingIds={items.map((i) => i.id)}
          nextSort={(items[items.length - 1]?.sort_order ?? 0) + 10}
          allGroups={groups}
          onClose={() => setAdding(false)}
          onAdded={() => { setAdding(false); load(); }}
        />
      )}
    </main>
  );
}

function ItemRow({ item, isFirst, isLast, onUpdate, onDelete, onMoveUp, onMoveDown, onDragStart, onDragEnd, allGroups, attachedGroupIds, onToggleGroup, reload }: {
  item: Item;
  isFirst: boolean;
  isLast: boolean;
  onUpdate: (item: Item, patch: Partial<Item>) => void;
  onDelete: (item: Item) => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onDragStart: () => void;
  onDragEnd: () => void;
  allGroups: GroupWithChoices[];
  attachedGroupIds: string[];
  onToggleGroup: (groupId: string, attach: boolean) => void;
  reload: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [name, setName] = useState(item.name);
  const [desc, setDesc] = useState(item.description);
  const [price, setPrice] = useState(item.price.toFixed(2));
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);

  const attachedGroups = allGroups.filter((g) => attachedGroupIds.includes(g.id));
  const unattachedGroups = allGroups.filter((g) => !attachedGroupIds.includes(g.id));

  return (
    <div className="rounded-2xl border border-border bg-card">
      {/* Collapsed header — click to expand */}
      <div className="flex items-center gap-2 p-3">
        <span
          draggable
          onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; onDragStart(); }}
          onDragEnd={onDragEnd}
          className="cursor-grab active:cursor-grabbing text-muted-foreground hover:text-foreground p-1"
          title="Drag to reorder"
        >
          <GripVertical className="h-4 w-4" />
        </span>
        <div className="flex flex-col">
          <button onClick={onMoveUp} disabled={isFirst} title="Move up" className="rounded p-0.5 text-muted-foreground hover:bg-secondary disabled:opacity-30 disabled:hover:bg-transparent">
            <ArrowUp className="h-3 w-3" />
          </button>
          <button onClick={onMoveDown} disabled={isLast} title="Move down" className="rounded p-0.5 text-muted-foreground hover:bg-secondary disabled:opacity-30 disabled:hover:bg-transparent">
            <ArrowDown className="h-3 w-3" />
          </button>
        </div>
        <button
          onClick={() => setExpanded((v) => !v)}
          className="flex flex-1 items-center gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-secondary/50"
        >
          <span className="flex-1 truncate text-sm font-medium">{item.name || <span className="text-muted-foreground italic">Untitled</span>}</span>
          <span className="hidden sm:inline text-xs text-muted-foreground truncate max-w-[260px]">{item.description}</span>
          <span className="text-sm font-semibold tabular-nums">${item.price.toFixed(2)}</span>
          {attachedGroupIds.length > 0 && (
            <span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] font-semibold text-foreground">
              {attachedGroupIds.length} option{attachedGroupIds.length === 1 ? "" : "s"}
            </span>
          )}
          {!item.available && (
            <span className="rounded-full border border-border px-2 py-0.5 text-[10px] uppercase tracking-wider text-muted-foreground">Hidden</span>
          )}
          {expanded ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
        </button>
      </div>

      {/* Expanded body */}
      {expanded && (
        <div className="border-t border-border p-4 space-y-5">
          {/* Item details */}
          <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
            <div className="space-y-2">
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Item name</label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onBlur={() => name !== item.name && onUpdate(item, { name: name.trim() })}
                  placeholder="Drink name"
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm font-medium"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Description</label>
                <textarea
                  value={desc}
                  onChange={(e) => setDesc(e.target.value)}
                  onBlur={() => desc !== item.description && onUpdate(item, { description: desc.trim() })}
                  placeholder="Description"
                  rows={2}
                  className="w-full resize-none rounded-lg border border-input bg-background px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="flex flex-col items-end gap-2 sm:min-w-[140px]">
              <div>
                <label className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Price</label>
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
              </div>
              <label className="flex items-center gap-2 text-xs">
                <input type="checkbox" checked={item.available} onChange={(e) => onUpdate(item, { available: e.target.checked })} />
                <span className={item.available ? "text-primary font-medium" : "text-muted-foreground"}>
                  {item.available ? "Visible" : "Hidden"}
                </span>
              </label>
              <button onClick={() => onDelete(item)} className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1 text-xs text-destructive hover:bg-destructive/10">
                <X className="h-3 w-3" /> Delete item
              </button>
            </div>
          </div>

          {/* Customisation section */}
          <div className="space-y-3 border-t border-border pt-4">
            <div className="flex items-center justify-between">
              <div className="inline-flex items-center gap-1.5 text-sm font-semibold">
                <Settings2 className="h-4 w-4 text-primary" /> Customisation
              </div>
              <span className="text-[11px] text-muted-foreground">Edits apply globally to every drink using this group.</span>
            </div>

            {attachedGroups.length === 0 && unattachedGroups.length === 0 ? (
              <p className="text-xs text-muted-foreground italic">No customisation groups yet — add one below.</p>
            ) : null}

            {/* Attached groups — always shown expanded with their choices */}
            {attachedGroups.map((g) => (
              <GroupEditor
                key={g.id}
                group={g}
                onDetach={() => onToggleGroup(g.id, false)}
                reload={reload}
              />
            ))}

            {/* Available (unattached) groups */}
            {unattachedGroups.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Add an existing group</div>
                <div className="grid gap-1.5 sm:grid-cols-2">
                  {unattachedGroups.map((g) => (
                    <button
                      key={g.id}
                      onClick={() => onToggleGroup(g.id, true)}
                      className="flex items-center gap-2 rounded-lg border border-dashed border-border px-2.5 py-1.5 text-xs hover:bg-secondary/50 text-left"
                    >
                      <Plus className="h-3 w-3 text-primary" />
                      <span className="flex-1 truncate font-medium">{g.name}</span>
                      <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
                        {g.selection_type === "single" ? "Pick 1" : "Multi"}
                        {g.required ? " · req" : ""}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <NewGroupInline reload={reload} attachToItemId={item.id} nextSort={(allGroups[allGroups.length - 1]?.sort_order ?? 0) + 10} />
          </div>
        </div>
      )}
    </div>
  );
}

function GroupEditor({ group, expanded, onToggle, attached, onDetach, reload }: {
  group: GroupWithChoices;
  expanded: boolean;
  onToggle: () => void;
  attached: boolean;
  onDetach: () => void;
  reload: () => void;
}) {
  const [name, setName] = useState(group.name);

  const updateGroup = async (patch: Partial<GroupWithChoices>) => {
    const { choices: _c, ...rest } = patch as any;
    const { error } = await supabase.from("option_groups").update(rest).eq("id", group.id);
    if (error) { toast.error(error.message); return; }
    reload();
  };

  const deleteGroup = async () => {
    if (!confirm(`Delete option group "${group.name}" entirely (removes from all drinks)?`)) return;
    const { error } = await supabase.from("option_groups").delete().eq("id", group.id);
    if (error) { toast.error(error.message); return; }
    toast.success("Group deleted");
    reload();
  };

  const addChoice = async () => {
    const { error } = await supabase.from("option_choices").insert({
      group_id: group.id,
      label: "New choice",
      price_delta: 0,
      sort_order: (group.choices[group.choices.length - 1]?.sort_order ?? 0) + 10,
    });
    if (error) { toast.error(error.message); return; }
    reload();
  };

  return (
    <div className="rounded-lg border border-border bg-background">
      <div className="flex items-center gap-2 p-2">
        <button onClick={onToggle} className="text-muted-foreground hover:text-foreground">
          {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
        <div className="flex-1 truncate text-xs font-medium">{group.name}</div>
        <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
          {group.choices.length} {group.choices.length === 1 ? "choice" : "choices"}
        </span>
        <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
          {group.selection_type === "single" ? "Pick 1" : "Multi"}{group.required ? " · req" : ""}
        </span>
        {attached && (
          <button onClick={onDetach} title="Remove from this drink" className="rounded-md p-1 text-muted-foreground hover:bg-secondary hover:text-foreground">
            <X className="h-3 w-3" />
          </button>
        )}
      </div>

      {expanded && (
        <div className="space-y-3 border-t border-border p-3">
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              onBlur={() => name.trim() && name !== group.name && updateGroup({ name: name.trim() })}
              className="flex-1 min-w-[140px] rounded-md border border-input bg-background px-2 py-1.5 text-xs font-medium"
            />
            <select
              value={group.selection_type}
              onChange={(e) => updateGroup({ selection_type: e.target.value as "single" | "multi" })}
              className="rounded-md border border-input bg-background px-2 py-1.5 text-xs"
            >
              <option value="single">Single-select</option>
              <option value="multi">Multi-select</option>
            </select>
            <label className="flex items-center gap-1.5 text-xs">
              <input type="checkbox" checked={group.required} onChange={(e) => updateGroup({ required: e.target.checked })} />
              Required
            </label>
            <button onClick={deleteGroup} className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-1 text-[11px] text-destructive hover:bg-destructive/10">
              <Trash2 className="h-3 w-3" /> Delete group
            </button>
          </div>

          <div className="space-y-1.5">
            {group.choices.length === 0 && (
              <div className="text-xs italic text-muted-foreground">No choices yet.</div>
            )}
            {group.choices.map((c) => (
              <ChoiceRow key={c.id} choice={c} reload={reload} />
            ))}
            <button onClick={addChoice} className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-border px-3 py-1 text-[11px] text-muted-foreground hover:bg-secondary">
              <Plus className="h-3 w-3" /> Add choice
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function ChoiceRow({ choice, reload }: {
  choice: { id: string; label: string; price_delta: number; is_default: boolean };
  reload: () => void;
}) {
  const [label, setLabel] = useState(choice.label);
  const [price, setPrice] = useState(choice.price_delta.toFixed(2));

  const update = async (patch: any) => {
    const { error } = await supabase.from("option_choices").update(patch).eq("id", choice.id);
    if (error) { toast.error(error.message); return; }
    reload();
  };
  const del = async () => {
    if (!confirm("Delete this choice?")) return;
    const { error } = await supabase.from("option_choices").delete().eq("id", choice.id);
    if (error) { toast.error(error.message); return; }
    reload();
  };

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-card p-1.5">
      <input
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        onBlur={() => label.trim() && label !== choice.label && update({ label: label.trim() })}
        placeholder="Label"
        className="flex-1 min-w-[120px] rounded-md border border-input bg-background px-2 py-1 text-xs"
      />
      <div className="flex items-center gap-1">
        <span className="text-[11px] text-muted-foreground">+$</span>
        <input
          type="number"
          step="0.01"
          min="0"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          onBlur={() => {
            const v = Number(price);
            if (!isNaN(v) && v !== choice.price_delta) update({ price_delta: v });
            else setPrice(choice.price_delta.toFixed(2));
          }}
          className="w-16 rounded-md border border-input bg-background px-2 py-1 text-right text-xs tabular-nums"
        />
      </div>
      <label className="flex items-center gap-1 text-[11px]">
        <input type="checkbox" checked={choice.is_default} onChange={(e) => update({ is_default: e.target.checked })} />
        <Check className="h-3 w-3" /> Default
      </label>
      <button onClick={del} className="rounded-md p-1 text-muted-foreground hover:bg-destructive/10 hover:text-destructive" aria-label="Delete choice">
        <X className="h-3 w-3" />
      </button>
    </div>
  );
}

function NewGroupInline({ reload, attachToItemId, nextSort }: {
  reload: () => void;
  attachToItemId: string;
  nextSort: number;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [type, setType] = useState<"single" | "multi">("single");
  const [required, setRequired] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed) { toast.error("Enter a name"); return; }
    setBusy(true);
    const { data, error } = await supabase.from("option_groups").insert({
      name: trimmed,
      selection_type: type,
      required,
      sort_order: nextSort,
    }).select("id").single();
    if (error || !data) { setBusy(false); toast.error(error?.message ?? "Failed"); return; }
    // auto-attach to current item
    await supabase.from("menu_item_option_groups").insert({ menu_item_id: attachToItemId, group_id: data.id, sort_order: 0 });
    setBusy(false);
    setName(""); setRequired(false); setType("single"); setOpen(false);
    toast.success("Group created");
    reload();
  };

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-border px-3 py-1.5 text-[11px] text-muted-foreground hover:bg-secondary"
      >
        <Plus className="h-3 w-3" /> New option group
      </button>
    );
  }

  return (
    <div className="rounded-lg border border-border bg-background p-3 space-y-2">
      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">New option group</div>
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="e.g. Syrups"
        className="w-full rounded-md border border-input bg-background px-2 py-1.5 text-xs"
      />
      <div className="flex flex-wrap items-center gap-2">
        <select value={type} onChange={(e) => setType(e.target.value as any)} className="rounded-md border border-input bg-background px-2 py-1.5 text-xs">
          <option value="single">Single-select</option>
          <option value="multi">Multi-select</option>
        </select>
        <label className="flex items-center gap-1.5 text-xs">
          <input type="checkbox" checked={required} onChange={(e) => setRequired(e.target.checked)} />
          Required
        </label>
      </div>
      <div className="flex gap-2">
        <button onClick={submit} disabled={busy} className="flex-1 rounded-full bg-primary py-1.5 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50">
          {busy ? "…" : "Create & attach"}
        </button>
        <button onClick={() => { setOpen(false); setName(""); }} className="rounded-full border border-border px-3 py-1.5 text-xs hover:bg-secondary">
          Cancel
        </button>
      </div>
    </div>
  );
}

function AddDrawer({ existingIds, nextSort, allGroups, onClose, onAdded }: {
  existingIds: string[];
  nextSort: number;
  allGroups: GroupWithChoices[];
  onClose: () => void;
  onAdded: () => void;
}) {
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [price, setPrice] = useState("5.00");
  const [selectedGroups, setSelectedGroups] = useState<string[]>([]);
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
    if (error) { setBusy(false); toast.error(error.message); return; }
    if (selectedGroups.length > 0) {
      const links = selectedGroups.map((group_id, i) => ({ menu_item_id: id, group_id, sort_order: i * 10 }));
      const { error: linkErr } = await supabase.from("menu_item_option_groups").insert(links);
      if (linkErr) toast.error(`Item created but failed to attach options: ${linkErr.message}`);
    }
    setBusy(false);
    toast.success("Added");
    onAdded();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-t-2xl border border-border bg-background sm:rounded-2xl">
        <div className="sticky top-0 flex items-center justify-between border-b border-border bg-background p-4">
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
          <div>
            <label className="mb-1 block text-xs font-medium uppercase tracking-wider text-muted-foreground">Customisation options</label>
            {allGroups.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No option groups yet. You can create them after adding the item by expanding it on the menu.
              </p>
            ) : (
              <div className="space-y-1.5">
                {allGroups.map((g) => {
                  const checked = selectedGroups.includes(g.id);
                  return (
                    <label key={g.id} className="flex items-center gap-2 rounded-lg border border-border px-2.5 py-1.5 text-xs hover:bg-secondary/50">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setSelectedGroups((prev) =>
                            e.target.checked ? [...prev, g.id] : prev.filter((x) => x !== g.id)
                          )
                        }
                      />
                      <span className="flex-1 truncate font-medium">{g.name}</span>
                      <span className="text-[10px] uppercase tracking-wider text-muted-foreground">
                        {g.selection_type === "single" ? "Pick 1" : "Multi"}
                        {g.required ? " · req" : ""}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
          <button onClick={submit} disabled={busy} className="mt-2 w-full rounded-full bg-primary py-2.5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50">
            {busy ? "…" : "Add item"}
          </button>
        </div>
      </div>
    </div>
  );
}
