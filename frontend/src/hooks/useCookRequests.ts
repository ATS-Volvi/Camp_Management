import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { api } from "@/lib/apiClient";
import { toast } from "@/hooks/use-toast";

// ==========================================
// COOK REQUESTS
// ==========================================
export function useCookRequests(campId?: string, status?: string) {
  return useQuery({
    queryKey: ["cook-requests", campId, status],
    queryFn: async () => {
      let q = supabase
        .from("cook_requests")
        .select("*, camps(name)")
        .order("created_at", { ascending: false });
      if (campId) q = q.eq("camp_id", campId);
      if (status) q = q.eq("status", status);
      const { data, error } = await q.limit(100);
      if (error) throw error;
      return data;
    },
  });
}

export function useCookRequestItems(requestId: string | null) {
  return useQuery({
    queryKey: ["cook-request-items", requestId],
    enabled: !!requestId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("cook_request_items")
        .select("*, ingredients(name, unit, category, unit_cost)")
        .eq("request_id", requestId!);
      if (error) throw error;
      return data;
    },
  });
}

export function useCreateCookRequest() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ request, items }: { request: any; items: any[] }) => {
      const { data: req, error: reqErr } = await supabase
        .from("cook_requests")
        .insert(request)
        .select()
        .single();
      if (reqErr) throw reqErr;

      if (items.length > 0) {
        const itemsWithId = items.map((i) => ({ ...i, request_id: req.id }));
        const { error: itemErr } = await supabase.from("cook_request_items").insert(itemsWithId);
        if (itemErr) throw itemErr;
      }
      return req;
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["cook-requests"] });
      await qc.refetchQueries({ queryKey: ["cook-requests"], type: "active" });
      toast({ title: "Cook request created" });
    },
    onError: (e: any) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });
}

export function useUpdateCookRequestStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      id,
      status,
      approved_by,
      issued_by,
      rejection_reason,
      notes,
    }: {
      id: string;
      status: string;
      approved_by?: string;
      issued_by?: string;
      rejection_reason?: string;
      notes?: string;
    }) => {
      const updates: any = { status };
      if (approved_by) {
        updates.approved_by = approved_by;
        updates.approved_at = new Date().toISOString();
      }
      if (issued_by) {
        updates.issued_by = issued_by;
        updates.issued_at = new Date().toISOString();
      }
      if (rejection_reason) updates.rejection_reason = rejection_reason;
      if (notes !== undefined) updates.notes = notes;
      const { error } = await supabase.from("cook_requests").update(updates).eq("id", id);
      if (error) throw error;
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["cook-requests"] });
      await qc.refetchQueries({ queryKey: ["cook-requests"], type: "active" });
      toast({ title: "Request status updated" });
    },
    onError: (e: any) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });
}

export function useUpdateCookRequestItems() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (items: { id: string; approved_qty?: number; issued_qty?: number }[]) => {
      for (const item of items) {
        const { id, ...updates } = item;
        const { error } = await supabase.from("cook_request_items").update(updates).eq("id", id);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["cook-request-items"] });
    },
    onError: (e: any) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });
}

// ==========================================
// PURCHASE ORDERS
// ==========================================
export function usePurchaseOrders(campId?: string) {
  return useQuery({
    queryKey: ["purchase-orders", campId],
    queryFn: async () => {
      let q = supabase
        .from("purchase_orders")
        .select("*, camps(name)")
        .order("created_at", { ascending: false });
      if (campId) q = q.eq("camp_id", campId);
      const { data, error } = await q.limit(100);
      if (error) throw error;
      return data;
    },
  });
}

export function usePurchaseOrderItems(poId: string | null) {
  return useQuery({
    queryKey: ["po-items", poId],
    enabled: !!poId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("purchase_order_items")
        .select("*, ingredients(name, unit, category)")
        .eq("po_id", poId!);
      if (error) throw error;
      return data;
    },
  });
}

