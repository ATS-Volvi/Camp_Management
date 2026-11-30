import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";

export function useMenuDishes(mealType?: string) {
  return useQuery({
    queryKey: ["menu-dishes", mealType],
    queryFn: async () => {
      let q = supabase.from("menu_dishes").select("*").eq("is_active", true).order("name");
      if (mealType) q = q.eq("meal_type", mealType);
      const { data, error } = await q;
      if (error) throw error;
      return data;
    },
  });
}

export function useUpsertMenuDish() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (dish: any) => {
      if (dish.id) {
        const { id, ...rest } = dish;
        const { data, error } = await supabase.from("menu_dishes").update(rest).eq("id", id).select().single();
        if (error) throw error;
        return data;
      } else {
        const { data, error } = await supabase.from("menu_dishes").insert(dish).select().single();
        if (error) throw error;
        return data;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["menu-dishes"] });
      qc.invalidateQueries({ queryKey: ["all-menu-dish-recipes"] });
      toast({ title: "Dish saved" });
    },
    onError: (e: any) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });
}

export function useDeleteMenuDish() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("menu_dishes").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["menu-dishes"] });
      qc.invalidateQueries({ queryKey: ["all-menu-dish-recipes"] });
      toast({ title: "Dish removed" });
    },
    onError: (e: any) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });
}

export function useDishIngredients(dishId: string | null) {
  return useQuery({
    queryKey: ["dish-ingredients", dishId],
    enabled: !!dishId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("menu_dish_ingredients")
        .select("*, ingredients(name, unit, unit_cost, category)")
        .eq("dish_id", dishId!);
      if (error) throw error;
      return data;
    },
  });
}

export function useUpsertDishIngredient() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (item: any) => {
      if (item.id) {
        const { id, ...rest } = item;
        const { data, error } = await supabase.from("menu_dish_ingredients").update(rest).eq("id", id).select().single();
        if (error) throw error;
        return data;
      } else {
        const { data, error } = await supabase.from("menu_dish_ingredients").insert(item).select().single();
        if (error) throw error;
        return data;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["dish-ingredients"] });
      qc.invalidateQueries({ queryKey: ["all-menu-dish-recipes"] });
      toast({ title: "Ingredient mapping saved" });
    },
    onError: (e: any) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });
}

export function useDeleteDishIngredient() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("menu_dish_ingredients").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["dish-ingredients"] });
      qc.invalidateQueries({ queryKey: ["all-menu-dish-recipes"] });
      toast({ title: "Ingredient removed from dish" });
    },
    onError: (e: any) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });
}

export interface DbDishRecipe {
  id: string;
  key: string;
  name: string;
  meal_type: string;
  ingredients: {
    ingredient_id: string;
    name: string;
    unit: string;
    unit_cost: number;
    category: string;
    qty_per_person: number;
  }[];
}

export function useAllMenuDishRecipes() {
  return useQuery({
    queryKey: ["all-menu-dish-recipes"],
    queryFn: async () => {
      const [{ data: dishes, error: dErr }, { data: dishIngs, error: iErr }] = await Promise.all([
        supabase.from("menu_dishes").select("*").eq("is_active", true).order("name"),
        supabase.from("menu_dish_ingredients").select("*, ingredients(id, name, unit, unit_cost, category)"),
      ]);
      if (dErr) throw dErr;
      if (iErr) throw iErr;

      const byDishId: Record<string, DbDishRecipe["ingredients"]> = {};
      (dishIngs || []).forEach((row: any) => {
        if (!row.dish_id || !row.ingredient_id) return;
        if (!byDishId[row.dish_id]) byDishId[row.dish_id] = [];
        byDishId[row.dish_id].push({
          ingredient_id: row.ingredient_id,
          name: row.ingredients?.name || "Unknown",
          unit: row.ingredients?.unit || "kg",
          unit_cost: Number(row.ingredients?.unit_cost) || 0,
          category: row.ingredients?.category || "Miscellaneous",
          qty_per_person: Number(row.qty_per_person) || 0,
        });
      });

      const list: DbDishRecipe[] = (dishes || []).map((d: any) => ({
        id: d.id,
        key: (d.name || "").toLowerCase().trim(),
        name: d.name || "",
        meal_type: d.meal_type || "Lunch",
        ingredients: byDishId[d.id] || [],
      }));

      const byKey: Record<string, DbDishRecipe> = {};
      list.forEach((d) => {
        if (d.key && (!byKey[d.key] || d.ingredients.length > byKey[d.key].ingredients.length)) {
          byKey[d.key] = d;
        }
      });

      return { list, byKey };
    },
  });
}
