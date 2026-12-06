import type { OrderLotDto, PaymentStatus } from "../types";

const numFmt = new Intl.NumberFormat("vi-VN");

export function formatNumber(n: number): string {
  return numFmt.format(n);
}

export function formatVnd(n: number): string {
  if (!Number.isFinite(n) || n === 0) return "0₫";
  return `${numFmt.format(Math.round(n))}₫`;
}

export function formatVndCompact(n: number): string {
  if (!Number.isFinite(n) || n === 0) return "0₫";
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1_000_000_000) {
    const val = (abs / 1_000_000_000).toFixed(2).replace(/\.?0+$/, "");
    return `${sign}${val} tỷ`;
  }
  if (abs >= 1_000_000) {
    const val = (abs / 1_000_000).toFixed(2).replace(/\.?0+$/, "");
    return `${sign}${val}tr`;
  }
  if (abs >= 1_000) {
    return `${sign}${numFmt.format(Math.round(abs / 1_000))}k`;
  }
  return `${sign}${numFmt.format(Math.round(abs))}₫`;
}

export const DEFAULT_VAT_RATE = 8;

export function calcVatTotals(
  subtotalInput: number,
  vatRateInput: number = DEFAULT_VAT_RATE,
): { subtotal: number; vatAmount: number; totalAmount: number } {
  const subtotal = Math.max(0, Math.round(Number.isFinite(subtotalInput) ? subtotalInput : 0));
  const rate = Math.min(100, Math.max(0, Math.round(Number.isFinite(vatRateInput) ? vatRateInput : 0)));
  const vatAmount = Math.round((subtotal * rate) / 100);
  return {
    subtotal,
    vatAmount,
    totalAmount: subtotal + vatAmount,
  };
}

export function parseVndInput(raw: string): number {
  const digits = raw.replace(/[^\d]/g, "");
  if (!digits) return 0;
  const val = Number.parseInt(digits, 10);
  return Number.isFinite(val) ? val : 0;
}

export function formatDateVn(iso: string): string {
  if (!iso) return "Chưa có ngày";
  const parts = iso.split("-");
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return iso;
}

export function todayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function parseIsoUtcDay(iso: string): number | null {
  const parts = iso.trim().split("-");
  if (parts.length !== 3) return null;
  const y = Number.parseInt(parts[0], 10);
  const m = Number.parseInt(parts[1], 10);
  const d = Number.parseInt(parts[2], 10);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null;
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return Date.UTC(y, m - 1, d);
}

/** Whole day difference (toIso - fromIso); positive means toIso is in the future. */
export function diffDaysIso(fromIso: string, toIso: string): number | null {
  const a = parseIsoUtcDay(fromIso);
  const b = parseIsoUtcDay(toIso);
  if (a === null || b === null) return null;
  return Math.round((b - a) / 86_400_000);
}

export function formatTimeHmLocal(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

export type DueDateStatusKind = "overdue" | "today" | "soon" | "upcoming" | "completed";

export function dueDateStatus(
  lot: Pick<OrderLotDto, "dueDate" | "isDone" | "totalRemaining" | "hasSizeImbalance">,
  remindBeforeDays = 1,
  today = todayIso(),
): {
  kind: DueDateStatusKind;
  daysDiff: number;
  label: string;
  badgeClass: string;
} | null {
  const due = lot.dueDate.trim();
  if (!due) return null;
  const diff = diffDaysIso(today, due);
  if (diff === null) return null;

  const finished = lot.isDone || (lot.totalRemaining <= 0 && !lot.hasSizeImbalance);
  if (finished) {
    return {
      kind: "completed",
      daysDiff: diff,
      label: "Đã xong",
      badgeClass: "badge badge-slate",
    };
  }
  if (diff < 0) {
    return {
      kind: "overdue",
      daysDiff: diff,
      label: `Trễ ${Math.abs(diff)} ngày`,
      badgeClass: "badge badge-red",
    };
  }
  if (diff === 0) {
    return {
      kind: "today",
      daysDiff: 0,
      label: "Hẹn hôm nay",
      badgeClass: "badge badge-amber",
    };
  }
  if (diff <= remindBeforeDays) {
    return {
      kind: "soon",
      daysDiff: diff,
      label: `Còn ${diff} ngày`,
      badgeClass: "badge badge-amber",
    };
  }
  return {
    kind: "upcoming",
    daysDiff: diff,
    label: `Còn ${diff} ngày`,
    badgeClass: "badge badge-slate",
  };
}

export function paymentLabel(status: PaymentStatus | string): string {
  switch (status) {
    case "paid":
      return "Đã thanh toán";
    case "partial":
      return "Thanh toán 1 phần";
    case "deposited":
      return "Đã cọc";
    default:
      return "Chưa thanh toán";
  }
}

export function paymentShortLabel(status: PaymentStatus | string): string {
  switch (status) {
    case "paid":
      return "Đã TT";
    case "partial":
      return "TT 1 phần";
    case "deposited":
      return "Đã cọc";
    default:
      return "Chưa TT";
  }
}

export function paymentBadgeClass(status: PaymentStatus | string): string {
  switch (status) {
    case "paid":
      return "badge badge-green";
    case "partial":
    case "deposited":
      return "badge badge-amber";
    default:
      return "badge badge-slate";
  }
}

export function lotStatusInfo(lot: OrderLotDto): {
  label: string;
  badgeClass: string;
} {
  if (lot.isDone) {
    return { label: "Đã chốt", badgeClass: "badge badge-green" };
  }
  if (lot.hasSizeImbalance) {
    return { label: "Lệch size", badgeClass: "badge badge-amber" };
  }
  if (lot.totalReceived === 0 && lot.totalOrdered > 0) {
    return { label: "Chưa nhập", badgeClass: "badge badge-slate" };
  }
  if (lot.totalRemaining > 0) {
    return { label: `Thiếu ${formatNumber(lot.totalRemaining)}`, badgeClass: "badge badge-red" };
  }
  if (lot.totalRemaining < 0) {
    return { label: `Dư ${formatNumber(Math.abs(lot.totalRemaining))}`, badgeClass: "badge badge-amber" };
  }
  return { label: "Đủ hàng", badgeClass: "badge badge-green" };
}

const COLOR_SWATCHES: Record<string, string> = {
  đen: "#1e1f22",
  trắng: "#f5f5f5",
  đỏ: "#c82829",
  xám: "#8c929a",
  "xám rêu": "#667067",
  rêu: "#4b5e40",
  navy: "#1c2d4a",
  nâu: "#7a533b",
  vàng: "#e2b23b",
  hồng: "#e58da2",
  blue: "#3b82f6",
  be: "#dfd3be",
  "xanh lá": "#3a8754",
};

const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;

export function normalizeHexColor(raw?: string | null): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  const withHash = trimmed.startsWith("#") ? trimmed : `#${trimmed}`;
  return HEX_COLOR_RE.test(withHash) ? withHash.toLowerCase() : "";
}

