import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  AnomalyDto,
  BatchReceiveInput,
  CatalogOptionsDto,
  CatalogSummaryDto,
  CloudMigrationResultDto,
  CreateBatchOrderInput,
  CreateExpenseInput,
  DashboardStatsDto,
  ExpenseBranchDto,
  ExpenseBudgetDto,
  ExpenseCategoryDto,
  ExpenseDto,
  ExpenseOptionsDto,
  ExpensePayerDto,
  ExpensePaymentMethod,
  ExpenseType,
  ExportExpensesRequest,
  ExportRequest,
  FulfillmentStatus,
  GenerateRecurringResultDto,
  ImportResultDto,
  OrderLotDto,
  OrderSizeDto,
  PatchLotStatusInput,
  PaymentStatus,
  ReceiptInfoDto,
  ReceivingEntryDto,
  RecurringExpenseDto,
  ReimbursementStatus,
  SavedColorDto,
  SavedModelDto,
  UpdateExpenseInput,
  UpdateLotInput,
  UpdateReceivingInput,
  UpsertBranchInput,
  UpsertExpenseBudgetInput,
  UpsertExpenseCategoryInput,
  UpsertExpensePayerInput,
  UpsertRecurringExpenseInput,
  UpsertSavedColorInput,
  UpsertSavedModelInput,
} from "../types";
import { calcVatTotals, nextMmOrderCode, normalizeHexColor, todayIso } from "../utils/format";
import { localApi } from "./localApi";
import { getSupabaseClient } from "./supabaseClient";

const DEFAULT_CAT_COLOR = "#6b705c";
const RECEIPTS_BUCKET = "receipts";
const PREVIEWABLE_EXTS = new Set(["png", "jpg", "jpeg", "webp", "gif"]);

function requireClient(): SupabaseClient {
  const c = getSupabaseClient();
  if (!c) throw new Error("Chưa kết nối Supabase Cloud");
  return c;
}

function must<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message);
  return res.data;
}

function mustSingle<T>(res: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (res.error) throw new Error(res.error.message);
  if (res.data === null || res.data === undefined) {
    throw new Error("Không tìm thấy bản ghi trả về từ Supabase");
  }
  return res.data as NonNullable<T>;
}

const MISSING_DUE_DATE_HINT =
  "Database Supabase chưa có cột ngày hẹn trả (due_date). Mở Supabase → SQL Editor và chạy: ALTER TABLE public.order_lots ADD COLUMN IF NOT EXISTS due_date TEXT NOT NULL DEFAULT '';";

function isMissingDueDateCol(err: { message?: string } | null | undefined): boolean {
  const m = (err?.message ?? "").toLowerCase();
  return m.includes("due_date") && (m.includes("schema cache") || m.includes("column"));
}

async function insertLotRowWithFallback(
  client: SupabaseClient,
  payload: Record<string, unknown>,
): Promise<{ id: number }> {
  const res = await client.from("order_lots").insert(payload).select("id").single();
  if (res.error && isMissingDueDateCol(res.error)) {
    const due = String(payload.due_date ?? "").trim();
    if (due) throw new Error(MISSING_DUE_DATE_HINT);
    const { due_date: _omit, ...withoutDue } = payload;
    return mustSingle(await client.from("order_lots").insert(withoutDue).select("id").single());
  }
  return mustSingle(res);
}

async function updateLotPatchWithFallback(
  client: SupabaseClient,
  lotId: number,
  patch: Record<string, unknown>,
): Promise<void> {
  const res = await client.from("order_lots").update(patch).eq("id", lotId);
  if (res.error && isMissingDueDateCol(res.error)) {
    const due = String(patch.due_date ?? "").trim();
    if (due) throw new Error(MISSING_DUE_DATE_HINT);
    const { due_date: _omit, ...withoutDue } = patch;
    must(await client.from("order_lots").update(withoutDue).eq("id", lotId));
    return;
  }
  must(res);
}

function nowIso(): string {
  return new Date().toISOString();
}

function normKey(raw: string): string {
  return raw.trim().toLowerCase();
}

function normModel(raw: string): string {
  return raw.trim().toUpperCase();
}

function normSize(raw: string): string {
  const t = raw.trim();
  const l = t.toLowerCase();
  if (l === "freesize" || l === "free size" || l === "fs") return "Freesize";
  if (t.length <= 3 && /^[a-zA-Z]+$/.test(t)) return t.toUpperCase();
  return t;
}

function sizeSortOrder(size: string): number {
  switch (size.trim().toUpperCase()) {
    case "XS":
      return 0;
    case "S":
      return 1;
    case "M":
      return 2;
    case "L":
      return 3;
    case "XL":
      return 4;
    case "XXL":
    case "2XL":
      return 5;
    case "FREESIZE":
    case "FREE SIZE":
    case "FS":
      return 6;
    default:
      return 50;
  }
}

