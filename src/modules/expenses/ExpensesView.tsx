import { useEffect, useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  Archive,
  ArrowLeft,
  ArrowUpDown,
  BarChart3,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  Paperclip,
  Plus,
  Repeat,
  RotateCcw,
  Search,
  Settings2,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { api } from "../../api";
import {
  LiquidSegmented,
  SpecularButton,
  type SegmentedOption,
} from "../../components/LiquidPrimitives";
import { LiquidSelect, type LiquidSelectOption } from "../../components/LiquidSelect";
import type {
  ExpenseBranchDto,
  ExpenseDto,
  ExpenseOptionsDto,
  ExpenseType,
} from "../../types";
import {
  currentMonthIso,
  formatDateVn,
  formatMonthVn,
  formatNumber,
  formatVnd,
  formatVndCompact,
  prevMonthIso,
  reimbursementBadgeClass,
  reimbursementShortLabel,
} from "../../utils/format";

type ExpenseSortMode =
  | "date_desc"
  | "date_asc"
  | "amount_desc"
  | "amount_asc"
  | "category_asc";

interface ExpensesViewProps {
  branch: ExpenseBranchDto;
  mode: ExpenseType;
  onModeChange: (next: ExpenseType) => void;
  onToggleSetupCompleted: (branch: ExpenseBranchDto, completed: boolean) => Promise<void>;
  expenses: ExpenseDto[];
  options: ExpenseOptionsDto;
  selectedExpenseId: number | null;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  onSelectExpense: (expense: ExpenseDto) => void;
  onOpenCreate: (defaults: {
    type: ExpenseType;
    branch: string;
    month: string;
  }) => void;
  onEditExpense: (expense: ExpenseDto) => void;
  onDuplicateExpense: (expense: ExpenseDto) => Promise<void>;
  onOpenRecurring: (defaults: { branch: string; month: string }) => void;
  onOpenSettings: (defaults: {
    tab?: "budgets" | "categories" | "payers" | "branches";
    type: ExpenseType;
    branch: string;
    month: string;
  }) => void;
  onFilterSnapshotChange: (ids: number[], scopeLabel: string) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}

const REIMB_FILTER_OPTIONS: LiquidSelectOption[] = [
  { value: "all", label: "Mọi hoàn ứng" },
  { value: "pending", label: "Chờ hoàn ứng" },
  { value: "reimbursed", label: "Đã hoàn ứng" },
  { value: "fund", label: "Quỹ shop" },
];

const SORT_OPTIONS: LiquidSelectOption<ExpenseSortMode>[] = [
  { value: "date_desc", label: "Mới nhất" },
  { value: "date_asc", label: "Cũ nhất" },
  { value: "amount_desc", label: "Số tiền cao → thấp" },
  { value: "amount_asc", label: "Số tiền thấp → cao" },
  { value: "category_asc", label: "Theo hạng mục A → Z" },
];

export function ExpensesView({
  branch,
  mode,
  onModeChange,
  onToggleSetupCompleted,
  expenses,
  options,
  selectedExpenseId,
  searchInputRef,
  onSelectExpense,
  onOpenCreate,
  onEditExpense,
  onDuplicateExpense,
  onOpenRecurring,
  onOpenSettings,
  onFilterSnapshotChange,
  onRefresh,
  onToast,
}: ExpensesViewProps) {
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthIso());
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [payerFilter, setPayerFilter] = useState("all");
  const [reimbFilter, setReimbFilter] = useState("all");
  const [sortMode, setSortMode] = useState<ExpenseSortMode>("date_desc");
  const [showInsights, setShowInsights] = useState(true);

  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [confirmReimbPayer, setConfirmReimbPayer] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const scrollRef = useRef<HTMLDivElement | null>(null);

  // Reset inline transient filters when switching branch or mode
  useEffect(() => {
    setCategoryFilter("all");
    setPayerFilter("all");
    setReimbFilter("all");
    setConfirmDeleteId(null);
    setConfirmReimbPayer(null);
  }, [branch.id, mode]);

  const branchExpenses = useMemo(
    () => expenses.filter((e) => e.branch === branch.name),
    [expenses, branch.name],
  );

  const modeCounts = useMemo(() => {
    let monthly = 0;
    let setup = 0;
    for (const e of branchExpenses) {
      if (e.expenseType === "monthly") monthly += 1;
      else if (e.expenseType === "setup") setup += 1;
    }
    return { monthly, setup };
  }, [branchExpenses]);

  const modeOptions = useMemo<SegmentedOption<ExpenseType>[]>(
    () => [
      { value: "monthly", label: "Hàng tháng", count: modeCounts.monthly },
      { value: "setup", label: "Mở chi nhánh", count: modeCounts.setup },
    ],
    [modeCounts],
  );

  // Base list strictly locked to this branch and active mode (+ month if monthly)
  const baseScopedExpenses = useMemo(() => {
    return branchExpenses.filter((e) => {
      if (e.expenseType !== mode) return false;
      if (mode === "monthly" && selectedMonth !== "all" && e.billingMonth !== selectedMonth) {
        return false;
      }
      return true;
    });
  }, [branchExpenses, mode, selectedMonth]);

  const monthOptions = useMemo<LiquidSelectOption[]>(() => {
    const monthSet = new Set<string>(options.months);
    for (const e of branchExpenses) {
      if (e.expenseType === "monthly" && e.billingMonth) {
        monthSet.add(e.billingMonth);
      }
    }
    const sorted = Array.from(monthSet).sort((a, b) => b.localeCompare(a));
    return [
      { value: "all", label: "Mọi tháng" },
      ...sorted.map((m) => ({ value: m, label: formatMonthVn(m) })),
    ];
  }, [options.months, branchExpenses]);

  const categoryOptions = useMemo<LiquidSelectOption[]>(() => {
    const names = new Set<string>();
    for (const c of options.categories) {
      if (c.expenseType === mode) names.add(c.name);
    }
    for (const e of baseScopedExpenses) {
      names.add(e.category);
    }
    return [
      { value: "all", label: "Mọi hạng mục" },
      ...Array.from(names)
        .sort((a, b) => a.localeCompare(b, "vi"))
        .map((n) => ({ value: n, label: n })),
    ];
  }, [options.categories, baseScopedExpenses, mode]);

  const payerOptions = useMemo<LiquidSelectOption[]>(() => {
    const names = new Set<string>();
    for (const p of options.payers) names.add(p.name);
    for (const e of baseScopedExpenses) names.add(e.payer);
    return [
      { value: "all", label: "Mọi người chi" },
      ...Array.from(names)
        .sort((a, b) => a.localeCompare(b, "vi"))
        .map((n) => ({ value: n, label: n })),
    ];
  }, [options.payers, baseScopedExpenses]);

  const filteredExpenses = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = baseScopedExpenses.filter((e) => {
      if (categoryFilter !== "all" && e.category !== categoryFilter) return false;
      if (payerFilter !== "all" && e.payer !== payerFilter) return false;
      if (reimbFilter !== "all" && e.reimbursementStatus !== reimbFilter) return false;
      if (!q) return true;
      return (
        e.title.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q) ||
        e.payer.toLowerCase().includes(q) ||
        e.vendor.toLowerCase().includes(q) ||
        e.notes.toLowerCase().includes(q) ||
        formatDateVn(e.expenseDate).toLowerCase().includes(q)
      );
    });

    list.sort((a, b) => {
      switch (sortMode) {
        case "date_asc":
          return a.expenseDate.localeCompare(b.expenseDate) || a.id - b.id;
        case "amount_desc":
          return b.amount - a.amount || b.id - a.id;
        case "amount_asc":
          return a.amount - b.amount || a.id - b.id;
        case "category_asc":
          return (
            a.category.localeCompare(b.category, "vi") ||
            b.expenseDate.localeCompare(a.expenseDate)
          );
        default:
          return b.expenseDate.localeCompare(a.expenseDate) || b.id - a.id;
      }
    });
    return list;
  }, [baseScopedExpenses, categoryFilter, payerFilter, reimbFilter, search, sortMode]);

  const activeScopeLabel = useMemo(() => {
    return mode === "setup"
      ? `${branch.name} · Mở chi nhánh`
      : `${branch.name} · Hàng tháng (${formatMonthVn(selectedMonth)})`;
  }, [branch.name, mode, selectedMonth]);

  useEffect(() => {
    onFilterSnapshotChange(
      filteredExpenses.map((e) => e.id),
      activeScopeLabel,
    );
  }, [filteredExpenses, activeScopeLabel, onFilterSnapshotChange]);

  // Budget info for this exact branch + mode
  const budgetInfo = useMemo(() => {
    let totalBudget = 0;
    const byCategory = new Map<string, number>();

    const findBudget = (categoryName: string): number => {
      if (mode === "setup") {
        return (
          options.budgets.find(
            (b) =>
              b.expenseType === "setup" &&
              b.branch === branch.name &&
              b.periodKey === "all" &&
              b.category === categoryName,
          )?.budgetAmount ?? 0
        );
      }
      if (selectedMonth === "all") return 0;
      const specific = options.budgets.find(
        (b) =>
          b.expenseType === "monthly" &&
          b.branch === branch.name &&
          b.periodKey === selectedMonth &&
          b.category === categoryName,
      );
      if (specific) return specific.budgetAmount;
      const fallback = options.budgets.find(
        (b) =>
          b.expenseType === "monthly" &&
          b.branch === branch.name &&
          b.periodKey === "default" &&
          b.category === categoryName,
      );
      return fallback?.budgetAmount ?? 0;
    };

    totalBudget = findBudget("");
    for (const c of options.categories) {
      if (c.expenseType !== mode) continue;
      const amt = findBudget(c.name);
      if (amt > 0) byCategory.set(c.name, amt);
    }

    return { totalBudget, byCategory };
  }, [branch.name, mode, selectedMonth, options.budgets, options.categories]);

  const analytics = useMemo(() => {
    let totalSpent = 0;
    let pendingAmount = 0;
    let pendingCount = 0;
    let receiptCount = 0;

    const catMap = new Map<string, { name: string; color: string; total: number; count: number }>();
    const payerMap = new Map<
      string,
      { name: string; total: number; pending: number; pendingCount: number; reimbursed: number; count: number }
    >();

    for (const e of baseScopedExpenses) {
      totalSpent += e.amount;
      if (e.receiptFile) receiptCount += 1;
      if (e.reimbursementStatus === "pending") {
        pendingAmount += e.amount;
        pendingCount += 1;
      }

      const ce = catMap.get(e.category);
      if (ce) {
        ce.total += e.amount;
        ce.count += 1;
      } else {
        catMap.set(e.category, {
          name: e.category,
          color: e.categoryColor || "#6b705c",
          total: e.amount,
          count: 1,
        });
      }

      const pe = payerMap.get(e.payer) ?? {
        name: e.payer,
        total: 0,
        pending: 0,
        pendingCount: 0,
        reimbursed: 0,
        count: 0,
      };
      pe.total += e.amount;
      pe.count += 1;
      if (e.reimbursementStatus === "pending") {
        pe.pending += e.amount;
        pe.pendingCount += 1;
      } else if (e.reimbursementStatus === "reimbursed") {
        pe.reimbursed += e.amount;
      }
      payerMap.set(e.payer, pe);
    }

    const categories = Array.from(catMap.values()).sort((a, b) => b.total - a.total);
    const payers = Array.from(payerMap.values()).sort(
      (a, b) => b.pending - a.pending || b.total - a.total,
    );

    let prevMonthTotal: number | null = null;
    if (mode === "monthly" && selectedMonth !== "all") {
      const prevYm = prevMonthIso(selectedMonth);
      let sum = 0;
      let hasPrev = false;
      for (const e of branchExpenses) {
        if (e.expenseType === "monthly" && e.billingMonth === prevYm) {
          sum += e.amount;
          hasPrev = true;
        }
      }
      if (hasPrev || sum > 0) prevMonthTotal = sum;
    }

    return {
      totalSpent,
      pendingAmount,
      pendingCount,
      receiptCount,
      categories,
      payers,
      topCategory: categories[0] ?? null,
      prevMonthTotal,
    };
  }, [baseScopedExpenses, branchExpenses, mode, selectedMonth]);

  const ungeneratedRecurringCount = useMemo(() => {
    if (mode !== "monthly") return 0;
    const targetYm = selectedMonth === "all" ? currentMonthIso() : selectedMonth;
    const existingIds = new Set<number>();
    for (const e of branchExpenses) {
      if (e.billingMonth === targetYm && e.recurringTemplateId !== null) {
        existingIds.add(e.recurringTemplateId);
      }
    }
    return options.recurringTemplates.filter(
      (t) => t.isActive && t.branch === branch.name && !existingIds.has(t.id),
    ).length;
  }, [options.recurringTemplates, branchExpenses, branch.name, mode, selectedMonth]);

  const rowVirtualizer = useVirtualizer({
    count: filteredExpenses.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 56,
    overscan: 10,
  });

  const hasSecondaryFilters =
    categoryFilter !== "all" ||
    payerFilter !== "all" ||
    reimbFilter !== "all" ||
    search.trim() !== "";

  const resetFilters = () => {
    setSearch("");
    setCategoryFilter("all");
    setPayerFilter("all");
    setReimbFilter("all");
  };

  const handleDeleteRow = async (exp: ExpenseDto) => {
    if (confirmDeleteId !== exp.id) {
      setConfirmDeleteId(exp.id);
      return;
    }
    setBusy(true);
    try {
      await api.deleteExpense(exp.id);
      setConfirmDeleteId(null);
      await onRefresh();
      onToast(`Đã xóa khoản chi: ${exp.title}`);
    } catch (err) {
      onToast(`Lỗi xóa: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleBatchReimburse = async (payerName: string) => {
    if (confirmReimbPayer !== payerName) {
      setConfirmReimbPayer(payerName);
      return;
    }
    setBusy(true);
    try {
      const updated = await api.reimbursePayerBatch({
        payer: payerName,
        expenseType: mode,
        branch: branch.name,
        billingMonth: mode === "monthly" && selectedMonth !== "all" ? selectedMonth : null,
      });
      setConfirmReimbPayer(null);
      await onRefresh();
      onToast(`Đã đánh dấu hoàn ứng ${updated} khoản cho ${payerName}`);
    } catch (err) {
      onToast(`Lỗi hoàn ứng: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleQuickGenerateRecurring = async () => {
    const ym = selectedMonth === "all" ? currentMonthIso() : selectedMonth;
    setBusy(true);
    try {
      const res = await api.generateRecurringExpenses(ym, branch.name);
      await onRefresh();
      if (res.createdCount > 0) {
        onToast(`Đã sinh ${res.createdCount} khoản cố định (${branch.name} · ${formatMonthVn(ym)})`);
      } else {
        onToast(`Các mẫu cố định của ${branch.name} đều đã có trong ${formatMonthVn(ym)}`);
      }
    } catch (err) {
      onToast(`Lỗi sinh khoản chi: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const budgetPct =
    budgetInfo.totalBudget > 0
      ? Math.round((analytics.totalSpent / budgetInfo.totalBudget) * 100)
      : 0;
  const budgetRemaining = budgetInfo.totalBudget - analytics.totalSpent;
  const budgetColor =
    budgetPct > 100 ? "var(--red)" : budgetPct >= 80 ? "var(--amber)" : "var(--green)";

  const momDiffPct =
    analytics.prevMonthTotal !== null && analytics.prevMonthTotal > 0
      ? Math.round(
          ((analytics.totalSpent - analytics.prevMonthTotal) / analytics.prevMonthTotal) * 100,
        )
      : null;

  const filteredTotal = useMemo(
    () => filteredExpenses.reduce((s, e) => s + e.amount, 0),
    [filteredExpenses],
  );
  const filteredPending = useMemo(
    () =>
      filteredExpenses.reduce(
        (s, e) => (e.reimbursementStatus === "pending" ? s + e.amount : s),
        0,
      ),
    [filteredExpenses],
  );

  const isSetupArchived = mode === "setup" && branch.setupCompleted;

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0, gap: "12px" }}>
      {/* Context Banner when viewing Mở chi nhánh */}
      {mode === "setup" ? (
        <div
          className="glass-panel expense-setup-banner"
          data-archived={branch.setupCompleted ? "true" : "false"}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0 }}>
            {branch.setupCompleted ? (
              <CheckCircle2 size={16} style={{ color: "var(--green)", flexShrink: 0 }} />
            ) : (
              <Archive size={16} style={{ color: "var(--accent)", flexShrink: 0 }} />
            )}
            <div style={{ minWidth: 0 }}>
              <strong style={{ fontSize: "13px" }}>
                {branch.setupCompleted
                  ? `Hồ sơ mở chi nhánh ${branch.name} đã chốt`
                  : `Giai đoạn setup mở chi nhánh ${branch.name}`}
              </strong>
              <span
                style={{
                  fontSize: "12px",
                  color: "var(--text-tertiary)",
                  marginLeft: "8px",
                }}
              >
                {branch.setupCompleted
                  ? "Mặc định vào thẳng Chi phí hàng tháng để không nhầm lẫn."
                  : "Chỉ dùng để ghi vốn đầu tư ban đầu (cọc, sửa chữa, bảng hiệu, thiết bị)."}
              </span>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0 }}>
            {branch.setupCompleted ? (
              <>
                <SpecularButton onClick={() => onModeChange("monthly")}>
                  <ArrowLeft size={13} />
                  <span>Về Hàng tháng</span>
                </SpecularButton>
                <SpecularButton
                  disabled={busy}
                  onClick={() => void onToggleSetupCompleted(branch, false)}
                >
                  <RotateCcw size={13} />
                  <span>Mở lại setup</span>
                </SpecularButton>
              </>
            ) : (
              <SpecularButton
                disabled={busy}
                onClick={() => void onToggleSetupCompleted(branch, true)}
              >
                <CheckCircle2 size={13} />
                <span>Chốt hoàn tất mở CN</span>
              </SpecularButton>
            )}
          </div>
        </div>
      ) : null}

      {/* 6-Cell KPI Strip */}
      <div className="glass-panel kpi-strip">
        <div className="kpi-cell">
          <span className="kpi-label">
            {mode === "setup"
              ? `Vốn mở · ${branch.name}`
              : `Chi ${formatMonthVn(selectedMonth)} · ${branch.name}`}
          </span>
          <span className="kpi-value">{formatVndCompact(analytics.totalSpent)}</span>
          <span className="kpi-sub tabular">{formatVnd(analytics.totalSpent)}</span>
        </div>

        <div className="kpi-cell">
          <span className="kpi-label">
            {mode === "monthly" && momDiffPct !== null
              ? "So với tháng trước"
              : "Ngân sách dự toán"}
          </span>
          {mode === "monthly" && momDiffPct !== null ? (
            <>
              <span
                className="kpi-value"
                style={{
                  color:
                    momDiffPct > 0
                      ? "var(--red)"
                      : momDiffPct < 0
                        ? "var(--green)"
                        : "var(--text-primary)",
                }}
              >
                {momDiffPct > 0 ? `▲ +${momDiffPct}%` : momDiffPct < 0 ? `▼ ${momDiffPct}%` : "0%"}
              </span>
              <span className="kpi-sub">
                Tháng trước: {formatVndCompact(analytics.prevMonthTotal ?? 0)}
              </span>
            </>
          ) : budgetInfo.totalBudget > 0 ? (
            <>
              <span className="kpi-value">{formatVndCompact(budgetInfo.totalBudget)}</span>
              <span className="kpi-sub">Đã dùng {budgetPct}% dự toán</span>
            </>
          ) : (
            <>
              <span className="kpi-value" style={{ color: "var(--text-tertiary)", fontSize: "16px" }}>
                Chưa đặt
              </span>
              <button
                type="button"
                className="kpi-inline-link"
                onClick={() =>
                  onOpenSettings({
                    tab: "budgets",
                    type: mode,
                    branch: branch.name,
                    month: selectedMonth,
                  })
                }
              >
                + Thiết lập ngân sách
              </button>
            </>
          )}
        </div>

        <div className="kpi-cell">
          <span className="kpi-label">
            {budgetInfo.totalBudget > 0 ? "Còn lại / Vượt mức" : "Chi quỹ shop"}
          </span>
          {budgetInfo.totalBudget > 0 ? (
            <>
              <span className="kpi-value" style={{ color: budgetColor }}>
                {budgetRemaining >= 0
                  ? formatVndCompact(budgetRemaining)
                  : `-${formatVndCompact(Math.abs(budgetRemaining))}`}
              </span>
              <div className="expense-budget-bar">
                <div
                  className="expense-budget-fill"
                  style={{
                    width: `${Math.min(100, budgetPct)}%`,
                    backgroundColor: budgetColor,
                  }}
                />
              </div>
            </>
          ) : (
            <>
              <span className="kpi-value" style={{ color: "var(--text-primary)" }}>
                {formatVndCompact(
                  baseScopedExpenses.reduce(
                    (s, e) => (e.reimbursementStatus === "fund" ? s + e.amount : s),
                    0,
                  ),
                )}
              </span>
              <span className="kpi-sub">Chi trực tiếp từ quỹ</span>
            </>
          )}
        </div>

        <div className="kpi-cell">
          <span className="kpi-label">Số khoản chi</span>
          <span className="kpi-value">{formatNumber(baseScopedExpenses.length)}</span>
          <span className="kpi-sub">
            {formatNumber(analytics.receiptCount)} khoản có hóa đơn
          </span>
        </div>

        <div className="kpi-cell">
          <span className="kpi-label">Hạng mục lớn nhất</span>
          <span
            className="kpi-value truncate"
            style={{ fontSize: "15px", lineHeight: 1.35 }}
            title={analytics.topCategory?.name}
          >
            {analytics.topCategory ? analytics.topCategory.name : "—"}
          </span>
          <span className="kpi-sub">
            {analytics.topCategory && analytics.totalSpent > 0
              ? `${formatVndCompact(analytics.topCategory.total)} (${Math.round(
                  (analytics.topCategory.total / analytics.totalSpent) * 100,
                )}%)`
              : "Chưa có dữ liệu"}
          </span>
        </div>

        <div className="kpi-cell">
          <span className="kpi-label">Chờ hoàn ứng</span>
          <span
            className="kpi-value"
            style={{
              color: analytics.pendingAmount > 0 ? "var(--amber)" : "var(--green)",
            }}
          >
            {formatVndCompact(analytics.pendingAmount)}
          </span>
          <span className="kpi-sub">
            {analytics.pendingCount > 0
              ? `${analytics.pendingCount} khoản cần trả lại`
              : "Đã cân hết công nợ"}
          </span>
        </div>
      </div>

      {/* Collapsible Insights Row */}
      {showInsights && baseScopedExpenses.length > 0 ? (
        <div className="expense-insights-grid">
          <div className="glass-panel expense-insight-card">
            <div className="expense-insight-head">
              <span style={{ fontWeight: 600, fontSize: "12.5px" }}>
                Phân bổ theo Hạng mục
              </span>
              {categoryFilter !== "all" ? (
                <button
                  type="button"
                  className="btn-ghost"
                  style={{ height: "22px", fontSize: "11.5px", padding: "0 7px" }}
                  onClick={() => setCategoryFilter("all")}
                >
                  Đang lọc: {categoryFilter} ✕
                </button>
              ) : (
                <span style={{ fontSize: "11.5px", color: "var(--text-tertiary)" }}>
                  Bấm hạng mục để lọc nhanh
                </span>
              )}
            </div>

            <div className="expense-bar-track" aria-hidden="true">
              {analytics.categories.map((cat) => {
                const pct =
                  analytics.totalSpent > 0 ? (cat.total / analytics.totalSpent) * 100 : 0;
                if (pct <= 0) return null;
                return (
                  <div
                    key={cat.name}
                    className="expense-bar-seg"
                    style={{
                      width: `${Math.max(1.5, pct)}%`,
                      backgroundColor: cat.color,
                      opacity:
                        categoryFilter === "all" || categoryFilter === cat.name ? 1 : 0.3,
                    }}
                    title={`${cat.name}: ${formatVnd(cat.total)} (${Math.round(pct)}%)`}
                  />
                );
              })}
            </div>

            <div className="expense-legend">
              {analytics.categories.slice(0, 6).map((cat) => {
                const pct =
                  analytics.totalSpent > 0
                    ? Math.round((cat.total / analytics.totalSpent) * 100)
                    : 0;
                const active = categoryFilter === cat.name;
                const catBudget = budgetInfo.byCategory.get(cat.name) ?? 0;
                const overBudget = catBudget > 0 && cat.total > catBudget;
                return (
                  <button
                    key={cat.name}
                    type="button"
                    className="expense-legend-pill"
                    data-active={active ? "true" : "false"}
                    onClick={() =>
                      setCategoryFilter((cur) => (cur === cat.name ? "all" : cat.name))
                    }
                  >
                    <span
                      className="color-dot"
                      style={{ width: "8px", height: "8px", backgroundColor: cat.color }}
                    />
                    <span className="truncate">{cat.name}</span>
                    <span className="tabular" style={{ fontWeight: 600 }}>
                      {formatVndCompact(cat.total)}
                    </span>
                    <span style={{ color: "var(--text-tertiary)", fontSize: "11px" }}>
                      {pct}%
                    </span>
                    {overBudget ? (
                      <span
                        title={`Vượt định mức ${formatVnd(catBudget)}`}
                        style={{ color: "var(--red)", fontWeight: 700, fontSize: "11px" }}
                      >
                        !
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="glass-panel expense-insight-card">
            <div className="expense-insight-head">
              <span style={{ fontWeight: 600, fontSize: "12.5px" }}>
                Người chi &amp; Hoàn ứng · {branch.name}
              </span>
              <span style={{ fontSize: "11.5px", color: "var(--text-tertiary)" }}>
                {analytics.payers.length} người / quỹ
              </span>
            </div>

            <div className="expense-payer-list">
              {analytics.payers.map((p) => {
                const active = payerFilter === p.name;
                return (
                  <div key={p.name} className="expense-payer-row" data-active={active ? "true" : "false"}>
                    <button
                      type="button"
                      className="expense-payer-btn"
                      onClick={() =>
                        setPayerFilter((cur) => (cur === p.name ? "all" : p.name))
                      }
                    >
                      <span style={{ fontWeight: 600, fontSize: "12.5px" }}>{p.name}</span>
                      <span className="tabular" style={{ fontSize: "12.5px", color: "var(--text-secondary)" }}>
                        {formatVndCompact(p.total)}
                      </span>
                    </button>

                    {p.pending > 0 ? (
                      <button
                        type="button"
                        className="btn-reimburse-mini"
                        disabled={busy}
                        onClick={() => void handleBatchReimburse(p.name)}
                      >
                        <Check size={11} />
                        <span>
                          {confirmReimbPayer === p.name
                            ? `Xác nhận hoàn ${formatVndCompact(p.pending)}?`
                            : `Hoàn ${formatVndCompact(p.pending)}`}
                        </span>
                      </button>
                    ) : p.reimbursed > 0 ? (
                      <span className="badge badge-green" style={{ fontSize: "11px" }}>
                        Đã hoàn đủ
                      </span>
                    ) : (
                      <span className="badge badge-slate" style={{ fontSize: "11px" }}>
                        Quỹ shop
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : null}

      {/* 2-Row Liquid Glass Toolbar */}
      <div className="glass-toolbar toolbar-stacked">
        <div className="toolbar-row">
          <div className="toolbar-left">
            <div className="input-search-wrap">
              <Search size={14} className="input-search-icon" />
              <input
                ref={searchInputRef}
                type="text"
                className="input-field input-search"
                placeholder={`Tìm khoản chi ${branch.name}...`}
                aria-label="Tìm kiếm khoản chi"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {search ? (
                <button
                  type="button"
                  className="btn-icon"
                  aria-label="Xóa từ khóa tìm kiếm"
                  style={{ position: "absolute", right: "4px", width: "24px", height: "24px" }}
                  onClick={() => setSearch("")}
                >
                  <X size={13} />
                </button>
              ) : (
                <span className="kbd-hint">⌘K</span>
              )}
            </div>

            {!branch.setupCompleted ? (
              <LiquidSegmented
                ariaLabel="Chuyển sổ chi phí chi nhánh"
                value={mode}
                onChange={onModeChange}
                options={modeOptions}
              />
            ) : mode === "monthly" ? (
              <SpecularButton
                onClick={() => onModeChange("setup")}
                title="Xem lại hồ sơ chi phí mở chi nhánh đã chốt"
              >
                <Archive size={14} />
                <span>Hồ sơ mở CN ({modeCounts.setup})</span>
              </SpecularButton>
            ) : null}
          </div>

          <div className="toolbar-right">
            {mode === "monthly" ? (
              <SpecularButton
                onClick={() =>
                  onOpenRecurring({
                    branch: branch.name,
                    month: selectedMonth,
                  })
                }
              >
                <Repeat size={14} />
                <span>
                  Cố định
                  {ungeneratedRecurringCount > 0 ? ` (${ungeneratedRecurringCount})` : ""}
                </span>
              </SpecularButton>
            ) : null}

            <SpecularButton
              aria-pressed={showInsights}
              onClick={() => setShowInsights((v) => !v)}
            >
              <BarChart3 size={14} />
              <span>Thống kê</span>
            </SpecularButton>

            <SpecularButton
              onClick={() =>
                onOpenSettings({
                  type: mode,
                  branch: branch.name,
                  month: selectedMonth,
                })
              }
            >
              <Settings2 size={14} />
              <span>Thiết lập</span>
            </SpecularButton>

            {!isSetupArchived ? (
              <SpecularButton
                variant="primary"
                onClick={() =>
                  onOpenCreate({
                    type: mode,
                    branch: branch.name,
                    month: selectedMonth,
                  })
                }
              >
                <Plus size={15} strokeWidth={2.2} />
                <span>{mode === "setup" ? "Ghi chi mở CN" : "Ghi chi tháng"}</span>
              </SpecularButton>
            ) : null}
          </div>
        </div>

        <div className="toolbar-row toolbar-row--secondary">
          <div className="toolbar-filter-group">
            <span className="toolbar-filter-label">
              <SlidersHorizontal size={13} aria-hidden="true" />
              Bộ lọc
            </span>

            {mode === "monthly" ? (
              <LiquidSelect
                ariaLabel="Lọc theo kỳ tháng"
                value={selectedMonth}
                onChange={setSelectedMonth}
                options={monthOptions}
              />
            ) : null}

            <LiquidSelect
              ariaLabel="Lọc theo hạng mục"
              value={categoryFilter}
              onChange={setCategoryFilter}
              options={categoryOptions}
            />

            <LiquidSelect
              ariaLabel="Lọc theo người chi"
              value={payerFilter}
              onChange={setPayerFilter}
              options={payerOptions}
            />

            <LiquidSelect
              ariaLabel="Lọc theo trạng thái hoàn ứng"
              value={reimbFilter}
              onChange={setReimbFilter}
              options={REIMB_FILTER_OPTIONS}
            />

            {hasSecondaryFilters ? (
              <button
                type="button"
                className="btn-ghost toolbar-reset-btn"
                onClick={resetFilters}
              >
                <X size={12} aria-hidden="true" />
                <span>Xóa lọc</span>
              </button>
            ) : null}
          </div>

          <div className="toolbar-filter-group">
            <span className="toolbar-filter-label">
              <ArrowUpDown size={13} aria-hidden="true" />
              Sắp xếp
            </span>
            <LiquidSelect
              ariaLabel="Sắp xếp danh sách khoản chi"
              align="right"
              value={sortMode}
              onChange={setSortMode}
              options={SORT_OPTIONS}
            />
          </div>
        </div>
      </div>

      {/* Virtualized Expenses Table */}
      <div className="glass-panel data-surface">
        {baseScopedExpenses.length === 0 ? (
          <div className="empty-state">
            <p style={{ margin: 0, fontWeight: 600, fontSize: "15px", color: "var(--text-primary)" }}>
              {mode === "setup"
                ? `Chưa có khoản chi mở chi nhánh ${branch.name}`
                : `Chưa có chi phí ${formatMonthVn(selectedMonth)} tại ${branch.name}`}
            </p>
            <p style={{ margin: 0, fontSize: "12.5px" }}>
              {mode === "monthly" && ungeneratedRecurringCount > 0
                ? `Có ${ungeneratedRecurringCount} mẫu chi phí cố định của ${branch.name} sẵn sàng sinh cho kỳ này.`
                : mode === "setup"
                  ? "Ghi lại toàn bộ chi phí đầu tư ban đầu tại đây; sau khi khai trương xong có thể chốt hoàn tất."
                  : "Bấm Ghi chi tháng để theo dõi từng hóa đơn, người chi và trạng thái hoàn ứng."}
            </p>
            {!isSetupArchived ? (
              <div style={{ display: "flex", gap: "8px", marginTop: "8px" }}>
                {mode === "monthly" && ungeneratedRecurringCount > 0 ? (
                  <SpecularButton
                    variant="primary"
                    disabled={busy}
                    onClick={() => void handleQuickGenerateRecurring()}
                  >
                    <Sparkles size={14} />
                    <span>Sinh {ungeneratedRecurringCount} khoản cố định</span>
                  </SpecularButton>
                ) : null}
                <SpecularButton
                  variant={
                    mode === "monthly" && ungeneratedRecurringCount > 0
                      ? "glass"
                      : "primary"
                  }
                  onClick={() =>
                    onOpenCreate({
                      type: mode,
                      branch: branch.name,
                      month: selectedMonth,
                    })
                  }
                >
                  <Plus size={14} />
                  <span>{mode === "setup" ? "Ghi chi mở CN đầu tiên" : "Ghi chi tháng mới"}</span>
                </SpecularButton>
              </div>
            ) : null}
          </div>
        ) : filteredExpenses.length === 0 ? (
          <div className="empty-state">
            <p style={{ margin: 0, fontWeight: 600, color: "var(--text-primary)" }}>
              Không có khoản chi nào khớp bộ lọc hiện tại
            </p>
            <SpecularButton onClick={resetFilters} style={{ marginTop: "6px" }}>
              Xóa bộ lọc
            </SpecularButton>
          </div>
        ) : (
          <div className="table-scroll-frame">
            <div className="table-header expenses-grid-cols">
              <span>Ngày chi</span>
              <span>Hạng mục</span>
              <span>Nội dung chi</span>
              <span>Người chi</span>
              <span style={{ textAlign: "right" }}>Số tiền (₫)</span>
              <span style={{ textAlign: "right" }}>Thao tác</span>
            </div>

            <div className="virtual-scroll" ref={scrollRef}>
              <div
                style={{
                  height: `${rowVirtualizer.getTotalSize()}px`,
                  width: "100%",
                  position: "relative",
                }}
              >
                {rowVirtualizer.getVirtualItems().map((vRow) => {
                  const exp = filteredExpenses[vRow.index];
                  const selected = exp.id === selectedExpenseId;
                  const noteSub = [exp.vendor, exp.notes].filter(Boolean).join(" · ");

                  return (
                    <div
                      key={exp.id}
                      className="expense-row-wrap"
                      data-selected={selected}
                      style={{
                        position: "absolute",
                        top: 0,
                        left: 0,
                        width: "100%",
                        height: `${vRow.size}px`,
                        transform: `translateY(${vRow.start}px)`,
                      }}
                    >
                      <button
                        type="button"
                        className="expense-row-main-btn"
                        onClick={() => onSelectExpense(exp)}
                      >
                        <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                          <span className="tabular" style={{ fontSize: "12.5px", fontWeight: 500 }}>
                            {formatDateVn(exp.expenseDate)}
                          </span>
                          {mode === "monthly" && selectedMonth === "all" ? (
                            <span style={{ fontSize: "11px", color: "var(--text-tertiary)" }}>
                              {formatMonthVn(exp.billingMonth)}
                            </span>
                          ) : null}
                        </div>

                        <div style={{ minWidth: 0 }}>
                          <span className="expense-cat-pill" title={exp.category}>
                            <span
                              className="color-dot"
                              style={{
                                width: "8px",
                                height: "8px",
                                backgroundColor: exp.categoryColor,
                                flexShrink: 0,
                              }}
                            />
                            <span className="truncate">{exp.category}</span>
                          </span>
                        </div>

                        <div className="expense-title-cell">
                          <div style={{ display: "flex", alignItems: "center", gap: "6px", minWidth: 0 }}>
                            <span className="truncate" style={{ fontWeight: 600, fontSize: "13px" }}>
                              {exp.title}
                            </span>
                            {exp.receiptFile ? (
                              <Paperclip
                                size={12}
                                aria-label="Có hóa đơn đính kèm"
                                style={{ color: "var(--accent-text)", flexShrink: 0 }}
                              />
                            ) : null}
                            {exp.recurringTemplateId !== null ? (
                              <Repeat
                                size={12}
                                aria-label="Khoản chi định kỳ"
                                style={{ color: "var(--text-tertiary)", flexShrink: 0 }}
                              />
                            ) : null}
                          </div>
                          {noteSub ? (
                            <span className="expense-notes-sub truncate" title={noteSub}>
                              {noteSub}
                            </span>
                          ) : null}
                        </div>

                        <div className="expense-payer-cell">
                          <span className="truncate" style={{ fontSize: "12.5px", fontWeight: 500 }}>
                            {exp.payer}
                          </span>
                          <span
                            className={reimbursementBadgeClass(exp.reimbursementStatus)}
                            style={{ width: "fit-content", fontSize: "10.5px", padding: "1px 6px" }}
                          >
                            {reimbursementShortLabel(exp.reimbursementStatus)}
                          </span>
                        </div>

                        <span
                          className="tabular"
                          style={{
                            textAlign: "right",
                            fontWeight: 700,
                            fontSize: "13px",
                            color: "var(--text-primary)",
                          }}
                        >
                          {formatVnd(exp.amount)}
                        </span>
                      </button>

                      <div className="expense-row-actions">
                        <button
                          type="button"
                          className="btn-icon"
                          title="Sửa khoản chi"
                          aria-label={`Sửa ${exp.title}`}
                          onClick={() => onEditExpense(exp)}
                        >
                          <Edit3 size={13} />
                        </button>
                        <button
                          type="button"
                          className="btn-icon"
                          title="Nhân bản khoản chi"
                          aria-label={`Nhân bản ${exp.title}`}
                          onClick={() => void onDuplicateExpense(exp)}
                        >
                          <Copy size={13} />
                        </button>
                        <button
                          type="button"
                          className="btn-icon"
                          title={confirmDeleteId === exp.id ? "Bấm lại để xóa" : "Xóa khoản chi"}
                          aria-label={`Xóa ${exp.title}`}
                          onClick={() => void handleDeleteRow(exp)}
                        >
                          <Trash2
                            size={13}
                            style={{
                              color: confirmDeleteId === exp.id ? "var(--red)" : undefined,
                            }}
                          />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="expense-table-footer">
              <span>
                Hiển thị <strong>{formatNumber(filteredExpenses.length)}</strong> khoản chi
              </span>
              <div style={{ display: "flex", alignItems: "center", gap: "14px" }}>
                <span>
                  Tổng lọc: <strong className="tabular">{formatVnd(filteredTotal)}</strong>
                </span>
                {filteredPending > 0 ? (
                  <span style={{ color: "var(--amber)" }}>
                    Chờ hoàn ứng: <strong className="tabular">{formatVnd(filteredPending)}</strong>
                  </span>
                ) : null}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
