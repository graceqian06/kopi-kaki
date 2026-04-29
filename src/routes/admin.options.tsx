import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Plus, X, Trash2, Check } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllOptions, type GroupWithChoices } from "@/lib/options";
import { useMenuItems } from "@/lib/menu";

export const Route = createFileRoute("/admin/options")({
  component: OptionsAdminPage,
});

function OptionsAdminPage() {
  const [groups, setGroups] = useState<GroupWithChoices[]>([]);
  const [loading, setLoading] = useState(true);
  const menuResult = useMenuItems();
  const drinks = menuResult?.items ?? [];
  const [links, setLinks] = useState<Record<string, Set<string>>>({}); // groupId -> set of menuItemIds
  const [adding, setAdding] = useState(false);

  const load = async () => {
    setLoading(true);
    const [{ groups }, { data: linkRows }] = await Promise.all([
      fetchAllOptions(),
      supabase.from("menu_item_option_groups").select("group_id, menu_item_id"),
    ]);
    setGroups(groups);
    const map: Record<string, Set<string>> = {};
    ((linkRows ?? []) as any[]).forEach((r) => {
      (map[r.group_id] ||= new Set()).add(r.menu_item_id);
    });
    setLinks(map);
    setLoading(false);
  };
  useEffect(() => {
    load();
    const channel = supabase
      .channel("admin-options")
      .on("postgres_changes", { event: "*", schema: "public", table: "option_groups" }, () => load())
      .on("postgres_changes", { event: "*", schema: "public", table: "option_choices" }, () => load())
      .on("postgres_changes", { event: "*", schema: "public", table: "menu_item_option_groups" }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, []);

  const updateGroup = async (id: string, patch: Partial<GroupWithChoices>) => {
    const { choices: _c, ...rest } = patch as any;
    const { error } = await supabase.from("option_groups").update(rest).eq("id", id);
    if (error) { toast.error(error.message); return; }
    load();
  };

  const removeGroup = async (g: GroupWithChoices) => {
    if (!confirm(`Delete option group "${g.name}" and all its choices?`)) return;
    const { error } = await supabase.from("option_groups").delete().eq("id", g.id);
    if (error) { toast.error(error.message); return; }
    toast.success("Deleted");
    load();
  };

  const addChoice = async (groupId: string) => {
    const { error } = await supabase.from("option_choices").insert({
      group_id: groupId,
      label: "New choice",
      price_delta: 0,
      sort_order: 100,
    });
    if (error) { toast.error(error.message); return; }
    load();
  };

  const updateChoice = async (id: string, patch: any) => {
    const { error } = await supabase.from("option_choices").update(patch).eq("id", id);
    if (error) { toast.error(error.message); return; }
    load();
  };

  const removeChoice = async (id: string) => {
    if (!confirm("Delete this choice?")) return;
    const { error } = await supabase.from("option_choices").delete().eq("id", id);
    if (error) { toast.error(error.message); return; }
    load();
  };

  const toggleLink = async (groupId: string, menuItemId: string, enabled: boolean) => {
    if (enabled) {
      const { error } = await supabase
        .from("menu_item_option_groups")
        .insert({ menu_item_id: menuItemId, group_id: groupId, sort_order: 0 });
      if (error) { toast.error(error.message); return; }
    } else {
      const { error } = await supabase
        .from("menu_item_option_groups")
        .delete()
        .eq("group_id", groupId)
        .eq("menu_item_id", menuItemId);
      if (error) { toast.error(error.message); return; }
    }
    load();
  };

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold">Options</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Create customization groups (Milk, Shots, Syrups…) and choose which drinks they apply to.
          </p>
        </div>
        <button
          onClick={() => setAdding(true)}
          className="inline-flex items-center gap-1.5 rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
        >
          <Plus className="h-4 w-4" /> Add group
        </button>
      </div>

      {loading ? (
        <div className="mt-6 h-40 animate-pulse rounded-2xl bg-muted" />
      ) : groups.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-border bg-card/50 p-10 text-center text-sm text-muted-foreground">
          No option groups yet. Click "Add group" to create one.
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          {groups.map((g) => (
            <GroupCard
              key={g.id}
              group={g}
              drinks={drinks}
              linkedDrinks={links[g.id] ?? new Set()}
              onUpdateGroup={(patch) => updateGroup(g.id, patch)}
              onDeleteGroup={() => removeGroup(g)}
              onAddChoice={() => addChoice(g.id)}
              onUpdateChoice={updateChoice}
              onDeleteChoice={removeChoice}
              onToggleLink={(menuItemId, enabled) => toggleLink(g.id, menuItemId, enabled)}
            />
          ))}
        </div>
      )}

      {adding && (
        <AddGroupDrawer
          onClose={() => setAdding(false)}
          onAdded={() => { setAdding(false); load(); }}
          nextSort={(groups[groups.length - 1]?.sort_order ?? 0) + 10}
        />
      )}
    </main>
  );
}

