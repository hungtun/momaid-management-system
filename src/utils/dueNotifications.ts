import type { OrderLotDto } from "../types";
import { dueDateStatus, todayIso } from "./format";

export interface DueNotificationPrefs {
  enabled: boolean;
  nativeMacOs: boolean;
  remindBeforeDays: 0 | 1 | 2 | 3;
}

export interface DueAlertsSummary {
  overdue: OrderLotDto[];
  dueToday: OrderLotDto[];
  dueSoon: OrderLotDto[];
  urgentCount: number;
  totalCount: number;
}

const PREFS_KEY = "momaid-due-notif-prefs-v1";
const SENT_KEY = "momaid-due-notif-sent-v1";

const DEFAULT_PREFS: DueNotificationPrefs = {
  enabled: true,
  nativeMacOs: true,
  remindBeforeDays: 1,
};

export function getDueNotifPrefs(): DueNotificationPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<DueNotificationPrefs>;
    const remind = parsed.remindBeforeDays;
    return {
      enabled: parsed.enabled !== false,
      nativeMacOs: parsed.nativeMacOs !== false,
      remindBeforeDays:
        remind === 0 || remind === 1 || remind === 2 || remind === 3 ? remind : 1,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function saveDueNotifPrefs(prefs: DueNotificationPrefs): void {
  localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
}

export function computeDueAlerts(
  lots: OrderLotDto[],
  remindBeforeDays: number,
  today = todayIso(),
): DueAlertsSummary {
  const overdue: OrderLotDto[] = [];
  const dueToday: OrderLotDto[] = [];
  const dueSoon: OrderLotDto[] = [];

  for (const lot of lots) {
    const st = dueDateStatus(lot, remindBeforeDays, today);
    if (!st || st.kind === "completed" || st.kind === "upcoming") continue;
    if (st.kind === "overdue") overdue.push(lot);
    else if (st.kind === "today") dueToday.push(lot);
    else if (st.kind === "soon") dueSoon.push(lot);
  }

  const cmp = (a: OrderLotDto, b: OrderLotDto) =>
    a.dueDate.localeCompare(b.dueDate) || a.orderCode.localeCompare(b.orderCode) || a.id - b.id;

  overdue.sort(cmp);
  dueToday.sort(cmp);
  dueSoon.sort(cmp);

  return {
    overdue,
    dueToday,
    dueSoon,
    urgentCount: overdue.length + dueToday.length,
    totalCount: overdue.length + dueToday.length + dueSoon.length,
  };
}

export function shouldFireDailyDueAlert(today: string, signature: string): boolean {
  if (!signature) return false;
  try {
    const raw = localStorage.getItem(SENT_KEY);
    if (!raw) return true;
    const parsed = JSON.parse(raw) as { date?: string; sig?: string };
    return !(parsed.date === today && parsed.sig === signature);
  } catch {
    return true;
  }
}

export function markDailyDueAlertFired(today: string, signature: string): void {
  localStorage.setItem(SENT_KEY, JSON.stringify({ date: today, sig: signature }));
}
