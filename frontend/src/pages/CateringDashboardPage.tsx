import React, { useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import {
  LayoutDashboard,
  DollarSign,
  Users,
  AlertTriangle,
  Package,
  ChefHat,
  Clock,
  Download,
  ArrowUpRight,
  ArrowDownRight,
  RefreshCw,
  Utensils,
  CheckCircle2,
  ShieldAlert,
  PieChart as PieIcon,
  BarChart3,
  Scale,
  Sparkles,
  Truck,
  ClipboardList,
  Building2,
  X,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  ResponsiveContainer,
  ComposedChart,
  BarChart,
  PieChart,
  Pie,
  Cell,
  Area,
  Bar,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
  ReferenceLine,
} from "recharts";
import {
  useCateringStock,
  useCateringCostSummary,
  useCampOccupancy,
  useFoodWastage,
} from "@/hooks/useCatering";
import { useCookRequests, usePurchaseOrders } from "@/hooks/useCookRequests";
import { useCamps } from "@/hooks/useInventory";
import CateringNavHeader from "@/components/catering/CateringNavHeader";
import { format, subDays, isAfter, parseISO } from "date-fns";

const CATEGORY_COLORS: Record<string, string> = {
  "Meat & Poultry": "#f97316",
  "Spices & Seasonings": "#8b5cf6",
  "Spices": "#a855f7",
  "Dairy": "#3b82f6",
  "Dairy & Eggs": "#3b82f6",
  "Beverages": "#06b6d4",
  "Oils & Fats": "#eab308",
  "Vegetables": "#10b981",
  "Rice & Grains": "#f59e0b",
  "Pulses & Legumes": "#14b8a6",
  "Grains & Cereals": "#d97706",
  "Bakery": "#ec4899",
  "Bakery & Bread": "#ec4899",
  "Miscellaneous": "#64748b",
};

const PALETTE = [
  "#f97316",
  "#8b5cf6",
  "#3b82f6",
  "#06b6d4",
  "#eab308",
  "#10b981",
  "#f59e0b",
  "#14b8a6",
  "#ec4899",
  "#64748b",
];

function formatDateSafe(val: any, fmt: string = "MMM d"): string {
  if (!val) return "—";
  try {
    const d = typeof val === "string" ? parseISO(val) : new Date(val);
    if (isNaN(d.getTime())) return String(val).slice(0, 10);
    return format(d, fmt);
  } catch {
    return String(val).slice(0, 10);
  }
}

export default function CateringDashboardPage() {
  const navigate = useNavigate();

  // Global Filters
  const [selectedCampId, setSelectedCampId] = useState<string>("all");
  const [timeHorizon, setTimeHorizon] = useState<"all" | "7d" | "14d" | "30d">("all");

  // Interactive Chart Mode Toggles
  const [spendTrendMode, setSpendTrendMode] = useState<"all" | "spend" | "costPax" | "cumulative">("all");
  const [mealVolumeMode, setMealVolumeMode] = useState<"stacked" | "grouped" | "percent">("stacked");
  const [opsChartMode, setOpsChartMode] = useState<"byCamp" | "cookPipeline" | "waste">("byCamp");
  const [velocityMode, setVelocityMode] = useState<"inOut" | "balance" | "netDelta">("inOut");
  const [selectedDonutCategory, setSelectedDonutCategory] = useState<string | null>(null);

  // Live Queries
  const { data: camps = [] } = useCamps();
  const campFilterParam = selectedCampId === "all" ? undefined : selectedCampId;

  const { data: stock = [], refetch: refetchStock, isLoading: loadingStock } = useCateringStock(campFilterParam);
  const { data: issues = [], refetch: refetchIssues, isLoading: loadingIssues } = useCateringCostSummary(campFilterParam);
  const { data: cookRequests = [], refetch: refetchCookRequests } = useCookRequests(campFilterParam);
  const { data: purchaseOrders = [], refetch: refetchPOs } = usePurchaseOrders(campFilterParam);
  const { data: occupancy = 0 } = useCampOccupancy(campFilterParam || null);
  const { data: wastage = [], refetch: refetchWastage } = useFoodWastage(campFilterParam);

  const handleRefreshAll = () => {
    refetchStock();
    refetchIssues();
    refetchCookRequests();
    refetchPOs();
    refetchWastage();
  };

  // Anchor relative windows to latest issue date in DB
  const latestRecordedDate = useMemo(() => {
    if (!issues || issues.length === 0) return new Date();
    let maxT = 0;
    issues.forEach((i: any) => {
      if (i.issue_date) {
        const t = new Date(i.issue_date).getTime();
        if (!isNaN(t) && t > maxT) maxT = t;
      }
    });
    return maxT > 0 ? new Date(maxT) : new Date();
  }, [issues]);

  const daysCount = timeHorizon === "7d" ? 7 : timeHorizon === "14d" ? 14 : timeHorizon === "30d" ? 30 : 0;

  const filteredIssues = useMemo(() => {
    if (!issues || issues.length === 0) return [];
    if (timeHorizon === "all") return issues;
    const cutoff = subDays(latestRecordedDate, daysCount);
    return issues.filter((i: any) => {
      if (!i.issue_date) return false;
      const d = parseISO(i.issue_date);
      return !isNaN(d.getTime()) && isAfter(d, cutoff);
    });
  }, [issues, timeHorizon, latestRecordedDate, daysCount]);

  const filteredWastage = useMemo(() => {
    if (!wastage || wastage.length === 0) return [];
    if (timeHorizon === "all") return wastage;
    const cutoff = subDays(latestRecordedDate, daysCount);
    return wastage.filter((w: any) => {
      if (!w.wastage_date) return false;
      const d = parseISO(w.wastage_date);
      return !isNaN(d.getTime()) && isAfter(d, cutoff);
    });
  }, [wastage, timeHorizon, latestRecordedDate, daysCount]);

  // ==========================================
  // 100% REAL KPI CALCULATIONS (ZERO MOCKS)
  // ==========================================
  const totalFoodCost = useMemo(() => {
    return filteredIssues.reduce((sum: number, i: any) => sum + (Number(i.total_cost) || 0), 0);
  }, [filteredIssues]);

  const distinctDaysInPeriod = useMemo(() => {
    const dates = new Set(filteredIssues.map((i: any) => String(i.issue_date || "").slice(0, 10)).filter(Boolean));
    return dates.size > 0 ? dates.size : 1;
  }, [filteredIssues]);

  const dailyAvgCost = useMemo(() => {
    return filteredIssues.length > 0 ? totalFoodCost / distinctDaysInPeriod : 0;
  }, [filteredIssues.length, totalFoodCost, distinctDaysInPeriod]);

  const activeDiners = Number(occupancy) || 0;

  const costPerPersonPerDay = useMemo(() => {
    if (activeDiners <= 0 || dailyAvgCost <= 0) return 0;
    return Number((dailyAvgCost / activeDiners).toFixed(2));
  }, [dailyAvgCost, activeDiners]);

  const TARGET_DAILY_COST_PER_PAX = 15.0;
  const costVariance = costPerPersonPerDay - TARGET_DAILY_COST_PER_PAX;
  const isUnderBudget = costPerPersonPerDay <= TARGET_DAILY_COST_PER_PAX;

  const totalStockValue = useMemo(() => {
    return (stock || []).reduce((acc: number, s: any) => {
      const bal = Number(s.balance) || 0;
      const cost = Number(s.ingredients?.unit_cost) || 0;
      return acc + (bal > 0 ? bal * cost : 0);
    }, 0);
  }, [stock]);

  const totalStockUnits = useMemo(() => {
    return (stock || []).reduce((acc: number, s: any) => acc + Math.max(0, Number(s.balance) || 0), 0);
  }, [stock]);

  const lowStockItems = useMemo(() => {
    return (stock || []).filter((s: any) => {
      const bal = Number(s.balance) || 0;
      const min = Number(s.min_level ?? s.ingredients?.reorder_level ?? 5);
      return bal <= min;
    });
  }, [stock]);

  const cookOrderStats = useMemo(() => {
    let pending = 0;
    let sent = 0;
    let received = 0;
    let missing = 0;
    (cookRequests || []).forEach((r: any) => {
      if (r.status === "pending" || r.status === "approved") pending++;
      else if (r.status === "completed" || r.status === "partially_issued") sent++;
      else if (r.status === "received") received++;
      else if (r.status === "items_missing") missing++;
    });
    return { total: (cookRequests || []).length, pending, sent, received, missing };
  }, [cookRequests]);

  const openPOStats = useMemo(() => {
    const open = (purchaseOrders || []).filter((po: any) => po.status !== "received" && po.status !== "cancelled");
    const totalAmount = open.reduce((s: number, po: any) => s + (Number(po.total_amount) || 0), 0);
    return { count: open.length, totalAmount };
  }, [purchaseOrders]);

  // ==========================================
  // CHART 1: Daily Food Expenditure & Cost-Per-Diner Trend
  // ==========================================
  const dailySpendTrendData = useMemo(() => {
    const dateMap: Record<string, { spend: number; count: number }> = {};

    filteredIssues.forEach((issue: any) => {
      if (!issue.issue_date) return;
      const dStr = String(issue.issue_date).slice(0, 10);
      if (!dateMap[dStr]) dateMap[dStr] = { spend: 0, count: 0 };
      dateMap[dStr].spend += Number(issue.total_cost) || 0;
      dateMap[dStr].count += 1;
    });

    const sortedDates = Object.keys(dateMap).sort();
    let cumulativeSpendAcc = 0;
    const rollingWindow: number[] = [];

    return sortedDates.map((rawDate, idx) => {
      const val = dateMap[rawDate];
      const spend = Math.round(val.spend);
      cumulativeSpendAcc += spend;

      rollingWindow.push(spend);
      if (rollingWindow.length > 7) rollingWindow.shift();
      const movingAvg = Math.round(rollingWindow.reduce((a, b) => a + b, 0) / rollingWindow.length);

      const costPax = activeDiners > 0 ? Number((val.spend / activeDiners).toFixed(2)) : 0;
      const linearBudgetCap = activeDiners > 0 ? Math.round((idx + 1) * (activeDiners * TARGET_DAILY_COST_PER_PAX)) : 0;

      return {
        date: formatDateSafe(rawDate, "MMM d"),
        rawDate,
        dailySpend: spend,
        slipsCount: val.count,
        movingAvg,
        cumulativeSpend: cumulativeSpendAcc,
        cumulativeBudget: linearBudgetCap,
        costPerDiner: costPax,
        benchmark: TARGET_DAILY_COST_PER_PAX,
      };
    });
  }, [filteredIssues, activeDiners]);

  const spendStats = useMemo(() => {
    const spends = dailySpendTrendData.map(d => d.dailySpend).filter(s => s > 0);
    if (spends.length === 0) return { peak: 0, lowest: 0, avg: 0 };
    return {
      peak: Math.max(...spends),
      lowest: Math.min(...spends),
      avg: Math.round(spends.reduce((a, b) => a + b, 0) / spends.length),
    };
  }, [dailySpendTrendData]);

  // ==========================================
  // CHART 2: Category Spend Allocation & Drill-Down
  // ==========================================
  const { categorySpendData, categoryItemsMap } = useMemo(() => {
    const catMap: Record<string, number> = {};
    const itemsMap: Record<string, { name: string; qty: number; unit: string; totalCost: number }[]> = {};

    filteredIssues.forEach((issue: any) => {
      (issue.catering_issue_items || []).forEach((item: any) => {
        const cat = item.ingredients?.category || "Miscellaneous";
        const name = item.ingredients?.name || "Ingredient";
        const unit = item.ingredients?.unit || "kg";
        const qty = Number(item.issued_qty) || 0;
        const unitCost = Number(item.unit_cost) || 0;
        const cost = qty * unitCost;

        catMap[cat] = (catMap[cat] || 0) + cost;

        if (!itemsMap[cat]) itemsMap[cat] = [];
        const existing = itemsMap[cat].find(i => i.name === name);
        if (existing) {
          existing.qty += qty;
          existing.totalCost += cost;
        } else {
          itemsMap[cat].push({ name, qty, unit, totalCost: cost });
        }
      });
    });

    const total = Object.values(catMap).reduce((a, b) => a + b, 0);

    const spendList = Object.entries(catMap)
      .map(([name, value], idx) => ({
        name,
        value: Math.round(value),
        percent: total > 0 ? Number(((value / total) * 100).toFixed(1)) : 0,
        color: CATEGORY_COLORS[name] || PALETTE[idx % PALETTE.length],
      }))
      .sort((a, b) => b.value - a.value);

    return { categorySpendData: spendList, categoryItemsMap: itemsMap };
  }, [filteredIssues]);

  const activeDrilldownItems = useMemo(() => {
    if (!selectedDonutCategory) return [];
    return (categoryItemsMap[selectedDonutCategory] || [])
      .sort((a, b) => b.totalCost - a.totalCost)
      .slice(0, 6);
  }, [selectedDonutCategory, categoryItemsMap]);

  // ==========================================
  // CHART 3: Real Meal Shift Distribution
  // ==========================================
  const mealDistributionData = useMemo(() => {
    const dateMealMap: Record<string, { Breakfast: number; Lunch: number; Dinner: number }> = {};

    filteredIssues.forEach((issue: any) => {
      if (!issue.issue_date) return;
      const dStr = String(issue.issue_date).slice(0, 10);
      if (!dateMealMap[dStr]) dateMealMap[dStr] = { Breakfast: 0, Lunch: 0, Dinner: 0 };
      const meal = issue.meal_type || "Lunch";
      const cost = Number(issue.total_cost) || 0;

      if (meal in dateMealMap[dStr]) (dateMealMap[dStr] as any)[meal] += cost;
      else dateMealMap[dStr].Lunch += cost;
    });

    return Object.keys(dateMealMap)
      .sort()
      .map((rawDate) => {
        const val = dateMealMap[rawDate];
        const b = Math.round(val.Breakfast);
        const l = Math.round(val.Lunch);
        const d = Math.round(val.Dinner);
        const total = b + l + d;
        return {
          day: formatDateSafe(rawDate, "MMM d"),
          rawDate,
          Breakfast: b,
          Lunch: l,
          Dinner: d,
          BreakfastPct: total > 0 ? Math.round((b / total) * 100) : 0,
          LunchPct: total > 0 ? Math.round((l / total) * 100) : 0,
          DinnerPct: total > 0 ? Math.round((d / total) * 100) : 0,
          totalSpend: total,
        };
      });
  }, [filteredIssues]);

  // ==========================================
  // CHART 4: Camp Spend Comparison / Cook Order Pipeline / Real Waste
  // ==========================================
  const campSpendData = useMemo(() => {
    const campMap: Record<string, { camp: string; totalSpend: number; slips: number }> = {};
    filteredIssues.forEach((issue: any) => {
      const name = issue.camps?.name || camps.find((c: any) => c.id === issue.camp_id)?.name || "Camp";
      if (!campMap[name]) campMap[name] = { camp: name.replace(/ Camp$/, ""), totalSpend: 0, slips: 0 };
      campMap[name].totalSpend += Number(issue.total_cost) || 0;
      campMap[name].slips += 1;
    });
    return Object.values(campMap)
      .map(c => ({ ...c, totalSpend: Math.round(c.totalSpend) }))
      .sort((a, b) => b.totalSpend - a.totalSpend);
  }, [filteredIssues, camps]);

  const cookPipelineData = useMemo(() => {
    return [
      { stage: "Waiting Inventory", count: cookOrderStats.pending, fill: "#f59e0b" },
      { stage: "Groceries Sent", count: cookOrderStats.sent, fill: "#3b82f6" },
      { stage: "Received Kitchen", count: cookOrderStats.received, fill: "#10b981" },
      { stage: "Items Missing", count: cookOrderStats.missing, fill: "#ef4444" },
    ];
  }, [cookOrderStats]);

  const wasteReasonData = useMemo(() => {
    const map: Record<string, number> = {};
    filteredWastage.forEach((w: any) => {
      const reason = w.reason || "Unspecified";
      const cost = (Number(w.wasted_qty) || 0) * (Number(w.ingredients?.unit_cost) || 0);
      map[reason] = (map[reason] || 0) + cost;
    });
    return Object.entries(map)
      .map(([label, amount]) => ({ label, costSAR: Math.round(amount) }))
      .sort((a, b) => b.costSAR - a.costSAR);
  }, [filteredWastage]);

  // ==========================================
  // CHART 5: Real Inventory Velocity & Stock Balance by Camp
  // ==========================================
  const inventoryVelocityData = useMemo(() => {
    const campVelocityMap: Record<string, { name: string; stockIn: number; stockOut: number; balance: number }> = {};

    (stock || []).forEach((s: any) => {
      const campName = s.camps?.name || camps.find((c: any) => c.id === s.camp_id)?.name || "Camp";
      if (!campVelocityMap[campName]) {
        campVelocityMap[campName] = { name: campName, stockIn: 0, stockOut: 0, balance: 0 };
      }
      campVelocityMap[campName].stockIn += Number(s.stock_in) || 0;
      campVelocityMap[campName].stockOut += Number(s.stock_out) || 0;
      campVelocityMap[campName].balance += Number(s.balance) || 0;
    });

    return Object.values(campVelocityMap)
      .filter(c => c.stockIn > 0 || c.stockOut > 0 || c.balance > 0)
      .sort((a, b) => b.balance - a.balance)
      .slice(0, 8)
      .map(c => ({
        campName: c.name.replace(/ Camp$/, ""),
        DeliveriesGRN: Math.round(c.stockIn),
        KitchenIssues: Math.round(c.stockOut),
        CurrentBalance: Math.round(c.balance),
        netDelta: Math.round(c.stockIn - c.stockOut),
      }));
  }, [stock, camps]);

  // ==========================================
  // TOP 5 REAL HIGH-IMPACT COST DRIVERS
  // ==========================================
  const topCostDrivers = useMemo(() => {
    const itemMap: Record<string, { name: string; category: string; totalCost: number; unit: string; qty: number }> = {};

    filteredIssues.forEach((issue: any) => {
      (issue.catering_issue_items || []).forEach((item: any) => {
        const name = item.ingredients?.name || "Unknown Item";
        const cat = item.ingredients?.category || "Pantry";
        const unit = item.ingredients?.unit || "kg";
        const qty = Number(item.issued_qty) || 0;
        const unitCost = Number(item.unit_cost) || 0;
        const cost = qty * unitCost;

        if (!itemMap[name]) {
          itemMap[name] = { name, category: cat, totalCost: 0, unit, qty: 0 };
        }
        itemMap[name].totalCost += cost;
        itemMap[name].qty += qty;
      });
    });

    return Object.values(itemMap)
      .sort((a, b) => b.totalCost - a.totalCost)
      .slice(0, 5);
  }, [filteredIssues]);

  const handleExportCSV = () => {
    const headers = ["Date", "Issue Slips", "Daily Spend (SAR)", "Cost Per Person (SAR)", "Target (SAR)"];
    const rows = dailySpendTrendData.map(d => [d.rawDate, d.slipsCount, d.dailySpend, d.costPerDiner, d.benchmark]);
    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map(e => e.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `catering-dashboard-report-${format(new Date(), "yyyy-MM-dd")}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6 pb-12 animate-in fade-in duration-300">
      <CateringNavHeader
        activeTab="dashboard"
        campId={selectedCampId}
        camps={camps}
        onCampChange={setSelectedCampId}
      />

      {/* Hero Control Ribbon */}
      <div className="bg-card border border-border/80 shadow-xs rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-[#fe932c] to-amber-600 flex items-center justify-center text-white shadow-md shadow-amber-500/20 shrink-0">
            <LayoutDashboard size={24} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight text-foreground">
                Catering Executive Dashboard
              </h1>
              <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 text-[10px] font-bold uppercase tracking-wider">
                Live DB Data
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              Real-time analytics from {filteredIssues.length} store dispatches, {stock.length} stock rows, and {cookOrderStats.total} cook orders.
            </p>
          </div>
        </div>

        {/* Global Controls */}
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex items-center gap-1.5 bg-muted/60 px-2.5 py-1.5 rounded-xl border border-border/70 text-xs">
            <span className="font-semibold text-muted-foreground">Camp:</span>
            <select
              value={selectedCampId}
              onChange={e => setSelectedCampId(e.target.value)}
              className="bg-transparent font-bold text-foreground focus:outline-none cursor-pointer"
            >
              <option value="all">🏢 All Camps ({camps.length})</option>
              {camps.map((c: any) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>

          <div className="flex items-center bg-muted/70 p-1 rounded-xl border border-border/60 text-xs font-semibold">
            {(["all", "7d", "14d", "30d"] as const).map(w => (
              <button
                key={w}
                type="button"
                onClick={() => setTimeHorizon(w)}
                className={`px-2.5 py-1 rounded-lg transition-all ${
                  timeHorizon === w
                    ? "bg-card text-foreground shadow-xs font-bold"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {w === "all" ? "All Data" : w === "7d" ? "7 Days" : w === "14d" ? "14 Days" : "30 Days"}
              </button>
            ))}
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={handleRefreshAll}
            className="h-8 px-2.5 text-xs flex items-center gap-1.5"
          >
            <RefreshCw size={13} className={loadingIssues || loadingStock ? "animate-spin" : ""} />
            <span className="hidden sm:inline">Refresh</span>
          </Button>

          <Button
            size="sm"
            onClick={handleExportCSV}
            className="h-8 px-3 text-xs bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700 text-white font-semibold flex items-center gap-1.5 shadow-2xs"
          >
            <Download size={13} />
            <span>Export CSV</span>
          </Button>
        </div>
      </div>

      {/* 6 Real-Data KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3.5">
        <div className="stat-card bg-gradient-to-br from-blue-500/10 via-blue-500/5 to-transparent border border-blue-500/25 p-4 rounded-xl space-y-1">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-[11px] font-semibold tracking-wide uppercase">Total Food Spend</span>
            <DollarSign size={15} className="text-blue-500" />
          </div>
          <div className="text-xl font-black text-foreground font-mono">
            SAR {totalFoodCost.toLocaleString("en-US", { maximumFractionDigits: 0 })}
          </div>
          <p className="text-[11px] text-muted-foreground">
            Avg <span className="font-semibold text-foreground">SAR {dailyAvgCost.toFixed(0)}/day</span> ({distinctDaysInPeriod}d)
          </p>
        </div>

        <div className={`stat-card bg-gradient-to-br ${
          isUnderBudget ? "from-emerald-500/10 via-emerald-500/5 border-emerald-500/25" : "from-amber-500/10 via-amber-500/5 border-amber-500/25"
        } to-transparent border p-4 rounded-xl space-y-1`}>
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-[11px] font-semibold tracking-wide uppercase">Cost / Diner / Day</span>
            <Utensils size={15} className={isUnderBudget ? "text-emerald-500" : "text-amber-500"} />
          </div>
          <div className="text-xl font-black text-foreground font-mono">
            {costPerPersonPerDay > 0 ? `SAR ${costPerPersonPerDay.toFixed(2)}` : "—"}
          </div>
          <div className="flex items-center gap-1 text-[11px]">
            {costPerPersonPerDay > 0 ? (
              isUnderBudget ? (
                <span className="text-emerald-600 dark:text-emerald-400 font-bold flex items-center">
                  <ArrowDownRight size={12} /> Under Cap
                </span>
              ) : (
                <span className="text-amber-600 dark:text-amber-400 font-bold flex items-center">
                  <ArrowUpRight size={12} /> +SAR {costVariance.toFixed(2)}
                </span>
              )
            ) : (
              <span className="text-muted-foreground">No active diners</span>
            )}
          </div>
        </div>

        <div className="stat-card bg-gradient-to-br from-purple-500/10 via-purple-500/5 to-transparent border border-purple-500/25 p-4 rounded-xl space-y-1">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-[11px] font-semibold tracking-wide uppercase">Active Diners</span>
            <Users size={15} className="text-purple-500" />
          </div>
          <div className="text-xl font-black text-foreground font-mono">
            {activeDiners.toLocaleString()}
          </div>
          <p className="text-[11px] text-muted-foreground">
            {selectedCampId === "all" ? "Across all camps" : "Camp room occupancy"}
          </p>
        </div>

        <div className="stat-card bg-gradient-to-br from-amber-500/10 via-amber-500/5 to-transparent border border-amber-500/25 p-4 rounded-xl space-y-1">
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-[11px] font-semibold tracking-wide uppercase">Stock Valuation</span>
            <Package size={15} className="text-amber-500" />
          </div>
          <div className="text-xl font-black text-foreground font-mono">
            SAR {totalStockValue.toLocaleString("en-US", { maximumFractionDigits: 0 })}
          </div>
          <p className="text-[11px] text-muted-foreground">
            {lowStockItems.length > 0 ? (
              <span className="text-amber-600 dark:text-amber-400 font-semibold flex items-center gap-1">
                <AlertTriangle size={11} /> {lowStockItems.length} low stock
              </span>
            ) : (
              <span>{totalStockUnits.toLocaleString()} units on shelf</span>
            )}
          </p>
        </div>

        <div
          onClick={() => navigate("/cook-requests?tab=inventory")}
          className="stat-card cursor-pointer bg-gradient-to-br from-emerald-500/10 via-emerald-500/5 to-transparent border border-emerald-500/25 p-4 rounded-xl space-y-1 hover:border-emerald-500/50 transition-colors"
        >
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-[11px] font-semibold tracking-wide uppercase">Cook Orders</span>
            <Truck size={15} className="text-emerald-500" />
          </div>
          <div className="text-xl font-black text-foreground font-mono">
            {cookOrderStats.total}
          </div>
          <p className="text-[11px] text-muted-foreground">
            <span className="text-amber-600 font-semibold">{cookOrderStats.pending} pending</span>
            {cookOrderStats.missing > 0 && (
              <span className="text-destructive font-bold ml-1.5">· {cookOrderStats.missing} missing</span>
            )}
          </p>
        </div>

        <div
          onClick={() => navigate("/cook-requests?tab=purchase-orders")}
          className="stat-card cursor-pointer bg-gradient-to-br from-cyan-500/10 via-cyan-500/5 to-transparent border border-cyan-500/25 p-4 rounded-xl space-y-1 hover:border-cyan-500/50 transition-colors"
        >
          <div className="flex items-center justify-between text-muted-foreground">
            <span className="text-[11px] font-semibold tracking-wide uppercase">Open POs</span>
            <ClipboardList size={15} className="text-cyan-500" />
          </div>
          <div className="text-xl font-black text-foreground font-mono">
            {openPOStats.count}
          </div>
          <p className="text-[11px] text-muted-foreground">
            SAR {openPOStats.totalAmount.toLocaleString("en-US", { maximumFractionDigits: 0 })} value
          </p>
        </div>
      </div>

      {/* Quick Operations Shortcuts */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <button
          onClick={() => navigate("/cook-requests?tab=kitchen")}
          className="flex items-center gap-3 p-3 rounded-xl bg-card border border-border/80 hover:border-amber-500/50 hover:bg-amber-500/5 transition-all text-left group shadow-2xs"
        >
          <div className="h-9 w-9 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
            <ChefHat size={18} />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-foreground truncate">Kitchen Cook Request</p>
            <p className="text-[11px] text-muted-foreground truncate">Order groceries by dish &amp; pax</p>
          </div>
        </button>

        <button
          onClick={() => navigate("/cook-requests?tab=inventory")}
          className="flex items-center gap-3 p-3 rounded-xl bg-card border border-border/80 hover:border-emerald-500/50 hover:bg-emerald-500/5 transition-all text-left group shadow-2xs"
        >
          <div className="h-9 w-9 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
            <Truck size={18} />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-foreground truncate">Inventory Dispatch</p>
            <p className="text-[11px] text-muted-foreground truncate">Approve &amp; auto-deduct stock</p>
          </div>
        </button>

        <button
          onClick={() => navigate("/catering/batch-scaler")}
          className="flex items-center gap-3 p-3 rounded-xl bg-card border border-border/80 hover:border-blue-500/50 hover:bg-blue-500/5 transition-all text-left group shadow-2xs"
        >
          <div className="h-9 w-9 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
            <Scale size={18} />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-foreground truncate">Batch Prep Scaler</p>
            <p className="text-[11px] text-muted-foreground truncate">Scale dish recipes &amp; stock</p>
          </div>
        </button>

        <button
          onClick={() => navigate("/grocery-inventory")}
          className="flex items-center gap-3 p-3 rounded-xl bg-card border border-border/80 hover:border-purple-500/50 hover:bg-purple-500/5 transition-all text-left group shadow-2xs"
        >
          <div className="h-9 w-9 rounded-lg bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
            <Package size={18} />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-foreground truncate">Grocery Inventory &amp; GRN</p>
            <p className="text-[11px] text-muted-foreground truncate">Visual shelf &amp; deliveries</p>
          </div>
        </button>
      </div>

      {/* Row 1: Daily Spend Trend + Category Spend Donut */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-7 border-border/70 shadow-xs">
          <CardHeader className="pb-2 pt-4 px-5 border-b border-border/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <BarChart3 size={16} className="text-[#fe932c]" />
                Daily Food Expenditure &amp; Cost-Per-Diner Trend
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                Actual store dispatch spend (SAR) across {dailySpendTrendData.length} active days.
              </p>
            </div>

            <div className="flex items-center gap-1 bg-muted/80 p-0.5 rounded-xl border border-border/60 text-[11px]">
              {([
                ["all", "All Metrics"],
                ["spend", "Spend (SAR)"],
                ["costPax", "Cost / Diner"],
                ["cumulative", "Cumulative"],
              ] as const).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setSpendTrendMode(mode)}
                  className={`px-2 py-0.5 rounded-lg transition-all ${
                    spendTrendMode === mode ? "bg-card text-foreground font-bold shadow-2xs" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </CardHeader>

          <CardContent className="p-4 sm:p-5 space-y-3">
            <div className="grid grid-cols-4 gap-2 bg-muted/30 p-2 rounded-xl border border-border/40 text-center text-xs">
              <div>
                <p className="text-[10px] text-muted-foreground">Peak Day</p>
                <p className="font-bold font-mono text-foreground">SAR {spendStats.peak.toLocaleString()}</p>
              </div>
              <div>
                <p className="text-[10px] text-muted-foreground">Lowest Day</p>
                <p className="font-bold font-mono text-foreground">SAR {spendStats.lowest.toLocaleString()}</p>
              </div>
              <div>
                <p className="text-[10px] text-muted-foreground">Daily Avg</p>
                <p className="font-bold font-mono text-foreground">SAR {spendStats.avg.toLocaleString()}</p>
              </div>
              <div>
                <p className="text-[10px] text-muted-foreground">Target Cap</p>
                <p className="font-bold font-mono text-foreground">SAR 15.00 / pax</p>
              </div>
            </div>

            <div className="h-[250px] w-full">
              {dailySpendTrendData.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-muted-foreground">
                  No store dispatch records found for this filter.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={dailySpendTrendData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                    <defs>
                      <linearGradient id="spendGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#fe932c" stopOpacity={0.4} />
                        <stop offset="95%" stopColor="#fe932c" stopOpacity={0.0} />
                      </linearGradient>
                      <linearGradient id="cumulGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.4} />
                        <stop offset="95%" stopColor="#3b82f6" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" opacity={0.6} />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                    <YAxis
                      yAxisId="left"
                      tick={{ fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={v => `SAR ${v >= 1000 ? (v / 1000).toFixed(0) + "k" : v}`}
                    />
                    {(spendTrendMode === "all" || spendTrendMode === "costPax") && (
                      <YAxis
                        yAxisId="right"
                        orientation="right"
                        tick={{ fontSize: 11 }}
                        tickLine={false}
                        axisLine={false}
                      />
                    )}
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "hsl(var(--card))",
                        borderColor: "hsl(var(--border))",
                        borderRadius: "0.75rem",
                        fontSize: "12px",
                      }}
                      formatter={(val: any, name: string) => {
                        if (name.includes("Cost/Diner") || name.includes("Target Cap")) return [`SAR ${val}`, name];
                        return [`SAR ${Number(val).toLocaleString()}`, name];
                      }}
                    />
                    <Legend verticalAlign="top" align="right" wrapperStyle={{ fontSize: "11px", paddingBottom: "10px" }} />
                    {spendTrendMode === "all" && (
                      <>
                        <Area yAxisId="left" type="monotone" dataKey="dailySpend" name="Daily Spend (SAR)" fill="url(#spendGrad)" stroke="#fe932c" strokeWidth={2} />
                        <Line yAxisId="right" type="monotone" dataKey="costPerDiner" name="Cost/Diner (SAR)" stroke="#10b981" strokeWidth={2.5} dot={{ r: 3, fill: "#10b981" }} />
                        <Line yAxisId="right" type="monotone" dataKey="benchmark" name="Target Cap (SAR 15)" stroke="#94a3b8" strokeDasharray="4 4" strokeWidth={1.5} dot={false} />
                      </>
                    )}
                    {spendTrendMode === "spend" && (
                      <>
                        <Area yAxisId="left" type="monotone" dataKey="dailySpend" name="Daily Spend (SAR)" fill="url(#spendGrad)" stroke="#fe932c" strokeWidth={2.5} />
                        <Line yAxisId="left" type="monotone" dataKey="movingAvg" name="Moving Avg (7D)" stroke="#3b82f6" strokeWidth={2} dot={false} strokeDasharray="3 3" />
                      </>
                    )}
                    {spendTrendMode === "costPax" && (
                      <>
                        <Line yAxisId="right" type="monotone" dataKey="costPerDiner" name="Cost/Diner (SAR)" stroke="#10b981" strokeWidth={3} dot={{ r: 4, fill: "#10b981" }} />
                        <ReferenceLine yAxisId="right" y={15} label="Target Cap (15.00)" stroke="#ef4444" strokeDasharray="4 4" />
                      </>
                    )}
                    {spendTrendMode === "cumulative" && (
                      <>
                        <Area yAxisId="left" type="monotone" dataKey="cumulativeSpend" name="Cumulative Spend (SAR)" fill="url(#cumulGrad)" stroke="#3b82f6" strokeWidth={2.5} />
                        {activeDiners > 0 && (
                          <Line yAxisId="left" type="monotone" dataKey="cumulativeBudget" name="Linear Budget Cap" stroke="#94a3b8" strokeDasharray="4 4" strokeWidth={2} dot={false} />
                        )}
                      </>
                    )}
                  </ComposedChart>
                </ResponsiveContainer>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Chart 2: Category Spend Donut */}
        <Card className="lg:col-span-5 border-border/70 shadow-xs">
          <CardHeader className="pb-2 pt-4 px-5 border-b border-border/40 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <PieIcon size={16} className="text-emerald-500" />
                Pantry Spend by Food Category
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                {selectedDonutCategory ? `Drill-down: ${selectedDonutCategory}` : "Click any category slice to inspect ingredients"}
              </p>
            </div>
            {selectedDonutCategory && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSelectedDonutCategory(null)}
                className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground flex items-center gap-1"
              >
                <X size={12} /> Clear
              </Button>
            )}
          </CardHeader>
          <CardContent className="p-4 sm:p-5">
            {categorySpendData.length === 0 ? (
              <div className="h-[230px] flex items-center justify-center text-xs text-muted-foreground">
                No itemized dispatch data available for this selection.
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row items-center gap-4">
                <div className="h-[210px] w-full sm:w-[50%] relative flex items-center justify-center">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={categorySpendData}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={48}
                        outerRadius={75}
                        paddingAngle={3}
                        stroke="none"
                        onClick={(entry) => setSelectedDonutCategory(prev => prev === entry.name ? null : entry.name)}
                        className="cursor-pointer"
                      >
                        {categorySpendData.map(entry => (
                          <Cell
                            key={entry.name}
                            fill={entry.color}
                            opacity={selectedDonutCategory && selectedDonutCategory !== entry.name ? 0.35 : 1}
                            stroke={selectedDonutCategory === entry.name ? "#ffffff" : "none"}
                            strokeWidth={2}
                          />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "hsl(var(--card))",
                          borderColor: "hsl(var(--border))",
                          borderRadius: "0.75rem",
                          fontSize: "12px",
                        }}
                        formatter={(val: any) => [`SAR ${Number(val).toLocaleString()}`, "Real Spend"]}
                      />
                    </PieChart>
                  </ResponsiveContainer>

                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">
                      {selectedDonutCategory ? "Selected" : "Total"}
                    </span>
                    <span className="text-sm font-black text-foreground font-mono">
                      SAR {selectedDonutCategory
                        ? (categorySpendData.find(c => c.name === selectedDonutCategory)?.value || 0).toLocaleString()
                        : (totalFoodCost >= 1000 ? `${(totalFoodCost / 1000).toFixed(1)}k` : totalFoodCost.toFixed(0))}
                    </span>
                  </div>
                </div>

                <div className="w-full sm:w-[50%] space-y-1.5 text-xs max-h-[220px] overflow-y-auto pr-1">
                  {selectedDonutCategory && activeDrilldownItems.length > 0 ? (
                    <div className="space-y-1.5">
                      <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider mb-1">
                        Top Ingredients in {selectedDonutCategory}:
                      </p>
                      {activeDrilldownItems.map(item => (
                        <div key={item.name} className="p-1.5 rounded-lg bg-muted/40 border border-border/50 flex items-center justify-between">
                          <div className="min-w-0">
                            <p className="font-semibold text-foreground truncate text-[11px]">{item.name}</p>
                            <span className="text-[10px] text-muted-foreground">{item.qty.toFixed(1)} {item.unit}</span>
                          </div>
                          <span className="font-mono font-bold text-foreground text-[11px]">
                            SAR {Math.round(item.totalCost).toLocaleString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    categorySpendData.map(item => (
                      <div
                        key={item.name}
                        onClick={() => setSelectedDonutCategory(prev => prev === item.name ? null : item.name)}
                        className="flex items-center justify-between py-1 px-1.5 rounded-lg cursor-pointer hover:bg-muted/40 transition-colors"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: item.color }} />
                          <span className="font-medium truncate text-foreground">{item.name}</span>
                        </div>
                        <div className="text-right shrink-0 font-mono text-[11px]">
                          <span className="font-semibold text-foreground">SAR {item.value.toLocaleString()}</span>
                          <span className="text-muted-foreground ml-1">({item.percent}%)</span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Row 2: Meal Shift Volume + Camp Spend / Cook Pipeline */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-6 border-border/70 shadow-xs">
          <CardHeader className="pb-2 pt-4 px-5 border-b border-border/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <Utensils size={16} className="text-blue-500" />
                Meal Shift Spend: Breakfast vs Lunch vs Dinner
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                Shift-wise store deductions across {filteredIssues.length} slips.
              </p>
            </div>

            <div className="flex items-center gap-1 bg-muted/80 p-0.5 rounded-xl border border-border/60 text-[11px]">
              {(["stacked", "grouped", "percent"] as const).map(m => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMealVolumeMode(m)}
                  className={`px-2.5 py-0.5 rounded-lg transition-all ${
                    mealVolumeMode === m ? "bg-card text-foreground font-bold shadow-2xs" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {m === "stacked" ? "Stacked" : m === "grouped" ? "Grouped" : "% Share"}
                </button>
              ))}
            </div>
          </CardHeader>
          <CardContent className="p-4 sm:p-5">
            <div className="h-[250px] w-full">
              {mealDistributionData.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-muted-foreground">
                  No meal shift data for this selection.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={mealDistributionData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" opacity={0.6} />
                    <XAxis dataKey="day" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                    <YAxis
                      tick={{ fontSize: 11 }}
                      tickLine={false}
                      axisLine={false}
                      tickFormatter={v => mealVolumeMode === "percent" ? `${v}%` : `SAR ${v >= 1000 ? (v / 1000).toFixed(0) + "k" : v}`}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "hsl(var(--card))",
                        borderColor: "hsl(var(--border))",
                        borderRadius: "0.75rem",
                        fontSize: "12px",
                      }}
                      formatter={(val: any, name: string) => [
                        mealVolumeMode === "percent" ? `${val}%` : `SAR ${Number(val).toLocaleString()}`,
                        name,
                      ]}
                    />
                    <Legend verticalAlign="top" align="right" wrapperStyle={{ fontSize: "11px", paddingBottom: "10px" }} />
                    {mealVolumeMode === "stacked" && (
                      <>
                        <Bar dataKey="Breakfast" stackId="a" fill="#0284c7" />
                        <Bar dataKey="Lunch" stackId="a" fill="#fe932c" />
                        <Bar dataKey="Dinner" stackId="a" fill="#10b981" radius={[4, 4, 0, 0]} />
                      </>
                    )}
                    {mealVolumeMode === "grouped" && (
                      <>
                        <Bar dataKey="Breakfast" fill="#0284c7" radius={[3, 3, 0, 0]} />
                        <Bar dataKey="Lunch" fill="#fe932c" radius={[3, 3, 0, 0]} />
                        <Bar dataKey="Dinner" fill="#10b981" radius={[3, 3, 0, 0]} />
                      </>
                    )}
                    {mealVolumeMode === "percent" && (
                      <>
                        <Bar dataKey="BreakfastPct" name="Breakfast %" stackId="a" fill="#0284c7" />
                        <Bar dataKey="LunchPct" name="Lunch %" stackId="a" fill="#fe932c" />
                        <Bar dataKey="DinnerPct" name="Dinner %" stackId="a" fill="#10b981" radius={[4, 4, 0, 0]} />
                      </>
                    )}
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Chart 4: Camp Spend Comparison / Cook Order Pipeline / Waste */}
        <Card className="lg:col-span-6 border-border/70 shadow-xs">
          <CardHeader className="pb-2 pt-4 px-5 border-b border-border/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <Building2 size={16} className="text-amber-500" />
                {opsChartMode === "byCamp"
                  ? "Food Spend by Camp (SAR)"
                  : opsChartMode === "cookPipeline"
                  ? "Kitchen-to-Inventory Order Pipeline"
                  : "Logged Food Waste"}
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                {opsChartMode === "byCamp"
                  ? "Real expenditure breakdown across camp kitchens."
                  : opsChartMode === "cookPipeline"
                  ? "Live status of cook requests from kitchen order to receipt."
                  : "Actual wastage records logged in food_wastage."}
              </p>
            </div>

            <div className="flex items-center gap-1 bg-muted/80 p-0.5 rounded-xl border border-border/60 text-[11px]">
              {([
                ["byCamp", "By Camp"],
                ["cookPipeline", "Cook Orders"],
                ["waste", "Waste Log"],
              ] as const).map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setOpsChartMode(m)}
                  className={`px-2.5 py-0.5 rounded-lg transition-all ${
                    opsChartMode === m ? "bg-card text-foreground font-bold shadow-2xs" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </CardHeader>
          <CardContent className="p-4 sm:p-5">
            <div className="h-[250px] w-full">
              {opsChartMode === "byCamp" ? (
                campSpendData.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-xs text-muted-foreground">No camp spend records found.</div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={campSpendData} layout="vertical" margin={{ top: 5, right: 20, left: 20, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="hsl(var(--border))" opacity={0.6} />
                      <XAxis type="number" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} tickFormatter={v => `SAR ${v >= 1000 ? (v / 1000).toFixed(0) + "k" : v}`} />
                      <YAxis dataKey="camp" type="category" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} width={115} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "hsl(var(--card))",
                          borderColor: "hsl(var(--border))",
                          borderRadius: "0.75rem",
                          fontSize: "12px",
                        }}
                        formatter={(val: any) => [`SAR ${Number(val).toLocaleString()}`, "Food Spend"]}
                      />
                      <Bar dataKey="totalSpend" fill="#fe932c" radius={[0, 4, 4, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )
              ) : opsChartMode === "cookPipeline" ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={cookPipelineData} margin={{ top: 10, right: 10, left: -15, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" opacity={0.6} />
                    <XAxis dataKey="stage" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "hsl(var(--card))",
                        borderColor: "hsl(var(--border))",
                        borderRadius: "0.75rem",
                        fontSize: "12px",
                      }}
                      formatter={(val: any) => [`${val} order(s)`, "Cook Requests"]}
                    />
                    <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                      {cookPipelineData.map((entry) => (
                        <Cell key={entry.stage} fill={entry.fill} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              ) : wasteReasonData.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-xs text-muted-foreground gap-1">
                  <CheckCircle2 size={22} className="text-emerald-500" />
                  <p className="font-semibold text-foreground">No Food Wastage Recorded</p>
                  <p>0 wastage entries in the database for this period.</p>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={wasteReasonData} layout="vertical" margin={{ top: 10, right: 20, left: 20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="hsl(var(--border))" opacity={0.6} />
                    <XAxis type="number" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} tickFormatter={v => `SAR ${v}`} />
                    <YAxis dataKey="label" type="category" tick={{ fontSize: 10 }} tickLine={false} axisLine={false} width={120} />
                    <Tooltip formatter={(val: any) => [`SAR ${Number(val).toLocaleString()}`, "Loss"]} />
                    <Bar dataKey="costSAR" fill="#ef4444" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Row 3: Pantry Stock Velocity & Balance by Camp + Top 5 Cost Drivers */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-6 border-border/70 shadow-xs">
          <CardHeader className="pb-2 pt-4 px-5 border-b border-border/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <Package size={16} className="text-cyan-500" />
                Warehouse Stock &amp; Movement by Camp
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                Live units received, issued to kitchen, and remaining balance.
              </p>
            </div>

            <div className="flex items-center gap-1 bg-muted/80 p-0.5 rounded-xl border border-border/60 text-[11px]">
              {(["inOut", "balance", "netDelta"] as const).map(m => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setVelocityMode(m)}
                  className={`px-2 py-0.5 rounded-lg transition-all ${
                    velocityMode === m ? "bg-card text-foreground font-bold shadow-2xs" : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {m === "inOut" ? "In vs Out" : m === "balance" ? "On Shelf" : "Net Delta"}
                </button>
              ))}
            </div>
          </CardHeader>
          <CardContent className="p-4 sm:p-5">
            <div className="h-[250px] w-full">
              {inventoryVelocityData.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-muted-foreground">No stock records found.</div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  {velocityMode === "inOut" ? (
                    <BarChart data={inventoryVelocityData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" opacity={0.6} />
                      <XAxis dataKey="campName" tick={{ fontSize: 10 }} tickLine={false} axisLine={false} />
                      <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} tickFormatter={v => `${v >= 1000 ? (v / 1000).toFixed(0) + "k" : v}`} />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "hsl(var(--card))",
                          borderColor: "hsl(var(--border))",
                          borderRadius: "0.75rem",
                          fontSize: "12px",
                        }}
                        formatter={(val: any, name: string) => [`${Number(val).toLocaleString()} units`, name]}
                      />
                      <Legend verticalAlign="top" align="right" wrapperStyle={{ fontSize: "11px", paddingBottom: "10px" }} />
                      <Bar dataKey="DeliveriesGRN" name="Stock In" fill="#06b6d4" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="KitchenIssues" name="Stock Out" fill="#fe932c" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  ) : velocityMode === "balance" ? (
                    <BarChart data={inventoryVelocityData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" opacity={0.6} />
                      <XAxis dataKey="campName" tick={{ fontSize: 10 }} tickLine={false} axisLine={false} />
                      <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} tickFormatter={v => `${v >= 1000 ? (v / 1000).toFixed(0) + "k" : v}`} />
                      <Tooltip formatter={(val: any) => [`${Number(val).toLocaleString()} units`, "Current Balance"]} />
                      <Bar dataKey="CurrentBalance" name="On-Shelf Balance" fill="#8b5cf6" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  ) : (
                    <BarChart data={inventoryVelocityData} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" opacity={0.6} />
                      <XAxis dataKey="campName" tick={{ fontSize: 10 }} tickLine={false} axisLine={false} />
                      <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                      <Tooltip formatter={(val: any) => [`${Number(val).toLocaleString()} units`, "Net Delta (In - Out)"]} />
                      <ReferenceLine y={0} stroke="#94a3b8" strokeWidth={1.5} />
                      <Bar dataKey="netDelta" name="Net Delta" radius={[4, 4, 0, 0]}>
                        {inventoryVelocityData.map(entry => (
                          <Cell key={entry.campName} fill={entry.netDelta >= 0 ? "#10b981" : "#f59e0b"} />
                        ))}
                      </Bar>
                    </BarChart>
                  )}
                </ResponsiveContainer>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Top 5 Cost Drivers */}
        <Card className="lg:col-span-6 border-border/70 shadow-xs">
          <CardHeader className="pb-2 pt-4 px-5 border-b border-border/40 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <Sparkles size={16} className="text-amber-500" />
                Top 5 High-Impact Cost Drivers
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                Top ingredients ranked by actual expenditure across {filteredIssues.length} dispatches.
              </p>
            </div>
            <Badge variant="outline" className="text-xs font-mono">Pareto 80/20</Badge>
          </CardHeader>
          <CardContent className="p-4 sm:p-5 space-y-3">
            {topCostDrivers.length === 0 ? (
              <div className="py-10 text-center text-xs text-muted-foreground">No ingredient spend data available.</div>
            ) : (
              topCostDrivers.map((driver, idx) => {
                const share = totalFoodCost > 0 ? ((driver.totalCost / totalFoodCost) * 100).toFixed(1) : "0";
                return (
                  <div
                    key={driver.name}
                    className="p-2.5 rounded-xl bg-muted/40 hover:bg-muted/70 border border-border/60 transition-colors flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="h-7 w-7 rounded-lg bg-card font-black text-xs text-muted-foreground flex items-center justify-center border border-border/70 shrink-0">
                        #{idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-foreground truncate">{driver.name}</p>
                        <span className="text-[10px] text-muted-foreground">{driver.category} · {driver.qty.toFixed(1)} {driver.unit}</span>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-xs font-bold font-mono text-foreground">
                        SAR {Math.round(driver.totalCost).toLocaleString()}
                      </div>
                      <div className="text-[10px] text-amber-600 dark:text-amber-400 font-semibold">
                        {share}% of spend
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>

      {/* Row 4: Critical Reorder Watchlist & Recent Cook Orders / Dispatches */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <Card className="lg:col-span-6 border-border/70 shadow-xs">
          <CardHeader className="pb-2 pt-4 px-5 border-b border-border/40 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <ShieldAlert size={16} className="text-amber-500" />
                Critical Reorder Watchlist ({lowStockItems.length})
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                Items at or below minimum stock level.
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={() => navigate("/grocery-inventory")} className="text-xs">
              Open Inventory
            </Button>
          </CardHeader>
          <CardContent className="p-4 sm:p-5">
            {lowStockItems.length === 0 ? (
              <div className="py-8 text-center text-muted-foreground text-xs flex flex-col items-center gap-2">
                <CheckCircle2 size={24} className="text-emerald-500" />
                <p className="font-semibold text-foreground">Stock Reserves Healthy</p>
                <p>No ingredients currently below minimum threshold.</p>
              </div>
            ) : (
              <div className="space-y-2 max-h-[280px] overflow-y-auto pr-1">
                {lowStockItems.slice(0, 6).map((item: any) => {
                  const bal = Number(item.balance) || 0;
                  const min = Number(item.min_level ?? item.ingredients?.reorder_level ?? 5);
                  const isDepleted = bal <= 0;
                  return (
                    <div
                      key={item.id}
                      className={`p-2.5 rounded-xl border ${
                        isDepleted ? "bg-destructive/10 border-destructive/30" : "bg-amber-500/5 border-amber-500/25"
                      } flex items-center justify-between gap-3 text-xs`}
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-foreground truncate">{item.ingredients?.name || "Item"}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {item.ingredients?.category || "Pantry"}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <div className="text-right">
                          <span className={`font-mono font-bold ${isDepleted ? "text-destructive" : "text-amber-600 dark:text-amber-400"}`}>
                            {bal} {item.ingredients?.unit || "units"}
                          </span>
                          <span className="text-[10px] text-muted-foreground block">Min: {min}</span>
                        </div>
                        <Badge variant={isDepleted ? "destructive" : "secondary"} className="text-[10px] font-bold">
                          {isDepleted ? "Stockout" : "Low"}
                        </Badge>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-6 border-border/70 shadow-xs">
          <CardHeader className="pb-2 pt-4 px-5 border-b border-border/40 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <Clock size={16} className="text-primary" />
                Recent Store Dispatches ({filteredIssues.length})
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                Latest warehouse-to-kitchen ingredient deductions.
              </p>
            </div>
            <Button variant="outline" size="sm" onClick={() => navigate("/cook-requests?tab=inventory")} className="text-xs">
              Cook Orders
            </Button>
          </CardHeader>
          <CardContent className="p-4 sm:p-5">
            {filteredIssues.length === 0 ? (
              <div className="py-8 text-center text-muted-foreground text-xs">
                No store dispatches recorded for this selection.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border/60 text-muted-foreground text-left">
                      <th className="pb-2 font-semibold">Date</th>
                      <th className="pb-2 font-semibold">Camp</th>
                      <th className="pb-2 font-semibold">Meal</th>
                      <th className="pb-2 font-semibold">Cook</th>
                      <th className="pb-2 font-semibold text-right">Cost (SAR)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredIssues.slice(0, 6).map((i: any) => (
                      <tr key={i.id} className="border-b border-border/40 last:border-0 hover:bg-muted/30">
                        <td className="py-2.5 font-medium">{formatDateSafe(i.issue_date, "MMM d, yyyy")}</td>
                        <td className="text-muted-foreground">{i.camps?.name || "Camp"}</td>
                        <td>
                          <Badge variant="outline" className="text-[10px] font-semibold">
                            {i.meal_type || "Daily"}
                          </Badge>
                        </td>
                        <td className="text-muted-foreground">{i.cook_name || "Kitchen Staff"}</td>
                        <td className="text-right font-mono font-bold text-foreground">
                          SAR {(Number(i.total_cost) || 0).toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