function GroupCard({
  group, drinks, linkedDrinks, onUpdateGroup, onDeleteGroup,
  onAddChoice, onUpdateChoice, onDeleteChoice, onToggleLink,
}: {
  group: GroupWithChoices;
  drinks: { id: string; name: string }[];
  linkedDrinks: Set<string>;
  onUpdateGroup: (patch: Partial<GroupWithChoices>) => void;
  onDeleteGroup: () => void;
  onAddChoice: () => void;
  onUpdateChoice: (id: string, patch: any) => void;
  onDeleteChoice: (id: string) => void;
  onToggleLink: (menuItemId: string, enabled: boolean) => void;
}) {
  const [name, setName] = useState(group.name);
  const [showLinks, setShowLinks] = useState(false);

  return (
    <div className="rounded-2xl border border-border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-3">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => name.trim() && name !== group.name && onUpdateGroup({ name: name.trim() })}
          className="flex-1 min-w-[160px] rounded-lg border border-input bg-background px-3 py-2 text-sm font-medium"
        />
        <select
          value={group.selection_type}
          onChange={(e) => onUpdateGroup({ selection_type: e.target.value as "single" | "multi" })}
          className="rounded-lg border border-input bg-background px-3 py-2 text-sm"
        >
          <option value="single">Single-select</option>
          <option value="multi">Multi-select</option>
        </select>
        <label className="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={group.required}
            onChange={(e) => onUpdateGroup({ required: e.target.checked })}
          />
          Required
        </label>
        <button
          onClick={onDeleteGroup}
          className="inline-flex items-center gap-1 rounded-full border border-border px-3 py-1.5 text-xs text-destructive hover:bg-destructive/10"
        >
          <Trash2 className="h-3 w-3" /> Delete
        </button>
      </div>

      <div className="mt-4 space-y-2">
        <div className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Choices</div>
        {group.choices.length === 0 && (
          <div className="text-sm italic text-muted-foreground">No choices yet.</div>
        )}
        {group.choices.map((c) => (
          <ChoiceRow key={c.id} choice={c} onUpdate={onUpdateChoice} onDelete={onDeleteChoice} />
        ))}
        <button
          onClick={onAddChoice}
          className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-border px-3 py-1.5 text-xs text-muted-foreground hover:bg-secondary"
        >
          <Plus className="h-3 w-3" /> Add choice
        </button>
      </div>

      <div className="mt-4 border-t border-border pt-3">
        <button
          onClick={() => setShowLinks((v) => !v)}
          className="text-xs font-medium text-primary hover:underline"
        >
          Applies to {linkedDrinks.size} drink{linkedDrinks.size === 1 ? "" : "s"} {showLinks ? "▴" : "▾"}
        </button>
        {showLinks && (
          <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
            {drinks.map((d) => {
              const enabled = linkedDrinks.has(d.id);
              return (
                <label key={d.id} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-sm transition-colors ${enabled ? "border-primary bg-primary/5" : "border-border hover:bg-secondary"}`}>
                  <input
                    type="checkbox"
                    checked={enabled}
                    onChange={(e) => onToggleLink(d.id, e.target.checked)}
                  />
                  <span>{d.name}</span>
                </label>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function ChoiceRow({ choice, onUpdate, onDelete }: {
  choice: { id: string; label: string; price_delta: number; is_default: boolean };
  onUpdate: (id: string, patch: any) => void;
  onDelete: (id: string) => void;
}) {
  const [label, setLabel] = useState(choice.label);
  const [price, setPrice] = useState(choice.price_delta.toFixed(2));

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-background p-2">
      <input
        value={label}
        onChange={(e) => setLabel(e.target.value)}
        onBlur={() => label.trim() && label !== choice.label && onUpdate(choice.id, { label: label.trim() })}
        placeholder="Label"
        className="flex-1 min-w-[140px] rounded-md border border-input bg-background px-2 py-1.5 text-sm"
      />
      <div className="flex items-center gap-1">
        <span className="text-xs text-muted-foreground">+$</span>
        <input
          type="number"
          step="0.01"
          min="0"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          onBlur={() => {
            const v = Number(price);
            if (!isNaN(v) && v !== choice.price_delta) onUpdate(choice.id, { price_delta: v });
            else setPrice(choice.price_delta.toFixed(2));
          }}
          className="w-20 rounded-md border border-input bg-background px-2 py-1.5 text-right text-sm tabular-nums"
        />
      </div>
      <label className="flex items-center gap-1 text-xs">
        <input
          type="checkbox"
          checked={choice.is_default}
          onChange={(e) => onUpdate(choice.id, { is_default: e.target.checked })}
        />
        <Check className="h-3 w-3" /> Default
      </label>
      <button
        onClick={() => onDelete(choice.id)}
        className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
        aria-label="Delete choice"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

function AddGroupDrawer({ onClose, onAdded, nextSort }: {
  onClose: () => void;
  onAdded: () => void;
  nextSort: number;
}) {
  const [name, setName] = useState("");
  const [type, setType] = useState<"single" | "multi">("single");
  const [required, setRequired] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed) { toast.error("Enter a name"); return; }
    setBusy(true);
    const { error } = await supabase.from("option_groups").insert({
      name: trimmed,
      selection_type: type,
      required,
      sort_order: nextSort,
    });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success("Group added");
    onAdded();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md rounded-t-2xl border border-border bg-background sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-border p-4">
          <div className="font-semibold">Add option group</div>
          <button onClick={onClose} className="rounded-full p-1.5 hover:bg-secondary"><X className="h-4 w-4" /></button>
        </div>
        <div className="space-y-3 p-4">
          <div>
            <label className="mb-1 block text-xs font-medium uppercase tracking-wider text-muted-foreground">Name</label>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Syrups" className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium uppercase tracking-wider text-muted-foreground">Selection type</label>
            <select value={type} onChange={(e) => setType(e.target.value as any)} className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm">
              <option value="single">Single-select (radio)</option>
              <option value="multi">Multi-select (checkboxes)</option>
            </select>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={required} onChange={(e) => setRequired(e.target.checked)} />
            Required (customer must pick at least one)
          </label>
          <button onClick={submit} disabled={busy} className="mt-2 w-full rounded-full bg-primary py-2.5 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50">
            {busy ? "…" : "Create group"}
          </button>
        </div>
      </div>
    </div>
  );
}