function clampDateForMonth(ym: string, dayOfMonth: number): string {
  const parts = ym.split("-");
  const y = Number.parseInt(parts[0], 10);
  const m = Number.parseInt(parts[1], 10);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return todayIso();
  const lastDay = new Date(y, m, 0).getDate();
  const clamped = Math.min(Math.max(1, Math.round(dayOfMonth)), lastDay);
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(clamped).padStart(2, "0")}`;
}

function base64ToUint8Array(b64: string): Uint8Array {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function extOf(name: string): string {
  const idx = name.lastIndexOf(".");
  return idx >= 0 ? name.slice(idx + 1).toLowerCase() : "";
}

function mimeOfExt(ext: string): string {
  switch (ext.toLowerCase()) {
    case "png":
      return "image/png";
    case "jpg":
    case "jpeg":
      return "image/jpeg";
    case "webp":
      return "image/webp";
    case "gif":
      return "image/gif";
    case "heic":
    case "heif":
      return "image/heic";
    case "pdf":
      return "application/pdf";
    default:
      return "application/octet-stream";
  }
}

/* ======================== Factory Orders Helpers ======================== */

interface RawLotRow {
  id: number;
  order_code: string;
  order_date: string;
  due_date?: string | null;
  model_code: string;
  color: string;
  color_hex: string;
  is_done: boolean;
  payment_status: string;
  unit_price: number;
  subtotal_amount: number;
  vat_rate: number;
  total_amount: number;
  paid_amount: number;
  notes: string;
  updated_at: string;
}

interface RawSizeRow {
  id: number;
  lot_id: number;
  size: string;
  qty_ordered: number;
  sheet_received_snapshot: number | null;
  sort_order: number;
}

interface RawReceivingRow {
  id: number;
  lot_id: number | null;
  order_code: string;
  model_code: string;
  color: string;
  size: string;
  qty_received: number;
  received_date: string;
  notes: string;
  created_at: string;
}

async function autoSaveColor(client: SupabaseClient, color: string, colorHex: string) {
  const cleanName = color.trim();
  if (!cleanName) return;
  const norm = normKey(cleanName);
  const cleanHex = normalizeHexColor(colorHex);
  const ts = nowIso();
  if (cleanHex) {
    await client.from("saved_colors").upsert(
      { name: cleanName, norm_name: norm, hex: cleanHex, updated_at: ts },
      { onConflict: "norm_name" },
    );
  } else {
    const existing = await client
      .from("saved_colors")
      .select("id")
      .eq("norm_name", norm)
      .maybeSingle();
    if (existing.data) {
      await client.from("saved_colors").update({ updated_at: ts }).eq("id", existing.data.id);
    } else {
      await client.from("saved_colors").insert({
        name: cleanName,
        norm_name: norm,
        hex: "#9ca3af",
        updated_at: ts,
      });
    }
  }
}

async function autoSaveModel(client: SupabaseClient, modelCode: string, unitPrice: number) {
  const clean = normModel(modelCode);
  if (!clean) return;
  const price = Math.max(0, Math.round(unitPrice));
  const ts = nowIso();
  const existing = await client
    .from("saved_models")
    .select("id, default_unit_price")
    .eq("norm_code", clean)
    .maybeSingle();
  if (existing.data) {
    await client
      .from("saved_models")
      .update({
        default_unit_price: price > 0 ? price : Number(existing.data.default_unit_price ?? 0),
        updated_at: ts,
      })
      .eq("id", existing.data.id);
  } else {
    await client.from("saved_models").insert({
      code: clean,
      norm_code: clean,
      display_name: "",
      default_unit_price: price,
      notes: "",
      updated_at: ts,
    });
  }
}

function assembleOrderLots(
  lotRows: RawLotRow[],
  sizeRows: RawSizeRow[],
  recRows: RawReceivingRow[],
): OrderLotDto[] {
  const receivedMap = new Map<string, { origSize: string; qty: number }>();
  const recCountMap = new Map<number, number>();

  for (const r of recRows) {
    if (r.lot_id === null) continue;
    const lid = Number(r.lot_id);
    const key = `${lid}::${r.size.toUpperCase()}`;
    const prev = receivedMap.get(key);
    const qty = Number(r.qty_received ?? 0);
    if (prev) prev.qty += qty;
    else receivedMap.set(key, { origSize: r.size, qty });
    recCountMap.set(lid, (recCountMap.get(lid) ?? 0) + 1);
  }

  const sizesByLot = new Map<number, OrderSizeDto[]>();
  const seenByLot = new Map<number, Set<string>>();

  for (const s of sizeRows) {
    const lid = Number(s.lot_id);
    const upper = s.size.toUpperCase();
    if (!seenByLot.has(lid)) seenByLot.set(lid, new Set());
    seenByLot.get(lid)!.add(upper);

    const qtyOrdered = Number(s.qty_ordered ?? 0);
    const qtyReceived = receivedMap.get(`${lid}::${upper}`)?.qty ?? 0;
    const dto: OrderSizeDto = {
      id: Number(s.id),
      size: s.size,
      qtyOrdered,
      qtyReceived,
      qtyRemaining: qtyOrdered - qtyReceived,
      sheetReceivedSnapshot:
        s.sheet_received_snapshot === null ? null : Number(s.sheet_received_snapshot),
      sortOrder: Number(s.sort_order ?? 0),
      isExtraSize: false,
    };
    if (!sizesByLot.has(lid)) sizesByLot.set(lid, []);
    sizesByLot.get(lid)!.push(dto);
  }

  for (const [key, val] of receivedMap.entries()) {
    const [lidStr, upper] = key.split("::");
    const lid = Number(lidStr);
    if (!seenByLot.get(lid)?.has(upper) && val.qty !== 0) {
      if (!sizesByLot.has(lid)) sizesByLot.set(lid, []);
      sizesByLot.get(lid)!.push({
        id: -(lid * 1000 + sizeSortOrder(val.origSize)),
        size: val.origSize,
        qtyOrdered: 0,
        qtyReceived: val.qty,
        qtyRemaining: -val.qty,
        sheetReceivedSnapshot: null,
        sortOrder: sizeSortOrder(val.origSize) + 200,
        isExtraSize: true,
      });
    }
  }

  return lotRows.map((l) => {
    const id = Number(l.id);
    const sizes = (sizesByLot.get(id) ?? []).sort(
      (a, b) => a.sortOrder - b.sortOrder || a.id - b.id,
    );
    const totalOrdered = sizes.reduce((acc, s) => acc + s.qtyOrdered, 0);
    const totalReceived = sizes.reduce((acc, s) => acc + s.qtyReceived, 0);
    const totalRemaining = totalOrdered - totalReceived;

    const hasShort = sizes.some((s) => s.qtyRemaining > 0);
    const hasOver = sizes.some((s) => s.qtyRemaining < 0);
    const hasSizeImbalance = hasShort && hasOver;

    let fulfillmentStatus: FulfillmentStatus = "complete";
    if (l.is_done) fulfillmentStatus = "done";
    else if (totalReceived === 0 && totalOrdered > 0) fulfillmentStatus = "not_started";
    else if (totalRemaining > 0) fulfillmentStatus = "partial";
    else if (totalRemaining < 0 || hasOver) fulfillmentStatus = "over";

    const unitPrice = Number(l.unit_price ?? 0);
    const rawSub = Number(l.subtotal_amount ?? 0);
    const rawTotal = Number(l.total_amount ?? 0);
    const paidAmount = Number(l.paid_amount ?? 0);
    const subtotalAmount =
      rawSub > 0
        ? rawSub
        : unitPrice > 0
          ? unitPrice * totalOrdered
          : rawTotal > 0
            ? rawTotal
            : 0;
    const vatRate = Math.min(100, Math.max(0, Number(l.vat_rate ?? 8)));
    const { vatAmount, totalAmount } = calcVatTotals(subtotalAmount, vatRate);

    return {
      id,
      orderCode: l.order_code,
      orderDate: l.order_date,
      dueDate: l.due_date ?? "",
      modelCode: l.model_code,
      color: l.color,
      colorHex: l.color_hex ?? "",
      isDone: Boolean(l.is_done),
      paymentStatus: (l.payment_status || "unpaid") as PaymentStatus,
      unitPrice,
      subtotalAmount,
      vatRate,
      vatAmount,
      totalAmount,
      paidAmount,
      remainingAmount: totalAmount - paidAmount,
      notes: l.notes ?? "",
      sizes,
      totalOrdered,
      totalReceived,
      totalRemaining,
      fulfillmentStatus,
      receivingCount: recCountMap.get(id) ?? 0,
      hasSizeImbalance,
      updatedAt: l.updated_at,
    };
  });
}

function buildCatalogSummary(lots: OrderLotDto[]): CatalogSummaryDto[] {
  const map = new Map<string, CatalogSummaryDto>();
  for (const lot of lots) {
    const key = `${lot.modelCode.toUpperCase()}::${normKey(lot.color)}`;
    const cur = map.get(key);
    if (cur) {
      cur.lotCount += 1;
      cur.totalOrdered += lot.totalOrdered;
      cur.totalReceived += lot.totalReceived;
      cur.totalRemaining += lot.totalRemaining;
      cur.totalAmount += lot.totalAmount;
      cur.paidAmount += lot.paidAmount;
      cur.remainingAmount += lot.remainingAmount;
      if (lot.orderDate > cur.lastOrderDate) cur.lastOrderDate = lot.orderDate;
      if (!cur.colorHex && lot.colorHex) cur.colorHex = lot.colorHex;
    } else {
      map.set(key, {
        modelCode: lot.modelCode,
        color: lot.color,
        colorHex: lot.colorHex,
        lotCount: 1,
        totalOrdered: lot.totalOrdered,
        totalReceived: lot.totalReceived,
        totalRemaining: lot.totalRemaining,
        totalAmount: lot.totalAmount,
        paidAmount: lot.paidAmount,
        remainingAmount: lot.remainingAmount,
        lastOrderDate: lot.orderDate,
      });
    }
  }
  return Array.from(map.values()).sort(
    (a, b) => a.modelCode.localeCompare(b.modelCode) || a.color.localeCompare(b.color),
  );
}

/* ======================== Expenses Helpers ======================== */

async function touchOrInsertBranch(client: SupabaseClient, branch: string) {
  const clean = branch.trim();
  if (!clean) return;
  const norm = normKey(clean);
  const existing = await client
    .from("expense_branches")
    .select("id")
    .eq("norm_name", norm)
    .maybeSingle();
  if (!existing.data) {
    const maxRes = await client
      .from("expense_branches")
      .select("sort_order")
      .order("sort_order", { ascending: false })
      .limit(1);
    const maxOrder = Number(maxRes.data?.[0]?.sort_order ?? 0);
    await client.from("expense_branches").insert({
      name: clean,
      norm_name: norm,
      sort_order: maxOrder + 1,
      setup_completed: false,
    });
  }
}

async function touchOrInsertCategory(
  client: SupabaseClient,
  expenseType: ExpenseType,
  category: string,
) {
  const clean = category.trim();
  if (!clean) return;
  const norm = normKey(clean);
  const ts = nowIso();
  const existing = await client
    .from("expense_categories")
    .select("id")
    .eq("expense_type", expenseType)
    .eq("norm_name", norm)
    .maybeSingle();
  if (existing.data) {
    await client.from("expense_categories").update({ updated_at: ts }).eq("id", existing.data.id);
  } else {
    const maxRes = await client
      .from("expense_categories")
      .select("sort_order")
      .eq("expense_type", expenseType)
      .order("sort_order", { ascending: false })
      .limit(1);
    const maxOrder = Number(maxRes.data?.[0]?.sort_order ?? 0);
    await client.from("expense_categories").insert({
      expense_type: expenseType,
      name: clean,
      norm_name: norm,
      color_hex: "#5c6234",
      sort_order: maxOrder + 1,
      updated_at: ts,
    });
  }
}

async function touchOrInsertPayer(
  client: SupabaseClient,
  payer: string,
  reimbStatus: ReimbursementStatus,
) {
  const clean = payer.trim();
  if (!clean) return;
  const norm = normKey(clean);
  const ts = nowIso();
  const existing = await client
    .from("expense_payers")
    .select("id")
    .eq("norm_name", norm)
    .maybeSingle();
  if (existing.data) {
    await client.from("expense_payers").update({ updated_at: ts }).eq("id", existing.data.id);
  } else {
    await client.from("expense_payers").insert({
      name: clean,
      norm_name: norm,
      is_fund: reimbStatus === "fund" && norm.includes("quỹ"),
      updated_at: ts,
    });
  }
}

async function removeCloudReceiptIfUnused(client: SupabaseClient, fileName: string) {
  const clean = fileName.trim();
  if (!clean) return;
  const { count } = await client
    .from("expenses")
    .select("id", { count: "exact", head: true })
    .eq("receipt_file", clean);
  if ((count ?? 0) === 0) {
    await client.storage.from(RECEIPTS_BUCKET).remove([clean]).catch(() => {});
  }
}

async function ensureCachedCloudReceipt(fileName: string): Promise<string> {
  const client = requireClient();
  const { data, error } = await client.storage.from(RECEIPTS_BUCKET).download(fileName);
  if (error || !data) {
    throw new Error(error?.message || "Không tải được hóa đơn từ Supabase Storage");
  }
  const buf = new Uint8Array(await data.arrayBuffer());
  const b64 = uint8ArrayToBase64(buf);
  return localApi.cacheCloudReceipt(fileName, b64);
}

/* ======================== Public Supabase API ======================== */

export const supabaseApi = {
  async listOrderLots(): Promise<OrderLotDto[]> {
    const client = requireClient();
    const [lotsRes, sizesRes, recRes] = await Promise.all([
      client
        .from("order_lots")
        .select("*")
        .order("order_date", { ascending: false })
        .order("id", { ascending: false }),
      client
        .from("order_sizes")
        .select("*")
        .order("sort_order", { ascending: true })
        .order("id", { ascending: true }),
      client.from("receiving_entries").select("*"),
    ]);
    return assembleOrderLots(
      (must(lotsRes) ?? []) as RawLotRow[],
      (must(sizesRes) ?? []) as RawSizeRow[],
      (must(recRes) ?? []) as RawReceivingRow[],
    );
  },

  async getDashboardStats(): Promise<DashboardStatsDto> {
    const client = requireClient();
    const [lots, unlinkedRes] = await Promise.all([
      supabaseApi.listOrderLots(),
      client
        .from("receiving_entries")
        .select("id", { count: "exact", head: true })
        .is("lot_id", null),
    ]);

    const codes = new Set<string>();
    let totalOrdered = 0;
    let totalReceived = 0;
    let totalRemaining = 0;
    let shortageLots = 0;
    let completedLots = 0;
    let unpaidLots = 0;
    let totalOrderAmount = 0;
    let totalPaidAmount = 0;
    let totalUnpaidAmount = 0;
    let sizeImbalanceLots = 0;

    for (const l of lots) {
      codes.add(l.orderCode.toLowerCase());
      totalOrdered += l.totalOrdered;
      totalReceived += l.totalReceived;
      if (l.totalRemaining > 0 && !l.isDone) totalRemaining += l.totalRemaining;
      if (!l.isDone && l.totalRemaining > 0) shortageLots += 1;
      if (l.isDone || (l.totalRemaining === 0 && !l.hasSizeImbalance)) completedLots += 1;
      if (l.paymentStatus !== "paid") unpaidLots += 1;
      totalOrderAmount += l.totalAmount;
      totalPaidAmount += l.paidAmount;
      if (l.remainingAmount > 0) totalUnpaidAmount += l.remainingAmount;
      if (l.hasSizeImbalance) sizeImbalanceLots += 1;
    }

    return {
      totalLots: lots.length,
      uniqueOrderCodes: codes.size,
      totalOrdered,
      totalReceived,
      totalRemaining,
      shortageLots,
      completedLots,
      unpaidLots,
      totalOrderAmount,
      totalPaidAmount,
      totalUnpaidAmount,
      unlinkedReceipts: unlinkedRes.count ?? 0,
      openAnomalies: 0,
      sizeImbalanceLots,
    };
  },

  async getNextOrderCode(): Promise<string> {
    const client = requireClient();
    const rows =
      must(
        await client
          .from("order_lots")
          .select("order_code")
          .order("id", { ascending: false }),
      ) ?? [];
    return nextMmOrderCode((rows as Array<{ order_code: string }>).map((r) => r.order_code));
  },

  async getCatalogOptions(): Promise<CatalogOptionsDto> {
    const client = requireClient();
    const [lotsRes, colorsRes, modelsRes] = await Promise.all([
      client.from("order_lots").select("order_code, model_code, color, color_hex"),
      client
        .from("saved_colors")
        .select("*")
        .order("updated_at", { ascending: false })
        .order("id", { ascending: false }),
      client
        .from("saved_models")
        .select("*")
        .order("updated_at", { ascending: false })
        .order("id", { ascending: false }),
    ]);

    const savedColors: SavedColorDto[] = ((must(colorsRes) ?? []) as Array<{
      id: number;
      name: string;
      hex: string;
      updated_at: string;
    }>).map((r) => ({
      id: Number(r.id),
      name: r.name,
      hex: r.hex,
      updatedAt: r.updated_at,
    }));

    const savedModels: SavedModelDto[] = ((must(modelsRes) ?? []) as Array<{
      id: number;
      code: string;
      display_name: string;
      default_unit_price: number;
      notes: string;
      updated_at: string;
    }>).map((r) => ({
      id: Number(r.id),
      code: r.code,
      displayName: r.display_name ?? "",
      defaultUnitPrice: Number(r.default_unit_price ?? 0),
      notes: r.notes ?? "",
      updatedAt: r.updated_at,
    }));

    const modelSet = new Set<string>(savedModels.map((m) => m.code));
    const colorSet = new Set<string>(savedColors.map((c) => c.name));
    const codeSet = new Set<string>();
    const colorSwatches: Record<string, string> = {};

    for (const c of savedColors) {
      colorSwatches[normKey(c.name)] = c.hex;
    }

    for (const r of (must(lotsRes) ?? []) as Array<{
      order_code: string;
      model_code: string;
      color: string;
      color_hex: string;
    }>) {
      if (r.order_code) codeSet.add(r.order_code);
      if (r.model_code) modelSet.add(r.model_code);
      if (r.color) {
        colorSet.add(r.color);
        const h = normalizeHexColor(r.color_hex);
        if (h && !colorSwatches[normKey(r.color)]) {
          colorSwatches[normKey(r.color)] = h;
        }
      }
    }

    return {
      modelCodes: Array.from(modelSet).sort(),
      colors: Array.from(colorSet).sort(),
      colorSwatches,
      savedColors,
      savedModels,
      orderCodes: Array.from(codeSet).sort((a, b) => b.localeCompare(a)),
    };
  },

  async createBatchOrder(input: CreateBatchOrderInput): Promise<number[]> {
    const client = requireClient();
    const orderCode = input.orderCode.trim();
    const orderDate = input.orderDate.trim();
    if (!orderCode) throw new Error("Mã đặt hàng không được để trống");
    if (input.items.length === 0) throw new Error("Cần ít nhất 1 mẫu trong đơn");

    const ts = nowIso();
    const ids: number[] = [];

    for (const item of input.items) {
      const model = normModel(item.modelCode);
      const color = item.color.trim();
      if (!model || !color) throw new Error("Thiếu mã mẫu hoặc màu sắc");
      const validSizes = item.sizes.filter((s) => s.size.trim() && s.qtyOrdered > 0);
      if (validSizes.length === 0) throw new Error(`Mẫu ${model} cần ít nhất 1 size có số lượng > 0`);

      const totalQty = validSizes.reduce((acc, s) => acc + Math.max(0, Math.round(s.qtyOrdered)), 0);
      const unitPrice = Math.max(0, Math.round(item.unitPrice ?? 0));
      const subtotalInput = Math.max(0, Math.round(item.subtotalAmount ?? 0));
      const subtotal = subtotalInput > 0 ? subtotalInput : unitPrice * totalQty;
      const vatRate = Math.min(100, Math.max(0, Math.round(item.vatRate ?? 8)));
      const { totalAmount } = calcVatTotals(subtotal, vatRate);
      const paidAmount = Math.max(0, Math.round(item.paidAmount ?? 0));
      const cleanHex = normalizeHexColor(item.colorHex);
      const dueDate = (item.dueDate ?? input.dueDate ?? "").trim();

      const inserted = await insertLotRowWithFallback(client, {
        order_code: orderCode,
        order_date: orderDate,
        due_date: dueDate,
        model_code: model,
        color,
        color_hex: cleanHex,
        is_done: false,
        payment_status: item.paymentStatus || "unpaid",
        unit_price: unitPrice,
        subtotal_amount: subtotal,
        vat_rate: vatRate,
        total_amount: totalAmount,
        paid_amount: paidAmount,
        notes: item.notes.trim(),
        created_at: ts,
        updated_at: ts,
      });

      const lotId = Number(inserted.id);
      ids.push(lotId);

      // Deduplicate sizes cleanly
      const sizeMap = new Map<string, { size: string; qty: number }>();
      for (const sz of validSizes) {
        const cleanSz = normSize(sz.size);
        const key = cleanSz.toUpperCase();
        const prev = sizeMap.get(key);
        if (prev) prev.qty += Math.max(0, Math.round(sz.qtyOrdered));
        else sizeMap.set(key, { size: cleanSz, qty: Math.max(0, Math.round(sz.qtyOrdered)) });
      }

      const sizeRows = Array.from(sizeMap.values()).map((s) => ({
        lot_id: lotId,
        size: s.size,
        qty_ordered: s.qty,
        sort_order: sizeSortOrder(s.size),
      }));
      must(await client.from("order_sizes").insert(sizeRows));

      await Promise.all([
        autoSaveColor(client, color, cleanHex),
        autoSaveModel(client, model, unitPrice),
      ]);
    }

    return ids;
  },

  async updateOrderLot(input: UpdateLotInput): Promise<void> {
    const client = requireClient();
    const model = normModel(input.modelCode);
    const color = input.color.trim();
    const validSizes = input.sizes.filter((s) => s.size.trim() && s.qtyOrdered > 0);
    const totalQty = validSizes.reduce((acc, s) => acc + Math.max(0, Math.round(s.qtyOrdered)), 0);
    const unitPrice = Math.max(0, Math.round(input.unitPrice ?? 0));
    const subInput = Math.max(0, Math.round(input.subtotalAmount ?? 0));
    const subtotal = subInput > 0 ? subInput : unitPrice * totalQty;
    const vatRate = Math.min(100, Math.max(0, Math.round(input.vatRate ?? 8)));
    const { totalAmount } = calcVatTotals(subtotal, vatRate);
    const paidAmount = Math.max(0, Math.round(input.paidAmount ?? 0));
    const cleanHex = normalizeHexColor(input.colorHex);
    const ts = nowIso();

    await updateLotPatchWithFallback(client, input.id, {
      order_code: input.orderCode.trim(),
      order_date: input.orderDate.trim(),
      due_date: (input.dueDate ?? "").trim(),
      model_code: model,
      color,
      color_hex: cleanHex,
      is_done: input.isDone,
      payment_status: input.paymentStatus,
      unit_price: unitPrice,
      subtotal_amount: subtotal,
      vat_rate: vatRate,
      total_amount: totalAmount,
      paid_amount: paidAmount,
      notes: input.notes.trim(),
      updated_at: ts,
    });

    must(await client.from("order_sizes").delete().eq("lot_id", input.id));
    if (validSizes.length > 0) {
      const sizeMap = new Map<string, { size: string; qty: number }>();
      for (const sz of validSizes) {
        const cleanSz = normSize(sz.size);
        const key = cleanSz.toUpperCase();
        const prev = sizeMap.get(key);
        if (prev) prev.qty += Math.max(0, Math.round(sz.qtyOrdered));
        else sizeMap.set(key, { size: cleanSz, qty: Math.max(0, Math.round(sz.qtyOrdered)) });
      }
      must(
        await client.from("order_sizes").insert(
          Array.from(sizeMap.values()).map((s) => ({
            lot_id: input.id,
            size: s.size,
            qty_ordered: s.qty,
            sort_order: sizeSortOrder(s.size),
          })),
        ),
      );
    }

    await Promise.all([
      autoSaveColor(client, color, cleanHex),
      autoSaveModel(client, model, unitPrice),
    ]);
  },

  async patchLotStatus(input: PatchLotStatusInput): Promise<void> {
    const client = requireClient();
    const cur = must(
      await client.from("order_lots").select("*").eq("id", input.id).single(),
    ) as RawLotRow;

    const patch: Record<string, unknown> = { updated_at: nowIso() };
    if (input.dueDate !== undefined) patch.due_date = input.dueDate.trim();
    if (input.isDone !== undefined) patch.is_done = input.isDone;
    if (input.paymentStatus !== undefined) patch.payment_status = input.paymentStatus;
    if (input.notes !== undefined) patch.notes = input.notes.trim();

    let nextColorHex = cur.color_hex;
    if (input.colorHex !== undefined) {
      nextColorHex = normalizeHexColor(input.colorHex);
      patch.color_hex = nextColorHex;
    }

    const nextUnitPrice =
      input.unitPrice !== undefined ? Math.max(0, Math.round(input.unitPrice)) : Number(cur.unit_price ?? 0);
    const nextSub =
      input.subtotalAmount !== undefined
        ? Math.max(0, Math.round(input.subtotalAmount))
        : Number(cur.subtotal_amount ?? 0);
    const nextVatRate =
      input.vatRate !== undefined
        ? Math.min(100, Math.max(0, Math.round(input.vatRate)))
        : Number(cur.vat_rate ?? 8);
    const nextPaid =
      input.paidAmount !== undefined
        ? Math.max(0, Math.round(input.paidAmount))
        : Number(cur.paid_amount ?? 0);

    if (
      input.unitPrice !== undefined ||
      input.subtotalAmount !== undefined ||
      input.vatRate !== undefined ||
      input.totalAmount !== undefined ||
      input.paidAmount !== undefined
    ) {
      const { totalAmount } = calcVatTotals(nextSub, nextVatRate);
      patch.unit_price = nextUnitPrice;
      patch.subtotal_amount = nextSub;
      patch.vat_rate = nextVatRate;
      patch.total_amount = totalAmount;
      patch.paid_amount = nextPaid;
    }

    await updateLotPatchWithFallback(client, input.id, patch);
    if (input.colorHex !== undefined && nextColorHex) {
      await autoSaveColor(client, cur.color, nextColorHex);
    }
  },

  async deleteOrderLot(lotId: number): Promise<void> {
    const client = requireClient();
    must(await client.from("order_lots").delete().eq("id", lotId));
  },

  async listReceivingEntries(
    lotId: number | null,
    unlinkedOnly: boolean,
  ): Promise<ReceivingEntryDto[]> {
    const client = requireClient();
    let q = client
      .from("receiving_entries")
      .select("*")
      .order("received_date", { ascending: false })
      .order("id", { ascending: false });
    if (lotId !== null) q = q.eq("lot_id", lotId);
    else if (unlinkedOnly) q = q.is("lot_id", null);

    const [recRes, colorsRes] = await Promise.all([
      q,
      client.from("saved_colors").select("norm_name, hex"),
    ]);

    const colorMap = new Map<string, string>();
    for (const c of (must(colorsRes) ?? []) as Array<{ norm_name: string; hex: string }>) {
      colorMap.set(c.norm_name, c.hex);
    }

    return ((must(recRes) ?? []) as RawReceivingRow[]).map((r) => ({
      id: Number(r.id),
      lotId: r.lot_id === null ? null : Number(r.lot_id),
      orderCode: r.order_code ?? "",
      modelCode: r.model_code,
      color: r.color,
      colorHex: colorMap.get(normKey(r.color)) ?? "",
      size: r.size,
      qtyReceived: Number(r.qty_received ?? 0),
      receivedDate: r.received_date ?? "",
      notes: r.notes ?? "",
      createdAt: r.created_at,
    }));
  },

  async createReceivingBatch(input: BatchReceiveInput): Promise<number[]> {
    const client = requireClient();
    const valid = input.lines.filter((l) => l.qtyReceived > 0 && l.modelCode.trim());
    if (valid.length === 0) throw new Error("Cần ít nhất 1 dòng có số lượng > 0");
    const ts = nowIso();
    const rows = valid.map((l) => ({
      lot_id: l.lotId,
      order_code: l.orderCode.trim(),
      model_code: normModel(l.modelCode),
      color: l.color.trim(),
      size: normSize(l.size),
      qty_received: Math.round(l.qtyReceived),
      received_date: input.receivedDate.trim(),
      notes: l.notes.trim(),
      created_at: ts,
    }));
    const inserted = (must(
      await client.from("receiving_entries").insert(rows).select("id"),
    ) ?? []) as Array<{ id: number }>;
    return inserted.map((r) => Number(r.id));
  },

  async updateReceivingEntry(input: UpdateReceivingInput): Promise<void> {
    const client = requireClient();
    must(
      await client
        .from("receiving_entries")
        .update({
          lot_id: input.lotId,
          order_code: input.orderCode.trim(),
          model_code: normModel(input.modelCode),
          color: input.color.trim(),
          size: normSize(input.size),
          qty_received: Math.round(input.qtyReceived),
          received_date: input.receivedDate.trim(),
          notes: input.notes.trim(),
        })
        .eq("id", input.id),
    );
  },

  async deleteReceivingEntry(id: number): Promise<void> {
    const client = requireClient();
    must(await client.from("receiving_entries").delete().eq("id", id));
  },

  async listAnomalies(_includeResolved: boolean): Promise<AnomalyDto[]> {
    return [];
  },

  async resolveAnomaly(_anomalyId: number, _resolved: boolean): Promise<void> {},

  async fixDuplicateSize(_lotId: number, _oldSize: string, _newSize: string): Promise<void> {},

  async getCatalogSummary(): Promise<CatalogSummaryDto[]> {
    const lots = await supabaseApi.listOrderLots();
    return buildCatalogSummary(lots);
  },

  async importCsvFiles(
    ordersPath: string | null,
    receivingPath: string | null,
    replaceExisting: boolean,
  ): Promise<ImportResultDto> {
    const client = requireClient();
    const snap = await localApi.parseCsvFilesSnapshot(ordersPath, receivingPath);
    if (replaceExisting) {
      await supabaseApi.clearAllData();
    }

    const lotIdMap = new Map<number, number>();
    const ts = nowIso();
    for (const lot of snap.lots) {
      const ins = await insertLotRowWithFallback(client, {
        order_code: lot.orderCode,
        order_date: lot.orderDate,
        due_date: lot.dueDate ?? "",
        model_code: lot.modelCode,
        color: lot.color,
        color_hex: lot.colorHex,
        is_done: lot.isDone,
        payment_status: lot.paymentStatus,
        unit_price: lot.unitPrice,
        subtotal_amount: lot.subtotalAmount,
        vat_rate: lot.vatRate,
        total_amount: lot.totalAmount,
        paid_amount: lot.paidAmount,
        notes: lot.notes,
        created_at: ts,
        updated_at: ts,
      });
      const newLotId = Number(ins.id);
      lotIdMap.set(lot.id, newLotId);

      const orderedSizes = lot.sizes.filter((s) => !s.isExtraSize);
      if (orderedSizes.length > 0) {
        must(
          await client.from("order_sizes").insert(
            orderedSizes.map((s) => ({
              lot_id: newLotId,
              size: s.size,
              qty_ordered: s.qtyOrdered,
              sheet_received_snapshot: s.sheetReceivedSnapshot,
              sort_order: s.sortOrder,
            })),
          ),
        );
      }
      await Promise.all([
        autoSaveColor(client, lot.color, lot.colorHex),
        autoSaveModel(client, lot.modelCode, lot.unitPrice),
      ]);
    }

    if (snap.receiving.length > 0) {
      const recRows = snap.receiving.map((r) => ({
        lot_id: r.lotId !== null ? (lotIdMap.get(r.lotId) ?? null) : null,
        order_code: r.orderCode,
        model_code: r.modelCode,
        color: r.color,
        size: r.size,
        qty_received: r.qtyReceived,
        received_date: r.receivedDate,
        notes: r.notes,
        created_at: ts,
      }));
      for (let i = 0; i < recRows.length; i += 200) {
        must(await client.from("receiving_entries").insert(recRows.slice(i, i + 200)));
      }
    }

    return snap.result;
  },

  async clearAllData(): Promise<void> {
    const client = requireClient();
    must(await client.from("receiving_entries").delete().gt("id", 0));
    must(await client.from("order_sizes").delete().gt("id", 0));
    must(await client.from("order_lots").delete().gt("id", 0));
  },

  async exportData(req: ExportRequest): Promise<string> {
    const [allLots, allRec] = await Promise.all([
      supabaseApi.listOrderLots(),
      supabaseApi.listReceivingEntries(null, false),
    ]);
    const lots = req.lotIds
      ? allLots.filter((l) => req.lotIds!.includes(l.id))
      : allLots;
    const entries = req.receivingIds
      ? allRec.filter((e) => req.receivingIds!.includes(e.id))
      : allRec;
    const catalog = buildCatalogSummary(lots);
    return localApi.exportFactoryPayload({
      format: req.format,
      outputPath: req.outputPath,
      lots,
      entries,
      catalog,
    });
  },

  async listSavedColors(): Promise<SavedColorDto[]> {
    const client = requireClient();
    const rows = (must(
      await client.from("saved_colors").select("*").order("name", { ascending: true }),
    ) ?? []) as Array<{ id: number; name: string; hex: string; updated_at: string }>;
    return rows.map((r) => ({
      id: Number(r.id),
      name: r.name,
      hex: r.hex,
      updatedAt: r.updated_at,
    }));
  },

  async upsertSavedColor(input: UpsertSavedColorInput): Promise<SavedColorDto> {
    const client = requireClient();
    const cleanName = input.name.trim();
    if (!cleanName) throw new Error("Tên màu không được để trống");
    const norm = normKey(cleanName);
    const hex = normalizeHexColor(input.hex) || "#9ca3af";
    const ts = nowIso();

    let saved: { id: number; name: string; hex: string; updated_at: string };
    if (input.id) {
      saved = mustSingle(
        await client
          .from("saved_colors")
          .update({ name: cleanName, norm_name: norm, hex, updated_at: ts })
          .eq("id", input.id)
          .select("*")
          .single(),
      );
    } else {
      saved = mustSingle(
        await client
          .from("saved_colors")
          .upsert(
            { name: cleanName, norm_name: norm, hex, updated_at: ts },
            { onConflict: "norm_name" },
          )
          .select("*")
          .single(),
      );
    }

    await client.from("order_lots").update({ color_hex: hex }).ilike("color", cleanName);
    return {
      id: Number(saved.id),
      name: saved.name,
      hex: saved.hex,
      updatedAt: saved.updated_at,
    };
  },

  async deleteSavedColor(id: number): Promise<void> {
    const client = requireClient();
    must(await client.from("saved_colors").delete().eq("id", id));
  },

  async listSavedModels(): Promise<SavedModelDto[]> {
    const client = requireClient();
    const rows = (must(
      await client.from("saved_models").select("*").order("code", { ascending: true }),
    ) ?? []) as Array<{
      id: number;
      code: string;
      display_name: string;
      default_unit_price: number;
      notes: string;
      updated_at: string;
    }>;
    return rows.map((r) => ({
      id: Number(r.id),
      code: r.code,
      displayName: r.display_name ?? "",
      defaultUnitPrice: Number(r.default_unit_price ?? 0),
      notes: r.notes ?? "",
      updatedAt: r.updated_at,
    }));
  },

  async upsertSavedModel(input: UpsertSavedModelInput): Promise<SavedModelDto> {
    const client = requireClient();
    const code = normModel(input.code);
    if (!code) throw new Error("Mã mẫu không được để trống");
    const ts = nowIso();
    const payload = {
      code,
      norm_code: code,
      display_name: input.displayName.trim(),
      default_unit_price: Math.max(0, Math.round(input.defaultUnitPrice ?? 0)),
      notes: input.notes.trim(),
      updated_at: ts,
    };
    const saved = input.id
      ? must(
          await client
            .from("saved_models")
            .update(payload)
            .eq("id", input.id)
            .select("*")
            .single(),
        )
      : must(
          await client
            .from("saved_models")
            .upsert(payload, { onConflict: "norm_code" })
            .select("*")
            .single(),
        );
    return {
      id: Number(saved.id),
      code: saved.code,
      displayName: saved.display_name ?? "",
      defaultUnitPrice: Number(saved.default_unit_price ?? 0),
      notes: saved.notes ?? "",
      updatedAt: saved.updated_at,
    };
  },

  async deleteSavedModel(id: number): Promise<void> {
    const client = requireClient();
    must(await client.from("saved_models").delete().eq("id", id));
  },

  /* ======================== Expenses Module ======================== */

  async listExpenses(): Promise<ExpenseDto[]> {
    const client = requireClient();
    const [expRes, catRes] = await Promise.all([
      client
        .from("expenses")
        .select("*")
        .order("expense_date", { ascending: false })
        .order("id", { ascending: false }),
      client.from("expense_categories").select("expense_type, norm_name, color_hex"),
    ]);

    const colorMap = new Map<string, string>();
    for (const c of (must(catRes) ?? []) as Array<{
      expense_type: string;
      norm_name: string;
      color_hex: string;
    }>) {
      colorMap.set(`${c.expense_type}::${c.norm_name}`, c.color_hex);
    }

    return ((must(expRes) ?? []) as Array<{
      id: number;
      expense_type: string;
      branch: string;
      expense_date: string;
      billing_month: string;
      category: string;
      title: string;
      payer: string;
      payment_method: string;
      reimbursement_status: string;
      reimbursed_at: string;
      amount: number;
      vendor: string;
      notes: string;
      receipt_file: string;
      receipt_name: string;
      recurring_template_id: number | null;
      created_at: string;
      updated_at: string;
    }>).map((r) => ({
      id: Number(r.id),
      expenseType: r.expense_type as ExpenseType,
      branch: r.branch,
      expenseDate: r.expense_date,
      billingMonth: r.billing_month,
      category: r.category,
      categoryColor:
        colorMap.get(`${r.expense_type}::${normKey(r.category)}`) ?? DEFAULT_CAT_COLOR,
      title: r.title,
      payer: r.payer,
      paymentMethod: (r.payment_method || "bank") as ExpensePaymentMethod,
      reimbursementStatus: (r.reimbursement_status || "fund") as ReimbursementStatus,
      reimbursedAt: r.reimbursed_at ?? "",
      amount: Number(r.amount ?? 0),
      vendor: r.vendor ?? "",
      notes: r.notes ?? "",
      receiptFile: r.receipt_file ?? "",
      receiptName: r.receipt_name ?? "",
      recurringTemplateId:
        r.recurring_template_id === null ? null : Number(r.recurring_template_id),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  },

  async getExpenseOptions(): Promise<ExpenseOptionsDto> {
    const client = requireClient();
    const [brRes, catRes, payerRes, budgetRes, recRes, expMonthsRes] = await Promise.all([
      client
        .from("expense_branches")
        .select("*")
        .order("sort_order", { ascending: true })
        .order("id", { ascending: true }),
      client
        .from("expense_categories")
        .select("*")
        .order("updated_at", { ascending: false })
        .order("sort_order", { ascending: true })
        .order("id", { ascending: true }),
      client
        .from("expense_payers")
        .select("*")
        .order("updated_at", { ascending: false })
        .order("is_fund", { ascending: false })
        .order("id", { ascending: true }),
      client
        .from("expense_budgets")
        .select("*")
        .order("expense_type", { ascending: true })
        .order("branch", { ascending: true }),
      client
        .from("recurring_expenses")
        .select("*")
        .order("is_active", { ascending: false })
        .order("day_of_month", { ascending: true })
        .order("id", { ascending: true }),
      client.from("expenses").select("billing_month"),
    ]);

    const branches: ExpenseBranchDto[] = ((must(brRes) ?? []) as Array<{
      id: number;
      name: string;
      sort_order: number;
      setup_completed: boolean;
      created_at: string;
    }>).map((r) => ({
      id: Number(r.id),
      name: r.name,
      sortOrder: Number(r.sort_order ?? 0),
      setupCompleted: Boolean(r.setup_completed),
      createdAt: r.created_at,
    }));

    const categories: ExpenseCategoryDto[] = ((must(catRes) ?? []) as Array<{
      id: number;
      expense_type: string;
      name: string;
      color_hex: string;
      sort_order: number;
      updated_at: string;
    }>).map((r) => ({
      id: Number(r.id),
      expenseType: r.expense_type as ExpenseType,
      name: r.name,
      colorHex: r.color_hex,
      sortOrder: Number(r.sort_order ?? 0),
      updatedAt: r.updated_at,
    }));

    const colorMap = new Map<string, string>();
    for (const c of categories) {
      colorMap.set(`${c.expenseType}::${normKey(c.name)}`, c.colorHex);
    }

    const payers: ExpensePayerDto[] = ((must(payerRes) ?? []) as Array<{
      id: number;
      name: string;
      is_fund: boolean;
      updated_at: string;
    }>).map((r) => ({
      id: Number(r.id),
      name: r.name,
      isFund: Boolean(r.is_fund),
      updatedAt: r.updated_at,
    }));

    const budgets: ExpenseBudgetDto[] = ((must(budgetRes) ?? []) as Array<{
      id: number;
      expense_type: string;
      branch: string;
      period_key: string;
      category: string;
      budget_amount: number;
      updated_at: string;
    }>).map((r) => ({
      id: Number(r.id),
      expenseType: r.expense_type as ExpenseType,
      branch: r.branch,
      periodKey: r.period_key,
      category: r.category ?? "",
      budgetAmount: Number(r.budget_amount ?? 0),
      updatedAt: r.updated_at,
    }));

    const recurringTemplates: RecurringExpenseDto[] = ((must(recRes) ?? []) as Array<{
      id: number;
      branch: string;
      category: string;
      title: string;
      payer: string;
      payment_method: string;
      reimbursement_status: string;
      amount: number;
      day_of_month: number;
      vendor: string;
      notes: string;
      is_active: boolean;
      updated_at: string;
    }>).map((r) => ({
      id: Number(r.id),
      branch: r.branch,
      category: r.category,
      categoryColor: colorMap.get(`monthly::${normKey(r.category)}`) ?? DEFAULT_CAT_COLOR,
      title: r.title,
      payer: r.payer,
      paymentMethod: (r.payment_method || "bank") as ExpensePaymentMethod,
      reimbursementStatus: (r.reimbursement_status || "fund") as ReimbursementStatus,
      amount: Number(r.amount ?? 0),
      dayOfMonth: Number(r.day_of_month ?? 5),
      vendor: r.vendor ?? "",
      notes: r.notes ?? "",
      isActive: Boolean(r.is_active),
      updatedAt: r.updated_at,
    }));

    const monthSet = new Set<string>([todayIso().slice(0, 7)]);
    for (const r of (must(expMonthsRes) ?? []) as Array<{ billing_month: string }>) {
      if (r.billing_month?.trim()) monthSet.add(r.billing_month.trim());
    }
    for (const b of budgets) {
      if (b.expenseType === "monthly" && b.periodKey && b.periodKey !== "default") {
        monthSet.add(b.periodKey);
      }
    }

    return {
      branches,
      categories,
      payers,
      budgets,
      recurringTemplates,
      months: Array.from(monthSet).sort((a, b) => b.localeCompare(a)),
    };
  },

  async createExpense(input: CreateExpenseInput): Promise<number> {
    const client = requireClient();
    const billingMonth =
      input.billingMonth?.trim() || input.expenseDate.trim().slice(0, 7);
    const ts = nowIso();
    const reimbursedAt = input.reimbursementStatus === "reimbursed" ? todayIso() : "";

    const inserted = mustSingle(
      await client
        .from("expenses")
        .insert({
          expense_type: input.expenseType,
          branch: input.branch.trim(),
          expense_date: input.expenseDate.trim(),
          billing_month: billingMonth,
          category: input.category.trim(),
          title: input.title.trim(),
          payer: input.payer.trim(),
          payment_method: input.paymentMethod,
          reimbursement_status: input.reimbursementStatus,
          reimbursed_at: reimbursedAt,
          amount: Math.max(0, Math.round(input.amount)),
          vendor: input.vendor.trim(),
          notes: input.notes.trim(),
          receipt_file: input.receiptFile.trim(),
          receipt_name: input.receiptName.trim(),
          recurring_template_id: input.recurringTemplateId ?? null,
          created_at: ts,
          updated_at: ts,
        })
        .select("id")
        .single(),
    );

    await Promise.all([
      touchOrInsertBranch(client, input.branch),
      touchOrInsertCategory(client, input.expenseType, input.category),
      touchOrInsertPayer(client, input.payer, input.reimbursementStatus),
    ]);

    return Number(inserted.id);
  },

  async updateExpense(input: UpdateExpenseInput): Promise<void> {
    const client = requireClient();
    const prev = must(
      await client
        .from("expenses")
        .select("reimbursement_status, reimbursed_at, receipt_file")
        .eq("id", input.id)
        .single(),
    ) as { reimbursement_status: string; reimbursed_at: string; receipt_file: string };

    const reimbursedAt =
      input.reimbursementStatus === "reimbursed"
        ? prev.reimbursement_status === "reimbursed" && prev.reimbursed_at
          ? prev.reimbursed_at
          : todayIso()
        : "";
    const billingMonth =
      input.billingMonth?.trim() || input.expenseDate.trim().slice(0, 7);
    const nextReceipt = input.receiptFile.trim();

    must(
      await client
        .from("expenses")
        .update({
          expense_type: input.expenseType,
          branch: input.branch.trim(),
          expense_date: input.expenseDate.trim(),
          billing_month: billingMonth,
          category: input.category.trim(),
          title: input.title.trim(),
          payer: input.payer.trim(),
          payment_method: input.paymentMethod,
          reimbursement_status: input.reimbursementStatus,
          reimbursed_at: reimbursedAt,
          amount: Math.max(0, Math.round(input.amount)),
          vendor: input.vendor.trim(),
          notes: input.notes.trim(),
          receipt_file: nextReceipt,
          receipt_name: input.receiptName.trim(),
          updated_at: nowIso(),
        })
        .eq("id", input.id),
    );

    if (prev.receipt_file && prev.receipt_file !== nextReceipt) {
      await removeCloudReceiptIfUnused(client, prev.receipt_file);
    }

    await Promise.all([
      touchOrInsertBranch(client, input.branch),
      touchOrInsertCategory(client, input.expenseType, input.category),
      touchOrInsertPayer(client, input.payer, input.reimbursementStatus),
    ]);
  },

  async deleteExpense(id: number): Promise<void> {
    const client = requireClient();
    const prev = await client
      .from("expenses")
      .select("receipt_file")
      .eq("id", id)
      .maybeSingle();
    must(await client.from("expenses").delete().eq("id", id));
    const oldFile = (prev.data as { receipt_file?: string } | null)?.receipt_file ?? "";
    if (oldFile) {
      await removeCloudReceiptIfUnused(client, oldFile);
    }
  },

  async duplicateExpense(id: number): Promise<number> {
    const client = requireClient();
    const src = must(
      await client.from("expenses").select("*").eq("id", id).single(),
    ) as {
      expense_type: ExpenseType;
      branch: string;
      category: string;
      title: string;
      payer: string;
      payment_method: ExpensePaymentMethod;
      reimbursement_status: ReimbursementStatus;
      amount: number;
      vendor: string;
      notes: string;
    };
    const today = todayIso();
    return supabaseApi.createExpense({
      expenseType: src.expense_type,
      branch: src.branch,
      expenseDate: today,
      billingMonth: today.slice(0, 7),
      category: src.category,
      title: src.title,
      payer: src.payer,
      paymentMethod: src.payment_method,
      reimbursementStatus:
        src.reimbursement_status === "reimbursed" ? "pending" : src.reimbursement_status,
      amount: Number(src.amount ?? 0),
      vendor: src.vendor ?? "",
      notes: src.notes ?? "",
      receiptFile: "",
      receiptName: "",
      recurringTemplateId: null,
    });
  },

  async setExpenseReimbursement(id: number, status: ReimbursementStatus): Promise<void> {
    const client = requireClient();
    must(
      await client
        .from("expenses")
        .update({
          reimbursement_status: status,
          reimbursed_at: status === "reimbursed" ? todayIso() : "",
          updated_at: nowIso(),
        })
        .eq("id", id),
    );
  },

  async reimbursePayerBatch(params: {
    payer: string;
    expenseType?: string | null;
    branch?: string | null;
    billingMonth?: string | null;
  }): Promise<number> {
    const client = requireClient();
    let q = client
      .from("expenses")
      .select("id, payer")
      .eq("reimbursement_status", "pending");
    if (params.expenseType && params.expenseType !== "all") {
      q = q.eq("expense_type", params.expenseType);
    }
    if (params.branch && params.branch !== "all") {
      q = q.eq("branch", params.branch);
    }
    if (params.billingMonth && params.billingMonth !== "all") {
      q = q.eq("billing_month", params.billingMonth);
    }
    const candidates = (must(await q) ?? []) as Array<{ id: number; payer: string }>;
    const target = normKey(params.payer);
    const ids = candidates.filter((c) => normKey(c.payer) === target).map((c) => Number(c.id));
    if (ids.length === 0) return 0;

    must(
      await client
        .from("expenses")
        .update({
          reimbursement_status: "reimbursed",
          reimbursed_at: todayIso(),
          updated_at: nowIso(),
        })
        .in("id", ids),
    );
    return ids.length;
  },

  async upsertExpenseBranch(input: UpsertBranchInput): Promise<ExpenseBranchDto> {
    const client = requireClient();
    const name = input.name.trim();
    if (!name) throw new Error("Tên chi nhánh không được trống");
    const norm = normKey(name);

    let saved: {
      id: number;
      name: string;
      sort_order: number;
      setup_completed: boolean;
      created_at: string;
    };

    if (input.id) {
      const old = mustSingle(
        await client.from("expense_branches").select("name").eq("id", input.id).single(),
      ) as { name: string };
      saved = mustSingle(
        await client
          .from("expense_branches")
          .update({ name, norm_name: norm })
          .eq("id", input.id)
          .select("*")
          .single(),
      );
      if (old.name !== name) {
        const ts = nowIso();
        await Promise.all([
          client.from("expenses").update({ branch: name, updated_at: ts }).eq("branch", old.name),
          client
            .from("recurring_expenses")
            .update({ branch: name, updated_at: ts })
            .eq("branch", old.name),
          client
            .from("expense_budgets")
            .update({ branch: name, updated_at: ts })
            .eq("branch", old.name),
        ]);
      }
    } else {
      const maxRes = await client
        .from("expense_branches")
        .select("sort_order")
        .order("sort_order", { ascending: false })
        .limit(1);
      const maxOrder = Number(maxRes.data?.[0]?.sort_order ?? 0);
      saved = mustSingle(
        await client
          .from("expense_branches")
          .insert({
            name,
            norm_name: norm,
            sort_order: maxOrder + 1,
            setup_completed: false,
          })
          .select("*")
          .single(),
      );
    }

    return {
      id: Number(saved.id),
      name: saved.name,
      sortOrder: Number(saved.sort_order ?? 0),
      setupCompleted: Boolean(saved.setup_completed),
      createdAt: saved.created_at,
    };
  },

  async deleteExpenseBranch(id: number): Promise<void> {
    const client = requireClient();
    const allBr = must(await client.from("expense_branches").select("id, name")) as Array<{
      id: number;
      name: string;
    }>;
    if (allBr.length <= 1) throw new Error("Cần giữ lại ít nhất 1 chi nhánh");
    const target = allBr.find((b) => Number(b.id) === id);
    if (!target) throw new Error("Không tìm thấy chi nhánh");

    const [expCnt, recCnt] = await Promise.all([
      client.from("expenses").select("id", { count: "exact", head: true }).eq("branch", target.name),
      client
        .from("recurring_expenses")
        .select("id", { count: "exact", head: true })
        .eq("branch", target.name),
    ]);
    const used = (expCnt.count ?? 0) + (recCnt.count ?? 0);
    if (used > 0) {
      throw new Error(
        `Không thể xóa chi nhánh '${target.name}' vì đang có ${used} khoản chi hoặc mẫu cố định sử dụng`,
      );
    }
    await client.from("expense_budgets").delete().eq("branch", target.name);
    must(await client.from("expense_branches").delete().eq("id", id));
  },

  async setBranchSetupCompleted(id: number, completed: boolean): Promise<ExpenseBranchDto> {
    const client = requireClient();
    const saved = must(
      await client
        .from("expense_branches")
        .update({ setup_completed: completed })
        .eq("id", id)
        .select("*")
        .single(),
    );
    return {
      id: Number(saved.id),
      name: saved.name,
      sortOrder: Number(saved.sort_order ?? 0),
      setupCompleted: Boolean(saved.setup_completed),
      createdAt: saved.created_at,
    };
  },

  async upsertExpenseCategory(input: UpsertExpenseCategoryInput): Promise<ExpenseCategoryDto> {
    const client = requireClient();
    const name = input.name.trim();
    if (!name) throw new Error("Tên hạng mục không được trống");
    const norm = normKey(name);
    const hex = normalizeHexColor(input.colorHex) || "#5c6234";
    const ts = nowIso();

    let saved: {
      id: number;
      expense_type: string;
      name: string;
      color_hex: string;
      sort_order: number;
      updated_at: string;
    };

    if (input.id) {
      const old = mustSingle(
        await client
          .from("expense_categories")
          .select("expense_type, name")
          .eq("id", input.id)
          .single(),
      ) as { expense_type: string; name: string };
      saved = mustSingle(
        await client
          .from("expense_categories")
          .update({
            expense_type: input.expenseType,
            name,
            norm_name: norm,
            color_hex: hex,
            updated_at: ts,
          })
          .eq("id", input.id)
          .select("*")
          .single(),
      );
      if (old.name !== name && old.expense_type === input.expenseType) {
        await Promise.all([
          client
            .from("expenses")
            .update({ category: name, updated_at: ts })
            .eq("expense_type", input.expenseType)
            .eq("category", old.name),
          input.expenseType === "monthly"
            ? client
                .from("recurring_expenses")
                .update({ category: name, updated_at: ts })
                .eq("category", old.name)
            : Promise.resolve(),
          client
            .from("expense_budgets")
            .update({ category: name, updated_at: ts })
            .eq("expense_type", input.expenseType)
            .eq("category", old.name),
        ]);
      }
    } else {
      const maxRes = await client
        .from("expense_categories")
        .select("sort_order")
        .eq("expense_type", input.expenseType)
        .order("sort_order", { ascending: false })
        .limit(1);
      const maxOrder = Number(maxRes.data?.[0]?.sort_order ?? 0);
      saved = mustSingle(
        await client
          .from("expense_categories")
          .upsert(
            {
              expense_type: input.expenseType,
              name,
              norm_name: norm,
              color_hex: hex,
              sort_order: maxOrder + 1,
              updated_at: ts,
            },
            { onConflict: "expense_type,norm_name" },
          )
          .select("*")
          .single(),
      );
    }

    return {
      id: Number(saved.id),
      expenseType: saved.expense_type as ExpenseType,
      name: saved.name,
      colorHex: saved.color_hex,
      sortOrder: Number(saved.sort_order ?? 0),
      updatedAt: saved.updated_at,
    };
  },

  async deleteExpenseCategory(id: number): Promise<void> {
    const client = requireClient();
    must(await client.from("expense_categories").delete().eq("id", id));
  },

  async upsertExpensePayer(input: UpsertExpensePayerInput): Promise<ExpensePayerDto> {
    const client = requireClient();
    const name = input.name.trim();
    if (!name) throw new Error("Tên người chi không được trống");
    const norm = normKey(name);
    const ts = nowIso();

    let saved: { id: number; name: string; is_fund: boolean; updated_at: string };
    if (input.id) {
      const old = mustSingle(
        await client.from("expense_payers").select("name").eq("id", input.id).single(),
      ) as { name: string };
      saved = mustSingle(
        await client
          .from("expense_payers")
          .update({ name, norm_name: norm, is_fund: input.isFund, updated_at: ts })
          .eq("id", input.id)
          .select("*")
          .single(),
      );
      if (old.name !== name) {
        await Promise.all([
          client.from("expenses").update({ payer: name, updated_at: ts }).eq("payer", old.name),
          client
            .from("recurring_expenses")
            .update({ payer: name, updated_at: ts })
            .eq("payer", old.name),
        ]);
      }
    } else {
      saved = mustSingle(
        await client
          .from("expense_payers")
          .upsert(
            { name, norm_name: norm, is_fund: input.isFund, updated_at: ts },
            { onConflict: "norm_name" },
          )
          .select("*")
          .single(),
      );
    }

    return {
      id: Number(saved.id),
      name: saved.name,
      isFund: Boolean(saved.is_fund),
      updatedAt: saved.updated_at,
    };
  },

  async deleteExpensePayer(id: number): Promise<void> {
    const client = requireClient();
    must(await client.from("expense_payers").delete().eq("id", id));
  },

  async upsertExpenseBudget(input: UpsertExpenseBudgetInput): Promise<ExpenseBudgetDto> {
    const client = requireClient();
    const periodKey =
      input.expenseType === "setup" ? "all" : input.periodKey.trim() || "default";
    const saved = must(
      await client
        .from("expense_budgets")
        .upsert(
          {
            expense_type: input.expenseType,
            branch: input.branch.trim(),
            period_key: periodKey,
            category: input.category.trim(),
            budget_amount: Math.max(0, Math.round(input.budgetAmount)),
            updated_at: nowIso(),
          },
          { onConflict: "expense_type,branch,period_key,category" },
        )
        .select("*")
        .single(),
    );
    return {
      id: Number(saved.id),
      expenseType: saved.expense_type as ExpenseType,
      branch: saved.branch,
      periodKey: saved.period_key,
      category: saved.category ?? "",
      budgetAmount: Number(saved.budget_amount ?? 0),
      updatedAt: saved.updated_at,
    };
  },

  async deleteExpenseBudget(id: number): Promise<void> {
    const client = requireClient();
    must(await client.from("expense_budgets").delete().eq("id", id));
  },

  async upsertRecurringExpense(input: UpsertRecurringExpenseInput): Promise<RecurringExpenseDto> {
    const client = requireClient();
    const ts = nowIso();
    const payload = {
      branch: input.branch.trim(),
      category: input.category.trim(),
      title: input.title.trim(),
      payer: input.payer.trim(),
      payment_method: input.paymentMethod,
      reimbursement_status: input.reimbursementStatus,
      amount: Math.max(0, Math.round(input.amount)),
      day_of_month: Math.min(31, Math.max(1, Math.round(input.dayOfMonth))),
      vendor: input.vendor.trim(),
      notes: input.notes.trim(),
      is_active: input.isActive,
      updated_at: ts,
    };

    const saved = input.id
      ? must(
          await client
            .from("recurring_expenses")
            .update(payload)
            .eq("id", input.id)
            .select("*")
            .single(),
        )
      : must(
          await client.from("recurring_expenses").insert(payload).select("*").single(),
        );

    await Promise.all([
      touchOrInsertBranch(client, input.branch),
      touchOrInsertCategory(client, "monthly", input.category),
      touchOrInsertPayer(client, input.payer, input.reimbursementStatus),
    ]);

    return {
      id: Number(saved.id),
      branch: saved.branch,
      category: saved.category,
      categoryColor: DEFAULT_CAT_COLOR,
      title: saved.title,
      payer: saved.payer,
      paymentMethod: saved.payment_method as ExpensePaymentMethod,
      reimbursementStatus: saved.reimbursement_status as ReimbursementStatus,
      amount: Number(saved.amount ?? 0),
      dayOfMonth: Number(saved.day_of_month ?? 5),
      vendor: saved.vendor ?? "",
      notes: saved.notes ?? "",
      isActive: Boolean(saved.is_active),
      updatedAt: saved.updated_at,
    };
  },

  async deleteRecurringExpense(id: number): Promise<void> {
    const client = requireClient();
    must(await client.from("recurring_expenses").delete().eq("id", id));
  },

  async generateRecurringExpenses(
    billingMonth: string,
    branch: string | null,
  ): Promise<GenerateRecurringResultDto> {
    const client = requireClient();
    let tplQ = client
      .from("recurring_expenses")
      .select("*")
      .eq("is_active", true)
      .order("day_of_month", { ascending: true });
    if (branch && branch !== "all") tplQ = tplQ.eq("branch", branch);

    const [tplRes, existingRes] = await Promise.all([
      tplQ,
      client
        .from("expenses")
        .select("recurring_template_id")
        .eq("billing_month", billingMonth)
        .not("recurring_template_id", "is", null),
    ]);

    const existingIds = new Set<number>(
      ((must(existingRes) ?? []) as Array<{ recurring_template_id: number }>).map((r) =>
        Number(r.recurring_template_id),
      ),
    );

    const templates = (must(tplRes) ?? []) as Array<{
      id: number;
      branch: string;
      category: string;
      title: string;
      payer: string;
      payment_method: string;
      reimbursement_status: string;
      amount: number;
      day_of_month: number;
      vendor: string;
      notes: string;
    }>;

    const toInsert: Array<Record<string, unknown>> = [];
    let skippedCount = 0;
    const ts = nowIso();

    for (const t of templates) {
      if (existingIds.has(Number(t.id))) {
        skippedCount += 1;
        continue;
      }
      toInsert.push({
        expense_type: "monthly",
        branch: t.branch,
        expense_date: clampDateForMonth(billingMonth, Number(t.day_of_month ?? 5)),
        billing_month: billingMonth,
        category: t.category,
        title: t.title,
        payer: t.payer,
        payment_method: t.payment_method,
        reimbursement_status:
          t.reimbursement_status === "reimbursed" ? "pending" : t.reimbursement_status,
        reimbursed_at: "",
        amount: Number(t.amount ?? 0),
        vendor: t.vendor ?? "",
        notes: t.notes ?? "",
        receipt_file: "",
        receipt_name: "",
        recurring_template_id: Number(t.id),
        created_at: ts,
        updated_at: ts,
      });
    }

    if (toInsert.length === 0) {
      return { createdCount: 0, skippedCount, createdIds: [] };
    }

    const inserted = (must(
      await client.from("expenses").insert(toInsert).select("id"),
    ) ?? []) as Array<{ id: number }>;

    return {
      createdCount: inserted.length,
      skippedCount,
      createdIds: inserted.map((r) => Number(r.id)),
    };
  },

  /* ======================== Cloud Storage Receipts ======================== */

  async saveExpenseReceipt(sourcePath: string): Promise<ReceiptInfoDto> {
    const client = requireClient();
    const local = await localApi.readLocalFileForUpload(sourcePath);
    const bytes = base64ToUint8Array(local.base64);
    const rand = Math.random().toString(36).slice(2, 8);
    const fileName = `rcpt_${Date.now()}_${rand}.${local.ext}`;

    const { error } = await client.storage.from(RECEIPTS_BUCKET).upload(fileName, bytes, {
      contentType: local.mimeType,
      upsert: false,
    });
    if (error) throw new Error(`Lỗi tải hóa đơn lên Cloud: ${error.message}`);

    const previewable = PREVIEWABLE_EXTS.has(local.ext.toLowerCase());
    return {
      fileName,
      originalName: local.originalName,
      fullPath: "",
      exists: true,
      sizeBytes: local.sizeBytes,
      mimeType: local.mimeType,
      previewDataUrl: previewable
        ? `data:${local.mimeType};base64,${local.base64}`
        : null,
    };
  },

  async readExpenseReceipt(fileName: string, originalName: string): Promise<ReceiptInfoDto> {
    const client = requireClient();
    const ext = extOf(fileName);
    const mimeType = mimeOfExt(ext);
    const { data, error } = await client.storage
      .from(RECEIPTS_BUCKET)
      .createSignedUrl(fileName, 3600);

    if (error || !data?.signedUrl) {
      return {
        fileName,
        originalName: originalName || fileName,
        fullPath: "",
        exists: false,
        sizeBytes: 0,
        mimeType,
        previewDataUrl: null,
      };
    }

    const previewable = PREVIEWABLE_EXTS.has(ext);
    return {
      fileName,
      originalName: originalName || fileName,
      fullPath: data.signedUrl,
      exists: true,
      sizeBytes: 0,
      mimeType,
      previewDataUrl: previewable ? data.signedUrl : null,
    };
  },

  async deleteOrphanReceipt(fileName: string): Promise<void> {
    const client = requireClient();
    await removeCloudReceiptIfUnused(client, fileName);
  },

  async openExpenseReceipt(fileName: string): Promise<void> {
    await ensureCachedCloudReceipt(fileName);
    await localApi.openCachedReceipt(fileName);
  },

  async revealExpenseReceipt(fileName: string): Promise<void> {
    const cachedPath = await ensureCachedCloudReceipt(fileName);
    await localApi.revealInFinder(cachedPath);
  },

  async exportExpensesData(req: ExportExpensesRequest): Promise<string> {
    const all = await supabaseApi.listExpenses();
    const expenses = req.expenseIds
      ? all.filter((e) => req.expenseIds!.includes(e.id))
      : all;
    return localApi.exportExpensesPayload({
      format: req.format,
      outputPath: req.outputPath,
      expenses,
      scopeLabel: req.scopeLabel ?? null,
    });
  },
};

/* ======================== 1-Click Local SQLite -> Cloud Migration ======================== */

export async function migrateLocalSqliteToSupabase(
  onProgress?: (label: string) => void,
): Promise<CloudMigrationResultDto> {
  const client = requireClient();

  onProgress?.("Đang đọc dữ liệu từ SQLite cục bộ...");
  const [lots, receiving, savedColors, savedModels, expenses, expOpts] = await Promise.all([
    localApi.listOrderLots(),
    localApi.listReceivingEntries(null, false),
    localApi.listSavedColors(),
    localApi.listSavedModels(),
    localApi.listExpenses(),
    localApi.getExpenseOptions(),
  ]);

  onProgress?.("Đang đồng bộ danh mục màu, mẫu, chi nhánh & hạng mục...");
  for (const c of savedColors) {
    await client.from("saved_colors").upsert(
      { name: c.name, norm_name: normKey(c.name), hex: c.hex, updated_at: nowIso() },
      { onConflict: "norm_name" },
    );
  }
  for (const m of savedModels) {
    await client.from("saved_models").upsert(
      {
        code: m.code,
        norm_code: normModel(m.code),
        display_name: m.displayName,
        default_unit_price: m.defaultUnitPrice,
        notes: m.notes,
        updated_at: nowIso(),
      },
      { onConflict: "norm_code" },
    );
  }
  for (const b of expOpts.branches) {
    await client.from("expense_branches").upsert(
      {
        name: b.name,
        norm_name: normKey(b.name),
        sort_order: b.sortOrder,
        setup_completed: b.setupCompleted,
      },
      { onConflict: "norm_name" },
    );
  }
  for (const cat of expOpts.categories) {
    await client.from("expense_categories").upsert(
      {
        expense_type: cat.expenseType,
        name: cat.name,
        norm_name: normKey(cat.name),
        color_hex: cat.colorHex,
        sort_order: cat.sortOrder,
        updated_at: nowIso(),
      },
      { onConflict: "expense_type,norm_name" },
    );
  }
  for (const p of expOpts.payers) {
    await client.from("expense_payers").upsert(
      { name: p.name, norm_name: normKey(p.name), is_fund: p.isFund, updated_at: nowIso() },
      { onConflict: "norm_name" },
    );
  }
  for (const b of expOpts.budgets) {
    await client.from("expense_budgets").upsert(
      {
        expense_type: b.expenseType,
        branch: b.branch,
        period_key: b.periodKey,
        category: b.category,
        budget_amount: b.budgetAmount,
        updated_at: nowIso(),
      },
      { onConflict: "expense_type,branch,period_key,category" },
    );
  }

  // Migrate Factory Order Lots + Sizes
  onProgress?.(`Đang tải lên ${lots.length} lô đặt hàng...`);
  const lotIdMap = new Map<number, number>();
  for (const lot of lots) {
    const ins = await insertLotRowWithFallback(client, {
      order_code: lot.orderCode,
      order_date: lot.orderDate,
      due_date: lot.dueDate ?? "",
      model_code: lot.modelCode,
      color: lot.color,
      color_hex: lot.colorHex,
      is_done: lot.isDone,
      payment_status: lot.paymentStatus,
      unit_price: lot.unitPrice,
      subtotal_amount: lot.subtotalAmount,
      vat_rate: lot.vatRate,
      total_amount: lot.totalAmount,
      paid_amount: lot.paidAmount,
      notes: lot.notes,
    });
    const newId = Number(ins.id);
    lotIdMap.set(lot.id, newId);

    const orderedSizes = lot.sizes.filter((s) => !s.isExtraSize);
    if (orderedSizes.length > 0) {
      must(
        await client.from("order_sizes").insert(
          orderedSizes.map((s) => ({
            lot_id: newId,
            size: s.size,
            qty_ordered: s.qtyOrdered,
            sheet_received_snapshot: s.sheetReceivedSnapshot,
            sort_order: s.sortOrder,
          })),
        ),
      );
    }
  }

  onProgress?.(`Đang tải lên ${receiving.length} phiếu nhập hàng...`);
  if (receiving.length > 0) {
    const recRows = receiving.map((r) => {
      const parsedCreated = r.createdAt ? new Date(r.createdAt) : null;
      return {
        lot_id: r.lotId !== null ? (lotIdMap.get(r.lotId) ?? null) : null,
        order_code: r.orderCode,
        model_code: r.modelCode,
        color: r.color,
        size: r.size,
        qty_received: r.qtyReceived,
        received_date: r.receivedDate,
        notes: r.notes,
        ...(parsedCreated && !Number.isNaN(parsedCreated.getTime())
          ? { created_at: parsedCreated.toISOString() }
          : {}),
      };
    });
    for (let i = 0; i < recRows.length; i += 200) {
      must(await client.from("receiving_entries").insert(recRows.slice(i, i + 200)));
    }
  }

  // Migrate Recurring Templates
  const tplIdMap = new Map<number, number>();
  for (const tpl of expOpts.recurringTemplates) {
    const ins = mustSingle(
      await client
        .from("recurring_expenses")
        .insert({
          branch: tpl.branch,
          category: tpl.category,
          title: tpl.title,
          payer: tpl.payer,
          payment_method: tpl.paymentMethod,
          reimbursement_status: tpl.reimbursementStatus,
          amount: tpl.amount,
          day_of_month: tpl.dayOfMonth,
          vendor: tpl.vendor,
          notes: tpl.notes,
          is_active: tpl.isActive,
        })
        .select("id")
        .single(),
    );
    tplIdMap.set(tpl.id, Number(ins.id));
  }

  // Migrate Expenses + Receipt Files
  onProgress?.(`Đang tải lên ${expenses.length} khoản chi & ảnh hóa đơn...`);
  let receiptsUploaded = 0;
  const uploadedFiles = new Set<string>();

  for (const exp of expenses) {
    let cloudReceiptFile = "";
    let cloudReceiptName = "";
    if (exp.receiptFile) {
      if (uploadedFiles.has(exp.receiptFile)) {
        cloudReceiptFile = exp.receiptFile;
        cloudReceiptName = exp.receiptName;
      } else {
        try {
          const localFile = await localApi.readLocalReceiptForMigration(exp.receiptFile);
          const bytes = base64ToUint8Array(localFile.base64);
          const { error } = await client.storage
            .from(RECEIPTS_BUCKET)
            .upload(exp.receiptFile, bytes, {
              contentType: localFile.mimeType,
              upsert: true,
            });
          if (!error) {
            cloudReceiptFile = exp.receiptFile;
            cloudReceiptName = exp.receiptName || localFile.originalName;
            uploadedFiles.add(exp.receiptFile);
            receiptsUploaded += 1;
          }
        } catch {
          // Keep migrating the expense even if an old local receipt file was missing on disk
        }
      }
    }

    must(
      await client.from("expenses").insert({
        expense_type: exp.expenseType,
        branch: exp.branch,
        expense_date: exp.expenseDate,
        billing_month: exp.billingMonth,
        category: exp.category,
        title: exp.title,
        payer: exp.payer,
        payment_method: exp.paymentMethod,
        reimbursement_status: exp.reimbursementStatus,
        reimbursed_at: exp.reimbursedAt,
        amount: exp.amount,
        vendor: exp.vendor,
        notes: exp.notes,
        receipt_file: cloudReceiptFile,
        receipt_name: cloudReceiptName,
        recurring_template_id:
          exp.recurringTemplateId !== null
            ? (tplIdMap.get(exp.recurringTemplateId) ?? null)
            : null,
      }),
    );
  }

  return {
    lotsMigrated: lots.length,
    receivingMigrated: receiving.length,
    expensesMigrated: expenses.length,
    receiptsUploaded,
  };
}