export function rgbStringFromHex(hex: string): string {
  const norm = normalizeHexColor(hex);
  if (!norm) return "";
  const r = Number.parseInt(norm.slice(1, 3), 16);
  const g = Number.parseInt(norm.slice(3, 5), 16);
  const b = Number.parseInt(norm.slice(5, 7), 16);
  return `RGB(${r}, ${g}, ${b})`;
}

export function colorSwatchHex(
  color: string,
  colorHex?: string | null,
  savedSwatches?: Record<string, string>,
): string {
  const explicit = normalizeHexColor(colorHex);
  if (explicit) return explicit;
  const textAsHex = normalizeHexColor(color);
  if (textAsHex) return textAsHex;
  const key = color.trim().toLowerCase();
  const remembered = savedSwatches ? normalizeHexColor(savedSwatches[key]) : "";
  if (remembered) return remembered;
  return COLOR_SWATCHES[key] ?? "#9ca3af";
}

export function currentMonthIso(): string {
  return todayIso().slice(0, 7);
}

export function prevMonthIso(ym: string): string {
  const parts = ym.split("-");
  if (parts.length !== 2) return ym;
  const year = Number.parseInt(parts[0], 10);
  const month = Number.parseInt(parts[1], 10);
  if (!Number.isFinite(year) || !Number.isFinite(month)) return ym;
  if (month === 1) return `${year - 1}-12`;
  return `${year}-${String(month - 1).padStart(2, "0")}`;
}

export function formatMonthVn(ym: string): string {
  if (!ym || ym === "all") return "Mọi tháng";
  if (ym === "default") return "Mặc định hàng tháng";
  const parts = ym.split("-");
  if (parts.length === 2) {
    return `Tháng ${Number.parseInt(parts[1], 10)}/${parts[0]}`;
  }
  return ym;
}

export function expenseTypeLabel(t: string): string {
  return t === "setup" ? "Mở chi nhánh" : t === "monthly" ? "Hàng tháng" : t;
}

export function expenseMethodLabel(m: string): string {
  switch (m) {
    case "cash":
      return "Tiền mặt";
    case "card":
      return "Thẻ";
    default:
      return "Chuyển khoản";
  }
}

export function reimbursementLabel(s: string): string {
  switch (s) {
    case "pending":
      return "Chờ hoàn ứng";
    case "reimbursed":
      return "Đã hoàn ứng";
    default:
      return "Quỹ shop";
  }
}

export function reimbursementShortLabel(s: string): string {
  switch (s) {
    case "pending":
      return "Chờ hoàn";
    case "reimbursed":
      return "Đã hoàn";
    default:
      return "Quỹ shop";
  }
}

export function reimbursementBadgeClass(s: string): string {
  switch (s) {
    case "pending":
      return "badge badge-amber";
    case "reimbursed":
      return "badge badge-green";
    default:
      return "badge badge-slate";
  }
}

export function nextMmOrderCode(codes: Iterable<string>): string {
  let maxNum = 0;
  for (const raw of codes) {
    const m = raw.trim().match(/^mm\s*(\d+)$/i);
    if (!m) continue;
    const n = Number.parseInt(m[1], 10);
    if (Number.isFinite(n) && n > maxNum) maxNum = n;
  }
  return `mm${maxNum + 1}`;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
