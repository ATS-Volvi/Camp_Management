import { useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import {
  Users, Utensils, ChefHat, AlertTriangle, CheckCircle2,
  Download, Scale, Flame, Plus, X, ChevronDown, ChevronUp,
  Send, Search, RotateCcw
} from "lucide-react";
import { DISH_RECIPES, RecipeIngredient } from "@/data/dishRecipes";
import { matchesDishIngredient } from "@/pages/MessCatering";
import { useIngredients } from "@/hooks/useCatering";
import { useAllMenuDishRecipes } from "@/hooks/useMenuDishes";
import { useCreateCookRequest } from "@/hooks/useCookRequests";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";

interface BatchPrepScalerProps {
  campId?: string;
  stock?: any[];
  onOpenStoreIssue?: (items: { ingredientId: string; name: string; requiredQty: number; unit: string }[]) => void;
}

interface DishBatchEntry {
  id: string;
  dishKey: string;
  mealType: "Breakfast" | "Lunch" | "Dinner";
  pax: number;
  expanded: boolean;
}

const DISH_CATEGORIES = ["All", "Rice & Biryani", "Curries & Mains", "Breakfast", "Breads & Wraps"] as const;

function categorizeDish(dishKey: string): (typeof DISH_CATEGORIES)[number] {
  const k = dishKey.toLowerCase();
  if (
    k.includes("omelette") || k.includes("toast") || k.includes("dosa") ||
    k.includes("idli") || k.includes("pancake") || k.includes("croissant") ||
    k.includes("porridge") || k.includes("shakshuka") || k.includes("ful") ||
    k.includes("bread & cheese") || k.includes("upma") || k.includes("poha")
  ) {
    return "Breakfast";
  }
  if (k.includes("biryani") || k.includes("rice") || k.includes("mandi") || k.includes("kabsa") || k.includes("pulao")) {
    return "Rice & Biryani";
  }
  if (k.includes("parota") || k.includes("chapati") || k.includes("roti") || k.includes("wrap") || k.includes("shawarma")) {
    return "Breads & Wraps";
  }
  return "Curries & Mains";
}

function formatDishTitle(key: string) {
  return key
    .split(" ")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

export default function BatchPrepScaler({ campId, stock = [] }: BatchPrepScalerProps) {
  const { toast } = useToast();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { data: ingredientsMaster = [] } = useIngredients();
  const { data: dbRecipes } = useAllMenuDishRecipes();
  const createCookRequest = useCreateCookRequest();

  const [globalSyncPax, setGlobalSyncPax] = useState<number>(500);
  const [dishSearch, setDishSearch] = useState<string>("");
  const [categoryFilter, setCategoryFilter] = useState<(typeof DISH_CATEGORIES)[number]>("All");
  const [pickerDishKey, setPickerDishKey] = useState<string>("chicken biryani");
  const [dishBatches, setDishBatches] = useState<DishBatchEntry[]>([
    { id: "batch-1", dishKey: "chicken biryani", mealType: "Lunch", pax: 500, expanded: true },
  ]);
  // Per-dish, per-ingredient qty_per_person override: `${batchId}::${ingName}` -> number
  const [perPersonOverrides, setPerPersonOverrides] = useState<Record<string, number>>({});

  // All sorted recipes (live DB dishes + static fallback)
  const allDishes = useMemo(() => {
    const merged: Record<string, { id: string; name: string; category: (typeof DISH_CATEGORIES)[number]; ingredientsCount: number; fromDb: boolean }> = {};
    Object.keys(DISH_RECIPES).forEach((key) => {
      merged[key] = {
        id: key,
        name: formatDishTitle(key),
        category: categorizeDish(key),
        ingredientsCount: DISH_RECIPES[key]?.length || 0,
        fromDb: false,
      };
    });
    (dbRecipes?.list || []).forEach((d) => {
      if (d.ingredients.length > 0) {
        merged[d.key] = {
          id: d.key,
          name: d.name,
          category: d.meal_type === "Breakfast" ? "Breakfast" : categorizeDish(d.key),
          ingredientsCount: d.ingredients.length,
          fromDb: true,
        };
      }
    });
    return Object.values(merged).sort((a, b) => a.name.localeCompare(b.name));
  }, [dbRecipes]);

  const filteredDishes = useMemo(() => {
    return allDishes.filter((d) => {
      const catOk = categoryFilter === "All" || d.category === categoryFilter;
      const searchOk = !dishSearch.trim() || d.name.toLowerCase().includes(dishSearch.toLowerCase());
      return catOk && searchOk;
    });
  }, [allDishes, categoryFilter, dishSearch]);

  // Helper to match a recipe ingredient to camp stock + master ingredient
  const matchIngredientMeta = (ingName: string, defaultUnit: string) => {
    for (const s of stock || []) {
      if (matchesDishIngredient(s.ingredients?.name, ingName)) {
        return {
          balance: Number(s.balance ?? 0),
          unit: s.ingredients?.unit || defaultUnit,
          ingredientId: s.ingredient_id as string,
          unitCost: Number(s.ingredients?.unit_cost || 0),
          masterName: s.ingredients?.name as string,
        };
      }
    }
    const exactMaster = ingredientsMaster.find(
      (m: any) => m.name?.toLowerCase().trim() === ingName.toLowerCase().trim()
    );
    const fuzzyMaster =
      exactMaster || ingredientsMaster.find((m: any) => matchesDishIngredient(m.name, ingName));

    return {
      balance: 0,
      unit: fuzzyMaster?.unit || defaultUnit,
      ingredientId: fuzzyMaster?.id as string | undefined,
      unitCost: Number(fuzzyMaster?.unit_cost || 0),
      masterName: (fuzzyMaster?.name as string) || ingName,
    };
  };

  // Compute per-dish scaled ingredients (preferring live DB menu_dishes + menu_dish_ingredients)
  const scaledBatches = useMemo(() => {
    return dishBatches.map((batch) => {
      const dbMatch = dbRecipes?.byKey[batch.dishKey.toLowerCase()];
      const useDb = dbMatch && dbMatch.ingredients.length > 0;

      const items = useDb
        ? dbMatch.ingredients.map((dbIng) => {
            const overrideKey = `${batch.id}::${dbIng.name}`;
            const qtyPerPerson =
              perPersonOverrides[overrideKey] !== undefined
                ? perPersonOverrides[overrideKey]
                : dbIng.qty_per_person;
            const scaledQty = Math.ceil(qtyPerPerson * batch.pax * 100) / 100;
            const stockRow = (stock || []).find((s: any) => s.ingredient_id === dbIng.ingredient_id);
            const stockAvailable = Number(stockRow?.balance ?? 0);
            const unitCost = dbIng.unit_cost || Number(stockRow?.ingredients?.unit_cost || 0);
            const estCost = scaledQty * unitCost;
            return {
              name: dbIng.name,
              masterName: dbIng.name,
              unit: dbIng.unit,
              defaultQtyPerPerson: dbIng.qty_per_person,
              qtyPerPerson,
              scaledQty,
              stockAvailable,
              ingredientId: dbIng.ingredient_id,
              unitCost,
              estCost,
              isOverridden: perPersonOverrides[overrideKey] !== undefined,
            };
          })
        : (DISH_RECIPES[batch.dishKey.toLowerCase()] || []).map((ri: RecipeIngredient) => {
            const overrideKey = `${batch.id}::${ri.name}`;
            const qtyPerPerson =
              perPersonOverrides[overrideKey] !== undefined
                ? perPersonOverrides[overrideKey]
                : ri.qty_per_person;
            const scaledQty = Math.ceil(qtyPerPerson * batch.pax * 100) / 100;
            const meta = matchIngredientMeta(ri.name, ri.unit);
            const estCost = scaledQty * meta.unitCost;
            return {
              name: ri.name,
              masterName: meta.masterName,
              unit: meta.unit,
              defaultQtyPerPerson: ri.qty_per_person,
              qtyPerPerson,
              scaledQty,
              stockAvailable: meta.balance,
              ingredientId: meta.ingredientId,
              unitCost: meta.unitCost,
              estCost,
              isOverridden: perPersonOverrides[overrideKey] !== undefined,
            };
          });
      const dishTotalCost = items.reduce((sum, i) => sum + i.estCost, 0);
      const costPerPax = batch.pax > 0 ? dishTotalCost / batch.pax : 0;
      const readyCount = items.filter((i) => i.stockAvailable >= i.scaledQty).length;
      return {
        ...batch,
        title: useDb ? dbMatch.name : formatDishTitle(batch.dishKey),
        category: categorizeDish(batch.dishKey),
        items,
        dishTotalCost,
        costPerPax,
        readyCount,
      };
    });
  }, [dishBatches, perPersonOverrides, stock, ingredientsMaster, dbRecipes]);

  // Consolidated store list across all selected dishes
  const aggregatedIngredients = useMemo(() => {
    const agg: Record<
      string,
      {
        name: string;
        unit: string;
        totalRequired: number;
        dishes: { title: string; pax: number; qty: number }[];
        stockAvailable: number;
        ingredientId?: string;
        unitCost: number;
      }
    > = {};

    scaledBatches.forEach((batch) => {
      batch.items.forEach((item) => {
        const key = item.name.toLowerCase().trim();
        if (!agg[key]) {
          agg[key] = {
            name: item.name,
            unit: item.unit,
            totalRequired: item.scaledQty,
            dishes: [{ title: batch.title, pax: batch.pax, qty: item.scaledQty }],
            stockAvailable: item.stockAvailable,
            ingredientId: item.ingredientId,
            unitCost: item.unitCost,
          };
        } else {
          agg[key].totalRequired += item.scaledQty;
          agg[key].dishes.push({ title: batch.title, pax: batch.pax, qty: item.scaledQty });
        }
      });
    });

    return Object.values(agg).sort((a, b) => {
      const aDeficit = a.totalRequired - a.stockAvailable;
      const bDeficit = b.totalRequired - b.stockAvailable;
      return bDeficit - aDeficit;
    });
  }, [scaledBatches]);

  const summary = useMemo(() => {
    const totalItems = aggregatedIngredients.length;
    let readyItems = 0;
    let partialItems = 0;
    let criticalItems = 0;
    let totalBatchCost = 0;
    const totalPortions = scaledBatches.reduce((s, b) => s + b.pax, 0);

    aggregatedIngredients.forEach((item) => {
      totalBatchCost += item.totalRequired * item.unitCost;
      if (item.stockAvailable >= item.totalRequired) readyItems++;
      else if (item.stockAvailable > 0) partialItems++;
      else criticalItems++;
    });

    return {
      totalItems,
      readyItems,
      partialItems,
      criticalItems,
      totalBatchCost,
      totalPortions,
      costPerPortion: totalPortions > 0 ? totalBatchCost / totalPortions : 0,
    };
  }, [aggregatedIngredients, scaledBatches]);

  const addDishBatch = (dishKey: string) => {
    if (!dishKey) return;
    const cat = categorizeDish(dishKey);
    const defaultMeal: DishBatchEntry["mealType"] = cat === "Breakfast" ? "Breakfast" : "Lunch";
    setDishBatches((prev) => [
      ...prev,
      {
        id: `batch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        dishKey,
        mealType: defaultMeal,
        pax: globalSyncPax,
        expanded: true,
      },
    ]);
  };

  const updateBatch = (id: string, patch: Partial<DishBatchEntry>) => {
    setDishBatches((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  };

  const removeBatch = (id: string) => {
    setDishBatches((prev) => prev.filter((b) => b.id !== id));
  };

  const handleSyncAllPax = (pax: number) => {
    const safePax = Math.max(1, pax);
    setGlobalSyncPax(safePax);
    setDishBatches((prev) => prev.map((b) => ({ ...b, pax: safePax })));
  };

  const handleExportPrepSheet = () => {
    const dateStr = new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
    let text = `========================================================\n`;
    text += `       CHEF'S DISH-WISE BATCH PREP & STORE SHEET        \n`;
    text += `========================================================\n`;
    text += `Date: ${dateStr}\n`;
    text += `Total Portions: ${summary.totalPortions} | Estimated Cost: SAR ${summary.totalBatchCost.toFixed(2)}\n\n`;

    scaledBatches.forEach((b, idx) => {
      text += `${idx + 1}. ${b.title.toUpperCase()} (${b.mealType} — ${b.pax} pax)\n`;
      b.items.forEach((i) => {
        text += `   - ${i.name.padEnd(22)}: ${i.scaledQty.toFixed(2)} ${i.unit} (${i.qtyPerPerson}/pax)\n`;
      });
      text += `\n`;
    });

    text += `--------------------------------------------------------\n`;
    text += `CONSOLIDATED STORE REQUISITION:\n`;
    text += `--------------------------------------------------------\n`;
    aggregatedIngredients.forEach((item) => {
      const deficit = item.totalRequired - item.stockAvailable;
      const statusStr = deficit <= 0 ? "[READY]" : `[SHORT: +${deficit.toFixed(1)} ${item.unit}]`;
      text += `- ${item.name.padEnd(24)} : ${item.totalRequired.toFixed(2)} ${item.unit.padEnd(6)} | Stock: ${item.stockAvailable.toFixed(1)} | ${statusStr}\n`;
    });
    text += `========================================================\n`;

    const blob = new Blob([text], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Batch-Prep-${dateStr.replace(/\s+/g, "_")}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    toast({ title: "Kitchen Prep Sheet Downloaded" });
  };

  const handleSendAsCookRequest = () => {
    if (!campId) {
      toast({ title: "Select a camp first to send a Cook Request", variant: "destructive" });
      return;
    }
    const reqItems = aggregatedIngredients
      .filter((i) => i.ingredientId && i.totalRequired > 0)
      .map((i) => {
        const totalPax = i.dishes.reduce((s, d) => s + d.pax, 0);
        return {
          ingredient_id: i.ingredientId!,
          meal_type: scaledBatches[0]?.mealType || "Lunch",
          qty_per_person: totalPax > 0 ? Math.round((i.totalRequired / totalPax) * 10000) / 10000 : 0,
          required_qty: Math.ceil(i.totalRequired * 100) / 100,
          unit_cost: i.unitCost,
        };
      });

    if (reqItems.length === 0) {
      toast({
        title: "No mapped ingredients to send",
        description: "Ensure ingredients exist in the camp's ingredient master.",
        variant: "destructive",
      });
      return;
    }

    const dishSummary = scaledBatches
      .map((b) => `${b.mealType}: ${b.title} (${b.pax} pax)`)
      .join(" | ");
    const maxHead = Math.max(...scaledBatches.map((b) => b.pax), 0);

    createCookRequest.mutate(
      {
        request: {
          camp_id: campId,
          meal_type: scaledBatches[0]?.mealType || "Lunch",
          head_count: maxHead,
          bf_head_count: scaledBatches.filter((b) => b.mealType === "Breakfast").reduce((s, b) => Math.max(s, b.pax), 0),
          lunch_head_count: scaledBatches.filter((b) => b.mealType === "Lunch").reduce((s, b) => Math.max(s, b.pax), 0),
          dinner_head_count: scaledBatches.filter((b) => b.mealType === "Dinner").reduce((s, b) => Math.max(s, b.pax), 0),
          status: "pending",
          requested_by: user?.id,
          notes: dishSummary,
        },
        items: reqItems,
      },
      {
        onSuccess: () => {
          navigate("/cook-requests?tab=kitchen");
        },
      }
    );
  };

  return (
    <div className="space-y-5">
      {/* Top Summary & Add Dish Bar */}
      <Card className="border-amber-500/30 bg-gradient-to-r from-amber-500/10 via-orange-500/5 to-transparent">
        <CardContent className="p-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="p-2.5 rounded-xl bg-gradient-to-br from-[#fe932c] to-amber-600 text-white shadow-xs">
                <ChefHat className="h-5 w-5" />
              </span>
              <div>
                <h2 className="text-lg font-bold text-foreground flex items-center gap-2">
                  Dish-Wise Ingredient Scaler
                  <Badge variant="outline" className="border-amber-500/40 text-amber-600 dark:text-amber-400 font-mono text-[10px]">
                    {scaledBatches.length} {scaledBatches.length === 1 ? "Dish" : "Dishes"}
                  </Badge>
                </h2>
                <p className="text-xs text-muted-foreground">
                  Set headcount and fine-tune per-person grams/units independently for each dish, then review total pantry stock.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <div className="px-3 py-1.5 rounded-xl bg-card border border-border/80 text-center">
                <span className="text-[10px] text-muted-foreground uppercase font-bold block">Total Portions</span>
                <span className="text-base font-mono font-bold text-foreground">{summary.totalPortions.toLocaleString()}</span>
              </div>
              <div className="px-3 py-1.5 rounded-xl bg-card border border-border/80 text-center">
                <span className="text-[10px] text-muted-foreground uppercase font-bold block">Est. Batch Cost</span>
                <span className="text-base font-mono font-bold text-foreground">
                  {summary.totalBatchCost.toFixed(0)} <span className="text-[10px] font-normal text-muted-foreground">SAR</span>
                </span>
              </div>
              <div className="px-3 py-1.5 rounded-xl bg-card border border-border/80 text-center">
                <span className="text-[10px] text-muted-foreground uppercase font-bold block">Avg / Portion</span>
                <span className="text-base font-mono font-bold text-emerald-600 dark:text-emerald-400">
                  {summary.costPerPortion.toFixed(2)} <span className="text-[10px] font-normal text-muted-foreground">SAR</span>
                </span>
              </div>
            </div>
          </div>

          {/* Clean Dish Adder + Category Filter + Sync All */}
          <div className="pt-3 border-t border-border/60 grid grid-cols-1 lg:grid-cols-12 gap-3 items-end">
            <div className="lg:col-span-3">
              <label className="text-[11px] font-semibold text-muted-foreground block mb-1">Category Filter</label>
              <select
                value={categoryFilter}
                onChange={(e) => {
                  const nextCat = e.target.value as any;
                  setCategoryFilter(nextCat);
                  const firstMatch = allDishes.find((d) => nextCat === "All" || d.category === nextCat);
                  if (firstMatch) setPickerDishKey(firstMatch.id);
                }}
                className="w-full h-9 rounded-lg border bg-background px-2.5 text-xs font-medium"
              >
                {DISH_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-3">
              <label className="text-[11px] font-semibold text-muted-foreground block mb-1">Search Recipe</label>
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-2.5" />
                <Input
                  value={dishSearch}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDishSearch(val);
                    const first = allDishes.find(
                      (d) =>
                        (categoryFilter === "All" || d.category === categoryFilter) &&
                        d.name.toLowerCase().includes(val.toLowerCase())
                    );
                    if (first) setPickerDishKey(first.id);
                  }}
                  placeholder="Type dish name..."
                  className="h-9 pl-8 text-xs bg-background"
                />
              </div>
            </div>

            <div className="lg:col-span-4">
              <label className="text-[11px] font-semibold text-muted-foreground block mb-1">
                Select Dish ({filteredDishes.length} matching)
              </label>
              <div className="flex gap-2">
                <select
                  value={pickerDishKey}
                  onChange={(e) => setPickerDishKey(e.target.value)}
                  className="flex-1 h-9 rounded-lg border bg-background px-2.5 text-xs font-semibold"
                >
                  {filteredDishes.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.ingredientsCount} items)
                    </option>
                  ))}
                </select>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => addDishBatch(pickerDishKey)}
                  className="h-9 bg-[#fe932c] hover:bg-amber-600 text-white font-semibold shrink-0"
                >
                  <Plus className="h-4 w-4 mr-1" /> Add Dish
                </Button>
              </div>
            </div>

            <div className="lg:col-span-2">
              <label className="text-[11px] font-semibold text-muted-foreground block mb-1">Sync All Pax</label>
              <div className="flex items-center gap-1">
                <Input
                  type="number"
                  min={1}
                  value={globalSyncPax}
                  onChange={(e) => setGlobalSyncPax(Number(e.target.value) || 1)}
                  className="h-9 text-xs font-mono"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-9 text-xs px-2.5"
                  onClick={() => handleSyncAllPax(globalSyncPax)}
                  title="Apply this headcount to all dishes"
                >
                  Apply
                </Button>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Per-Dish Scaling Cards */}
      {scaledBatches.length === 0 ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            No dishes added yet. Pick a dish above and click <strong>Add Dish</strong> to scale its ingredients.
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {scaledBatches.map((batch) => (
            <Card key={batch.id} className="overflow-hidden border-border/80">
              <CardHeader className="py-3 px-4 bg-muted/30 border-b border-border/60">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <Utensils className="h-4 w-4 text-[#fe932c]" />
                    <CardTitle className="text-base font-bold">{batch.title}</CardTitle>
                    <select
                      value={batch.mealType}
                      onChange={(e) => updateBatch(batch.id, { mealType: e.target.value as any })}
                      className="h-7 rounded-md border bg-background px-2 text-xs font-medium"
                    >
                      <option value="Breakfast">Breakfast</option>
                      <option value="Lunch">Lunch</option>
                      <option value="Dinner">Dinner</option>
                    </select>
                    <Badge variant="outline" className="text-[11px] font-mono">
                      {batch.readyCount}/{batch.items.length} in stock
                    </Badge>
                    <span className="text-xs font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                      SAR {batch.dishTotalCost.toFixed(0)} ({batch.costPerPax.toFixed(2)}/pax)
                    </span>
                  </div>

                  {/* Per-Dish Headcount Controls */}
                  <div className="flex items-center gap-2 flex-wrap">
                    <div className="flex items-center gap-1 bg-background border rounded-lg p-1">
                      <button
                        type="button"
                        onClick={() => updateBatch(batch.id, { pax: Math.max(10, batch.pax - 25) })}
                        className="h-6 w-6 rounded hover:bg-muted font-bold text-xs"
                      >
                        -
                      </button>
                      <Input
                        type="number"
                        min={1}
                        value={batch.pax}
                        onChange={(e) => updateBatch(batch.id, { pax: Math.max(1, Number(e.target.value) || 1) })}
                        className="h-6 w-20 border-0 text-center font-mono font-bold text-xs p-0 focus-visible:ring-0"
                      />
                      <span className="text-[11px] text-muted-foreground pr-1">pax</span>
                      <button
                        type="button"
                        onClick={() => updateBatch(batch.id, { pax: batch.pax + 25 })}
                        className="h-6 w-6 rounded hover:bg-muted font-bold text-xs"
                      >
                        +
                      </button>
                    </div>

                    {[100, 250, 500, 1000].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => updateBatch(batch.id, { pax: preset })}
                        className={`text-[10px] font-mono px-2 py-1 rounded border transition-colors ${
                          batch.pax === preset
                            ? "bg-[#fe932c] text-white border-[#fe932c] font-bold"
                            : "bg-background text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {preset >= 1000 ? "1k" : preset}
                      </button>
                    ))}

                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7"
                      onClick={() => updateBatch(batch.id, { expanded: !batch.expanded })}
                      title={batch.expanded ? "Collapse recipe" : "Expand recipe"}
                    >
                      {batch.expanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7 text-destructive"
                      onClick={() => removeBatch(batch.id)}
                      title="Remove dish"
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </CardHeader>

              {batch.expanded && (
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b bg-muted/20 text-muted-foreground text-left text-[11px] uppercase">
                          <th className="py-2 px-4 font-semibold">Ingredient</th>
                          <th className="py-2 px-3 font-semibold text-right">Qty / Person</th>
                          <th className="py-2 px-3 font-semibold text-right">Scaled for {batch.pax} pax</th>
                          <th className="py-2 px-3 font-semibold text-right">Camp Stock</th>
                          <th className="py-2 px-4 font-semibold text-right">Est. Cost</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y">
                        {batch.items.map((item) => {
                          const isShort = item.stockAvailable < item.scaledQty;
                          const overrideKey = `${batch.id}::${item.name}`;
                          return (
                            <tr key={item.name} className={isShort ? "bg-rose-500/5" : "hover:bg-muted/30"}>
                              <td className="py-2 px-4 font-medium text-foreground">
                                {item.name}
                                {item.isOverridden && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPerPersonOverrides((prev) => {
                                        const next = { ...prev };
                                        delete next[overrideKey];
                                        return next;
                                      });
                                    }}
                                    className="ml-2 text-[10px] text-amber-600 hover:underline inline-flex items-center gap-0.5"
                                    title="Reset to default recipe qty"
                                  >
                                    <RotateCcw className="h-2.5 w-2.5" /> reset
                                  </button>
                                )}
                              </td>
                              <td className="py-2 px-3 text-right">
                                <div className="inline-flex items-center gap-1 justify-end">
                                  <Input
                                    type="number"
                                    step="0.001"
                                    min={0}
                                    value={item.qtyPerPerson}
                                    onChange={(e) =>
                                      setPerPersonOverrides((prev) => ({
                                        ...prev,
                                        [overrideKey]: Number(e.target.value) || 0,
                                      }))
                                    }
                                    className="h-7 w-20 text-right font-mono text-xs"
                                  />
                                  <span className="text-muted-foreground w-10 text-left">{item.unit}</span>
                                </div>
                              </td>
                              <td className="py-2 px-3 text-right font-mono font-bold text-sm text-foreground">
                                {item.scaledQty.toFixed(2)} <span className="text-[10px] font-normal text-muted-foreground">{item.unit}</span>
                              </td>
                              <td className={`py-2 px-3 text-right font-mono font-semibold ${isShort ? "text-rose-600 dark:text-rose-400" : "text-emerald-600 dark:text-emerald-400"}`}>
                                {item.stockAvailable.toFixed(1)} {item.unit}
                              </td>
                              <td className="py-2 px-4 text-right font-mono text-muted-foreground">
                                {item.estCost > 0 ? `${item.estCost.toFixed(2)} SAR` : "—"}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              )}
            </Card>
          ))}
        </div>
      )}

      {/* Consolidated Store Readiness & Send Order Bar */}
      {aggregatedIngredients.length > 0 && (
        <Card>
          <CardHeader className="pb-3 border-b border-border/50">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <CardTitle className="text-sm font-bold flex items-center gap-2">
                  <Scale className="h-4 w-4 text-primary" />
                  Consolidated Store List &amp; Pantry Readiness ({aggregatedIngredients.length} unique ingredients)
                </CardTitle>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Combined raw ingredients across all {scaledBatches.length} dish(es) compared against live camp warehouse stock.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 flex items-center gap-1">
                  <CheckCircle2 size={12} /> {summary.readyItems} Ready
                </span>
                {summary.partialItems > 0 && (
                  <span className="text-[11px] font-semibold px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 flex items-center gap-1">
                    <AlertTriangle size={12} /> {summary.partialItems} Partial
                  </span>
                )}
                {summary.criticalItems > 0 && (
                  <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-300 flex items-center gap-1">
                    <Flame size={12} /> {summary.criticalItems} Deficit
                  </span>
                )}
              </div>
            </div>
          </CardHeader>

          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b bg-muted/30 text-left text-muted-foreground uppercase tracking-wider text-[11px]">
                    <th className="py-2.5 px-4 font-semibold">Ingredient</th>
                    <th className="py-2.5 px-3 font-semibold">Dish Breakdown</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Total Required</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Pantry Stock</th>
                    <th className="py-2.5 px-3 font-semibold text-center w-36">Coverage</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Status</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Est. Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {aggregatedIngredients.map((item) => {
                    const coveragePct = item.totalRequired > 0
                      ? Math.min(100, (item.stockAvailable / item.totalRequired) * 100)
                      : 100;
                    const deficit = Math.max(0, item.totalRequired - item.stockAvailable);
                    const isReady = item.stockAvailable >= item.totalRequired;
                    const isCritical = item.stockAvailable <= 0;
                    const estimatedCost = item.totalRequired * item.unitCost;

                    return (
                      <tr key={item.name} className={`hover:bg-muted/40 transition-colors ${!isReady ? "bg-rose-500/5" : ""}`}>
                        <td className="py-2.5 px-4 font-bold text-foreground">{item.name}</td>
                        <td className="py-2.5 px-3 text-muted-foreground">
                          <div className="flex flex-wrap gap-1">
                            {item.dishes.map((d, i) => (
                              <span key={i} className="px-1.5 py-0.5 rounded bg-muted text-[10px]">
                                {d.title}: {d.qty.toFixed(1)} {item.unit}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-foreground text-sm">
                          {item.totalRequired.toFixed(2)} <span className="text-[10px] font-normal text-muted-foreground">{item.unit}</span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-muted-foreground">
                          {item.stockAvailable.toFixed(1)} {item.unit}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <div className="w-full bg-muted rounded-full h-2 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${
                                isReady ? "bg-emerald-500" : isCritical ? "bg-rose-500" : "bg-amber-500"
                              }`}
                              style={{ width: `${coveragePct}%` }}
                            />
                          </div>
                          <span className="text-[10px] font-mono text-muted-foreground mt-0.5 block">
                            {coveragePct.toFixed(0)}%
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          {isReady ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                              <CheckCircle2 size={12} /> Ready
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600 dark:text-rose-400">
                              <AlertTriangle size={12} /> Short {deficit.toFixed(1)} {item.unit}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono font-semibold text-foreground">
                          {estimatedCost > 0 ? `${estimatedCost.toFixed(2)} SAR` : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="p-4 border-t border-border/60 bg-muted/20 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-muted-foreground">
                Total: <strong>{aggregatedIngredients.length} ingredients</strong> across <strong>{scaledBatches.length} dish(es)</strong>.
              </span>
              <div className="flex items-center gap-2 flex-wrap">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleExportPrepSheet}
                  className="text-xs h-9 gap-1.5"
                >
                  <Download size={14} /> Download Prep Sheet
                </Button>
                <Button
                  size="sm"
                  onClick={handleSendAsCookRequest}
                  disabled={createCookRequest.isPending}
                  className="text-xs h-9 gap-1.5 bg-amber-600 hover:bg-amber-700 text-white font-semibold"
                >
                  <Send size={14} />
                  {createCookRequest.isPending ? "Sending..." : "Send as Cook Request to Inventory"}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