export function useCreatePurchaseOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ po, items }: { po: any; items: any[] }) => {
      const { data: poData, error: poErr } = await supabase
        .from("purchase_orders")
        .insert(po)
        .select()
        .single();
      if (poErr) throw poErr;

      if (items.length > 0) {
        const poItems = items.map((i) => ({ ...i, po_id: poData.id }));
        const { error: itemErr } = await supabase.from("purchase_order_items").insert(poItems);
        if (itemErr) throw itemErr;
      }
      return poData;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["purchase-orders"] });
      toast({ title: "Purchase order created" });
    },
    onError: (e: any) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });
}

export function useUpdatePurchaseOrderStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, status, approved_by }: { id: string; status: string; approved_by?: string }) => {
      const updates: any = { status };
      if (approved_by) {
        updates.approved_by = approved_by;
        updates.approved_at = new Date().toISOString();
      }
      const { error } = await supabase.from("purchase_orders").update(updates).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["purchase-orders"] });
      toast({ title: "PO status updated" });
    },
    onError: (e: any) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });
}

export function useReceivePOItems() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      poId,
      campId,
      items,
    }: {
      poId: string;
      campId: string;
      items: { id: string; ingredient_id: string; received_qty: number }[];
    }) => {
      // Update PO items with received qty
      for (const item of items) {
        const { error } = await supabase
          .from("purchase_order_items")
          .update({ received_qty: item.received_qty })
          .eq("id", item.id);
        if (error) throw error;

        // Update catering stock
        const { data: existing } = await supabase
          .from("catering_stock")
          .select("id, stock_in")
          .eq("camp_id", campId)
          .eq("ingredient_id", item.ingredient_id)
          .maybeSingle();

        if (existing) {
          await supabase
            .from("catering_stock")
            .update({ stock_in: (Number(existing.stock_in) || 0) + (Number(item.received_qty) || 0) })
            .eq("id", existing.id);
        } else {
          await supabase.from("catering_stock").insert({
            camp_id: campId,
            ingredient_id: item.ingredient_id,
            stock_in: item.received_qty,
            min_level: 5,
          });
        }
      }

      // Update PO status to received
      await supabase.from("purchase_orders").update({ status: "received" }).eq("id", poId);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["purchase-orders"] });
      qc.invalidateQueries({ queryKey: ["po-items"] });
      qc.invalidateQueries({ queryKey: ["catering-stock"] });
      toast({ title: "Items received and stock updated" });
    },
    onError: (e: any) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });
}

// Issue items from store (atomic backend transaction: deducts stock, logs catering_issues, auto-generates draft PO if low)
export function useIssueCookRequestItems() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({
      requestId,
      campId,
      items,
      issuedBy,
      mealType,
      cookName,
    }: {
      requestId: string;
      campId: string;
      items: { id: string; ingredient_id: string; issued_qty: number }[];
      issuedBy: string;
      mealType?: string;
      cookName?: string;
    }) => {
      const result = await api.post<{ status: string; shortItems?: number; shortItemsCount?: number }>("/cook-requests/issue", {
        requestId,
        campId,
        items,
        issuedBy,
        mealType,
        cookName,
      });
      return {
        status: result?.status || "completed",
        shortItems: result?.shortItems ?? result?.shortItemsCount ?? 0,
      };
    },
    onSuccess: async (data) => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["cook-requests"] }),
        qc.invalidateQueries({ queryKey: ["cook-request-items"] }),
        qc.invalidateQueries({ queryKey: ["catering-stock"] }),
        qc.invalidateQueries({ queryKey: ["catering-issues"] }),
        qc.invalidateQueries({ queryKey: ["catering-cost-summary"] }),
        qc.invalidateQueries({ queryKey: ["purchase-orders"] }),
      ]);
      await qc.refetchQueries({ queryKey: ["cook-requests"], type: "active" });
      const msg =
        data.shortItems > 0
          ? `Groceries sent & stock deducted! ${data.shortItems} item(s) dropped below min level — Draft PO auto-generated.`
          : "Groceries sent to cook & inventory deducted automatically.";
      toast({ title: msg });
    },
    onError: (e: any) => toast({ title: "Error", description: e.message, variant: "destructive" }),
  });
}
