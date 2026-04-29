import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export type MenuItem = {
  id: string;
  name: string;
  description: string;
  price: number;
  available: boolean;
  sort_order: number;
};

/**
 * Public hook: returns AVAILABLE menu items only, sorted by sort_order.
 * Hidden items are filtered server-side by RLS for non-admins.
 */
export function useMenuItems() {
  const [items, setItems] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    const load = () => {
      supabase
        .from("menu_items")
        .select("id,name,description,price,available,sort_order")
        .eq("available", true)
        .order("sort_order", { ascending: true })
        .then(({ data }) => {
          if (!mounted) return;
          setItems(((data ?? []) as MenuItem[]).map((d) => ({ ...d, price: Number(d.price) })));
          setLoading(false);
        });
    };
    load();
    // Live-update when admins add, edit, hide, or remove items
    const channel = supabase
      .channel("menu-items-public")
      .on("postgres_changes", { event: "*", schema: "public", table: "menu_items" }, load)
      .subscribe();
    return () => {
      mounted = false;
      supabase.removeChannel(channel);
    };
  }, []);

  return { items, loading };
}
