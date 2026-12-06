import { useEffect, useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  ArrowUpDown,
  BellRing,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  PackagePlus,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import type { DashboardStatsDto, OrderLotDto } from "../../types";
import type { DueAlertsSummary } from "../../utils/dueNotifications";
import {
  LiquidSegmented,
  SpecularButton,
  type SegmentedOption,
} from "../../components/LiquidPrimitives";
import { LiquidSelect, type LiquidSelectOption } from "../../components/LiquidSelect";
import {
  colorSwatchHex,
  dueDateStatus,
  formatDateVn,
  formatNumber,
  formatVnd,
  formatVndCompact,
  lotStatusInfo,
  paymentBadgeClass,
  paymentLabel,
  paymentShortLabel,
  todayIso,
} from "../../utils/format";

export type OrderStatusFilter =
  | "all"
  | "shortage"
  | "due_soon"
  | "not_started"
  | "done"
  | "anomaly";

type SortMode =
  | "date_desc"
  | "due_asc"
  | "code_desc"
  | "remaining_desc"
  | "amount_desc"
  | "debt_desc"
  | "model_asc";

const PAYMENT_FILTER_OPTIONS: LiquidSelectOption[] = [
  { value: "all", label: "Mọi thanh toán" },
  { value: "unpaid", label: "Chưa thanh toán" },
  { value: "deposited", label: "Đã cọc" },
  { value: "partial", label: "TT 1 phần" },
  { value: "paid", label: "Đã thanh toán" },
];

const SORT_OPTIONS: LiquidSelectOption<SortMode>[] = [
  { value: "date_desc", label: "Mới nhất" },
  { value: "due_asc", label: "Hẹn trả gần nhất" },
  { value: "code_desc", label: "Mã đặt cao → thấp" },
  { value: "remaining_desc", label: "Thiếu nhiều nhất" },
  { value: "amount_desc", label: "Tiền đơn cao → thấp" },
  { value: "debt_desc", label: "Còn nợ nhiều nhất" },
  { value: "model_asc", label: "Theo tên mẫu A → Z" },
];

interface OrderGroup {
  key: string;
  orderCode: string;
  lots: OrderLotDto[];
  latestOrderDate: string;
  earliestOrderDate: string;
  maxId: number;
  totalOrdered: number;
  totalReceived: number;
  totalRemaining: number;
  totalAmount: number;
  remainingAmount: number;
  hasSizeImbalance: boolean;
  allDone: boolean;
  urgentDueLot: OrderLotDto | null;
}

type DisplayRow =
  | { kind: "group"; key: string; group: OrderGroup }
  | { kind: "lot"; key: string; lot: OrderLotDto; lotIndex: number };

interface OrdersViewProps {
  lots: OrderLotDto[];
  stats: DashboardStatsDto;
  selectedLotId: number | null;
  search: string;
  onSearchChange: (val: string) => void;
  modelFilter: string;
  onModelFilterChange: (val: string) => void;
  statusFilter: OrderStatusFilter;
  onStatusFilterChange: (next: OrderStatusFilter) => void;
  remindBeforeDays: number;
  dueAlerts: DueAlertsSummary;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  onSelectLot: (lot: OrderLotDto) => void;
  onQuickReceive: (lot: OrderLotDto) => void;
  onOpenCreateOrder: () => void;
  onOpenImportCsv: () => void;
}

function isLotDueSoon(lot: OrderLotDto, remindBeforeDays: number, today: string): boolean {
  const st = dueDateStatus(lot, remindBeforeDays, today);
  return st !== null && (st.kind === "overdue" || st.kind === "today" || st.kind === "soon");
}

function groupStatusBadge(g: OrderGroup): { label: string; badgeClass: string } {
  if (g.allDone) return { label: "Đã chốt", badgeClass: "badge badge-green" };
  if (g.hasSizeImbalance) return { label: "Lệch size", badgeClass: "badge badge-amber" };
  if (g.totalReceived === 0 && g.totalOrdered > 0) {
    return { label: "Chưa nhập", badgeClass: "badge badge-slate" };
  }
  if (g.totalRemaining > 0) {
    return { label: `Thiếu ${formatNumber(g.totalRemaining)}`, badgeClass: "badge badge-red" };
  }
  if (g.totalRemaining < 0) {
    return {
      label: `Dư ${formatNumber(Math.abs(g.totalRemaining))}`,
      badgeClass: "badge badge-amber",
    };
  }
  return { label: "Đủ hàng", badgeClass: "badge badge-green" };
}

export function OrdersView({
  lots,
  stats,
  selectedLotId,
  search,
  onSearchChange,
  modelFilter,
  onModelFilterChange,
  statusFilter,
  onStatusFilterChange,
  remindBeforeDays,
  dueAlerts,
  searchInputRef,
  onSelectLot,
  onQuickReceive,
  onOpenCreateOrder,
  onOpenImportCsv,
}: OrdersViewProps) {
  const [paymentFilter, setPaymentFilter] = useState<string>("all");
  const [sortMode, setSortMode] = useState<SortMode>("date_desc");
  const [collapsedKeys, setCollapsedKeys] = useState<Set<string>>(() => new Set());
  const [bannerDismissed, setBannerDismissed] = useState(false);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const today = todayIso();

  const uniqueModels = useMemo(() => {
    const set = new Set<string>();
    for (const l of lots) set.add(l.modelCode);
    return Array.from(set).sort();
  }, [lots]);

  const modelOptions = useMemo<LiquidSelectOption[]>(
    () => [
      { value: "all", label: "Mọi mẫu" },
      ...uniqueModels.map((m) => ({ value: m, label: `Mẫu ${m}` })),
    ],
    [uniqueModels],
  );

  const statusCounts = useMemo(() => {
    let shortage = 0;
    let dueSoon = 0;
    let notStarted = 0;
    let done = 0;
    let anomaly = 0;
    for (const l of lots) {
      if (!l.isDone && l.totalRemaining > 0) shortage += 1;
      if (isLotDueSoon(l, remindBeforeDays, today)) dueSoon += 1;
      if (l.totalReceived === 0 && l.totalOrdered > 0 && !l.isDone) notStarted += 1;
      if (l.isDone || (l.totalRemaining === 0 && !l.hasSizeImbalance)) done += 1;
      if (l.hasSizeImbalance || l.totalRemaining < 0 || l.sizes.some((s) => s.size.includes("(trùng"))) {
        anomaly += 1;
      }
    }
    return { all: lots.length, shortage, dueSoon, notStarted, done, anomaly };
  }, [lots, remindBeforeDays, today]);

  const filteredLots = useMemo(() => {
    const q = search.trim().toLowerCase();
    return lots.filter((l) => {
      if (modelFilter !== "all" && l.modelCode !== modelFilter) return false;
      if (paymentFilter !== "all" && l.paymentStatus !== paymentFilter) return false;

      if (statusFilter === "shortage" && (l.isDone || l.totalRemaining <= 0)) return false;
      if (statusFilter === "due_soon" && !isLotDueSoon(l, remindBeforeDays, today)) return false;
      if (statusFilter === "not_started" && (l.totalReceived > 0 || l.isDone)) return false;
      if (
        statusFilter === "done" &&
        !l.isDone &&
        !(l.totalRemaining === 0 && !l.hasSizeImbalance)
      ) {
        return false;
      }
      if (
        statusFilter === "anomaly" &&
        !l.hasSizeImbalance &&
        l.totalRemaining >= 0 &&
        !l.sizes.some((s) => s.size.includes("(trùng"))
      ) {
        return false;
      }

      if (!q) return true;
      return (
        l.orderCode.toLowerCase().includes(q) ||
        l.modelCode.toLowerCase().includes(q) ||
        l.color.toLowerCase().includes(q) ||
        l.notes.toLowerCase().includes(q) ||
        formatDateVn(l.orderDate).toLowerCase().includes(q) ||
        (l.dueDate ? formatDateVn(l.dueDate).toLowerCase().includes(q) : false)
      );
    });
  }, [lots, search, modelFilter, paymentFilter, statusFilter, remindBeforeDays, today]);

  const groups = useMemo<OrderGroup[]>(() => {
    const map = new Map<string, OrderGroup>();
    for (const lot of filteredLots) {
      const normKey = lot.orderCode.trim().toLowerCase() || "__empty__";
      const existing = map.get(normKey);
      const lotFinished = lot.isDone || (lot.totalRemaining <= 0 && !lot.hasSizeImbalance);

      if (existing) {
        existing.lots.push(lot);
        if (lot.orderDate > existing.latestOrderDate) existing.latestOrderDate = lot.orderDate;
        if (lot.orderDate < existing.earliestOrderDate) existing.earliestOrderDate = lot.orderDate;
        if (lot.id > existing.maxId) existing.maxId = lot.id;
        existing.totalOrdered += lot.totalOrdered;
        existing.totalReceived += lot.totalReceived;
        existing.totalRemaining += lot.totalRemaining;
        existing.totalAmount += lot.totalAmount;
        existing.remainingAmount += lot.remainingAmount;
        if (lot.hasSizeImbalance) existing.hasSizeImbalance = true;
        if (!lot.isDone) existing.allDone = false;
        if (
          lot.dueDate &&
          !lotFinished &&
          (!existing.urgentDueLot || lot.dueDate < existing.urgentDueLot.dueDate)
        ) {
          existing.urgentDueLot = lot;
        }
      } else {
        map.set(normKey, {
          key: normKey,
          orderCode: lot.orderCode.trim() || "(Trống mã)",
          lots: [lot],
          latestOrderDate: lot.orderDate,
          earliestOrderDate: lot.orderDate,
          maxId: lot.id,
          totalOrdered: lot.totalOrdered,
          totalReceived: lot.totalReceived,
          totalRemaining: lot.totalRemaining,
          totalAmount: lot.totalAmount,
          remainingAmount: lot.remainingAmount,
          hasSizeImbalance: lot.hasSizeImbalance,
          allDone: lot.isDone,
          urgentDueLot: lot.dueDate && !lotFinished ? lot : null,
        });
      }
    }

    const list = Array.from(map.values());
    for (const g of list) {
      g.lots.sort((a, b) => {
        if (sortMode === "due_asc") {
          const ad = a.dueDate || "9999-12-31";
          const bd = b.dueDate || "9999-12-31";
          return ad.localeCompare(bd) || a.modelCode.localeCompare(b.modelCode) || a.id - b.id;
        }
        return a.modelCode.localeCompare(b.modelCode) || a.color.localeCompare(b.color) || a.id - b.id;
      });
    }

    list.sort((a, b) => {
      if (sortMode === "due_asc") {
        const ad = a.urgentDueLot?.dueDate || "9999-12-31";
        const bd = b.urgentDueLot?.dueDate || "9999-12-31";
        return ad.localeCompare(bd) || b.latestOrderDate.localeCompare(a.latestOrderDate) || b.maxId - a.maxId;
      }
      if (sortMode === "remaining_desc") {
        return b.totalRemaining - a.totalRemaining || b.maxId - a.maxId;
      }
      if (sortMode === "amount_desc") {
        return b.totalAmount - a.totalAmount || b.maxId - a.maxId;
      }
      if (sortMode === "debt_desc") {
        return b.remainingAmount - a.remainingAmount || b.maxId - a.maxId;
      }
      if (sortMode === "model_asc") {
        return (
          (a.lots[0]?.modelCode ?? "").localeCompare(b.lots[0]?.modelCode ?? "") ||
          b.maxId - a.maxId
        );
      }
      if (sortMode === "code_desc") {
        const na = Number.parseInt(a.orderCode.replace(/\D/g, ""), 10) || 0;
        const nb = Number.parseInt(b.orderCode.replace(/\D/g, ""), 10) || 0;
        return nb - na || b.maxId - a.maxId;
      }
      return b.latestOrderDate.localeCompare(a.latestOrderDate) || b.maxId - a.maxId;
    });

    return list;
  }, [filteredLots, sortMode]);

  const allCollapsed = groups.length > 0 && groups.every((g) => collapsedKeys.has(g.key));

  const toggleGroup = (key: string) => {
    setCollapsedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleCollapseAll = () => {
    if (allCollapsed) {
      setCollapsedKeys(new Set());
    } else {
      setCollapsedKeys(new Set(groups.map((g) => g.key)));
    }
  };

  const displayRows = useMemo<DisplayRow[]>(() => {
    const out: DisplayRow[] = [];
    for (const g of groups) {
      out.push({ kind: "group", key: `grp:${g.key}`, group: g });
      if (!collapsedKeys.has(g.key)) {
        g.lots.forEach((lot, idx) => {
          out.push({ kind: "lot", key: `lot:${lot.id}`, lot, lotIndex: idx + 1 });
        });
      }
    }
    return out;
  }, [groups, collapsedKeys]);

  const rowVirtualizer = useVirtualizer({
    count: displayRows.length,
    getScrollElement: () => scrollRef.current,
    getItemKey: (idx) => displayRows[idx].key,
    estimateSize: (idx) => (displayRows[idx]?.kind === "group" ? 54 : 68),
    overscan: 12,
  });

  useEffect(() => {
    rowVirtualizer.measure();
  }, [displayRows, rowVirtualizer]);

  const fulfillmentPct =
    stats.totalOrdered > 0
      ? Math.round((stats.totalReceived / stats.totalOrdered) * 100)
      : 0;

  const statusOptions: SegmentedOption<OrderStatusFilter>[] = [
    { value: "all", label: "Tất cả", count: statusCounts.all },
    { value: "shortage", label: "Còn thiếu", count: statusCounts.shortage },
    { value: "due_soon", label: "Đến hẹn", count: statusCounts.dueSoon },
    { value: "not_started", label: "Chưa nhập", count: statusCounts.notStarted },
    { value: "done", label: "Đủ / Chốt", count: statusCounts.done },
    { value: "anomaly", label: "Lệch / Dư", count: statusCounts.anomaly },
  ];

  const resetFilters = () => {
    onSearchChange("");
    onModelFilterChange("all");
    setPaymentFilter("all");
    onStatusFilterChange("all");
  };

  const showUrgentBanner =
    !bannerDismissed &&
    statusFilter !== "due_soon" &&
    (dueAlerts.overdue.length > 0 || dueAlerts.dueToday.length > 0);

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0, gap: "12px" }}>
      {/* Compact Hairline KPI Bar */}
      <div className="glass-panel kpi-strip">
        <div className="kpi-cell">
          <span className="kpi-label">Tổng số lô</span>
          <span className="kpi-value">{formatNumber(stats.totalLots)}</span>
          <span className="kpi-sub">{formatNumber(stats.uniqueOrderCodes)} mã đặt</span>
        </div>
        <div className="kpi-cell">
          <span className="kpi-label">Tổng đã đặt</span>
          <span className="kpi-value">{formatNumber(stats.totalOrdered)}</span>
          <span className="kpi-sub">chiếc từ xưởng</span>
        </div>
        <div className="kpi-cell">
          <span className="kpi-label">Thực nhập</span>
          <span className="kpi-value" style={{ color: "var(--green)" }}>
            {formatNumber(stats.totalReceived)}
          </span>
          <span className="kpi-sub">đạt {fulfillmentPct}% tổng đặt</span>
        </div>
        <div className="kpi-cell">
          <span className="kpi-label">Còn thiếu</span>
          <span
            className="kpi-value"
            style={{ color: stats.totalRemaining > 0 ? "var(--red)" : "var(--green)" }}
          >
            {formatNumber(stats.totalRemaining)}
          </span>
          <span className="kpi-sub">{formatNumber(stats.shortageLots)} lô đang thiếu</span>
        </div>
        <div className="kpi-cell">
          <span className="kpi-label">Tổng tiền đơn</span>
          <span className="kpi-value">{formatVndCompact(stats.totalOrderAmount)}</span>
          <span className="kpi-sub">Đã TT {formatVndCompact(stats.totalPaidAmount)}</span>
        </div>
        <div className="kpi-cell">
          <span className="kpi-label">Còn nợ xưởng</span>
          <span
            className="kpi-value"
            style={{ color: stats.totalUnpaidAmount > 0 ? "var(--red)" : "var(--green)" }}
          >
            {formatVndCompact(stats.totalUnpaidAmount)}
          </span>
          <span className="kpi-sub">{formatNumber(stats.unpaidLots)} lô chưa tất toán</span>
        </div>
      </div>

      {/* Due-date Urgent Banner */}
      {showUrgentBanner ? (
        <div className="glass-panel due-alert-banner" role="status">
          <div style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: 0 }}>
            <BellRing
              size={15}
              style={{
                flexShrink: 0,
                color: dueAlerts.overdue.length > 0 ? "var(--red)" : "var(--amber)",
              }}
            />
            <span style={{ fontSize: "13px" }}>
              {dueAlerts.overdue.length > 0 ? (
                <>
                  Có <strong style={{ color: "var(--red)" }}>{dueAlerts.overdue.length} lô quá hẹn trả</strong>
                </>
              ) : null}
              {dueAlerts.overdue.length > 0 && dueAlerts.dueToday.length > 0 ? " · " : null}
              {dueAlerts.dueToday.length > 0 ? (
                <>
                  <strong style={{ color: "var(--amber)" }}>{dueAlerts.dueToday.length} lô hẹn trả hôm nay</strong>
                </>
              ) : null}
              {dueAlerts.dueSoon.length > 0
                ? ` · ${dueAlerts.dueSoon.length} lô sắp đến hẹn`
                : ""}
            </span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 }}>
            <button
              type="button"
              className="btn-ghost"
              style={{ height: "26px", padding: "0 10px", fontSize: "12px" }}
              onClick={() => onStatusFilterChange("due_soon")}
            >
              Xem ngay
            </button>
            <button
              type="button"
              className="btn-icon"
              aria-label="Ẩn thông báo nhắc hẹn"
              style={{ width: "24px", height: "24px" }}
              onClick={() => setBannerDismissed(true)}
            >
              <X size={13} />
            </button>
          </div>
        </div>
      ) : null}

      {/* Floating Liquid Glass Toolbar */}
      <div className="glass-toolbar toolbar-stacked">
        <div className="toolbar-row">
          <div className="toolbar-left">
            <div className="input-search-wrap">
              <Search size={14} className="input-search-icon" />
              <input
                ref={searchInputRef}
                type="text"
                className="input-field input-search"
                placeholder="Tìm mã đặt, mẫu, màu, ngày hẹn..."
                aria-label="Tìm kiếm lô đặt hàng"
                value={search}
                onChange={(e) => onSearchChange(e.target.value)}
              />
              {search ? (
                <button
                  type="button"
                  className="btn-icon"
                  aria-label="Xóa từ khóa tìm kiếm"
                  style={{ position: "absolute", right: "4px", width: "24px", height: "24px" }}
                  onClick={() => onSearchChange("")}
                >
                  <X size={13} />
                </button>
              ) : (
                <span className="kbd-hint">⌘K</span>
              )}
            </div>

            <LiquidSegmented
              ariaLabel="Lọc theo trạng thái nhập hàng"
              value={statusFilter}
              onChange={onStatusFilterChange}
              options={statusOptions}
            />
          </div>

          <div className="toolbar-right">
            <SpecularButton variant="primary" onClick={onOpenCreateOrder}>
              <Plus size={15} strokeWidth={2.2} />
              <span>Tạo đơn đặt</span>
            </SpecularButton>
          </div>
        </div>

        <div className="toolbar-row toolbar-row--secondary">
          <div className="toolbar-filter-group">
            <span className="toolbar-filter-label">
              <SlidersHorizontal size={13} aria-hidden="true" />
              Bộ lọc
            </span>
            <LiquidSelect
              ariaLabel="Lọc theo mẫu"
              value={modelFilter}
              onChange={onModelFilterChange}
              options={modelOptions}
            />
            <LiquidSelect
              ariaLabel="Lọc theo thanh toán"
              value={paymentFilter}
              onChange={setPaymentFilter}
              options={PAYMENT_FILTER_OPTIONS}
            />
            {modelFilter !== "all" || paymentFilter !== "all" || statusFilter !== "all" ? (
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
            {groups.length > 0 ? (
              <button
                type="button"
                className="btn-ghost toolbar-reset-btn"
                onClick={toggleCollapseAll}
              >
                {allCollapsed ? <ChevronsUpDown size={13} /> : <ChevronsDownUp size={13} />}
                <span>{allCollapsed ? "Mở tất cả" : "Thu gọn nhóm"}</span>
              </button>
            ) : null}
            <span className="toolbar-filter-label">
              <ArrowUpDown size={13} aria-hidden="true" />
              Sắp xếp
            </span>
            <LiquidSelect
              ariaLabel="Sắp xếp danh sách"
              align="right"
              value={sortMode}
              onChange={setSortMode}
              options={SORT_OPTIONS}
            />
          </div>
        </div>
      </div>

      {/* Data Table Surface */}
      <div className="glass-panel data-surface">
        {lots.length === 0 ? (
          <div className="empty-state">
            <p style={{ margin: 0, fontWeight: 600, fontSize: "15px", color: "var(--text-primary)" }}>
              Chưa có dữ liệu đơn đặt xưởng
            </p>
            <p style={{ margin: 0, fontSize: "12.5px" }}>
              Bắt đầu bằng cách tạo đơn đặt đầu tiên hoặc nhập nhanh từ 2 file CSV Google Sheets của shop.
            </p>
            <div style={{ display: "flex", gap: "8px", marginTop: "8px" }}>
              <SpecularButton variant="primary" onClick={onOpenCreateOrder}>
                <Plus size={14} />
                <span>Tạo đơn đặt đầu tiên</span>
              </SpecularButton>
              <SpecularButton onClick={onOpenImportCsv}>
                Nhập từ file CSV
              </SpecularButton>
            </div>
          </div>
        ) : filteredLots.length === 0 ? (
          <div className="empty-state">
            <p style={{ margin: 0, fontWeight: 600, color: "var(--text-primary)" }}>
              Không tìm thấy lô đặt hàng nào khớp bộ lọc
            </p>
            <p style={{ margin: 0, fontSize: "12.5px" }}>
              Thử đổi từ khóa tìm kiếm hoặc đặt lại bộ lọc để xem toàn bộ dữ liệu.
            </p>
            <SpecularButton onClick={resetFilters} style={{ marginTop: "6px" }}>
              Xóa bộ lọc
            </SpecularButton>
          </div>
        ) : (
          <div className="table-scroll-frame">
            <div className="table-header orders-grid-cols">
              <span>Mã đặt</span>
              <span>Ngày đặt</span>
              <span>Hẹn trả</span>
              <span>Mẫu &amp; Màu</span>
              <span>Chi tiết theo size (Nhập / Đặt)</span>
              <span>Tổng (Thiếu)</span>
              <span>Số tiền</span>
              <span>Trạng thái &amp; TT</span>
              <span style={{ textAlign: "right" }}>Thao tác</span>
            </div>
            <div className="virtual-scroll orders-virtual-scroll" ref={scrollRef}>
              <div
                style={{
                  height: `${rowVirtualizer.getTotalSize()}px`,
                  width: "100%",
                  position: "relative",
                }}
              >
                {rowVirtualizer.getVirtualItems().map((vRow) => {
                  const row = displayRows[vRow.index];
                  if (!row) return null;

                  if (row.kind === "group") {
                    const g = row.group;
                    const collapsed = collapsedKeys.has(g.key);
                    const groupDue = g.urgentDueLot
                      ? dueDateStatus(g.urgentDueLot, remindBeforeDays, today)
                      : null;
                    const groupSt = groupStatusBadge(g);
                    const distinctModels = Array.from(new Set(g.lots.map((x) => x.modelCode)));

                    return (
                      <div
                        key={row.key}
                        className="order-group-row"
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
                          className="order-group-btn"
                          aria-expanded={!collapsed}
                          onClick={() => toggleGroup(g.key)}
                        >
                          {/* 1. Mã đặt */}
                          <span className="order-group-code-cell">
                            {collapsed ? (
                              <ChevronRight size={14} style={{ color: "var(--text-tertiary)", flexShrink: 0 }} />
                            ) : (
                              <ChevronDown size={14} style={{ color: "var(--text-tertiary)", flexShrink: 0 }} />
                            )}
                            <span className="code-tag group-code-tag truncate">{g.orderCode}</span>
                          </span>

                          {/* 2. Ngày đặt */}
                          <span className="tabular truncate" style={{ color: "var(--text-secondary)", fontSize: "12.5px" }}>
                            {formatDateVn(g.latestOrderDate)}
                          </span>

                          {/* 3. Hẹn trả */}
                          <span className="due-cell tabular">
                            {g.urgentDueLot && groupDue ? (
                              <>
                                <span style={{ fontSize: "12px", color: "var(--text-secondary)" }}>
                                  {formatDateVn(g.urgentDueLot.dueDate)}
                                </span>
                                <span className={groupDue.badgeClass} style={{ fontSize: "10.5px", padding: "1px 6px" }}>
                                  {groupDue.label}
                                </span>
                              </>
                            ) : (
                              <span style={{ color: "var(--text-tertiary)" }}>—</span>
                            )}
                          </span>

                          {/* 4. Mẫu & Màu */}
                          <span className="orders-qty-cell">
                            <strong>{g.lots.length} lô</strong>
                            <span className="truncate" style={{ width: "100%", fontSize: "11.5px", color: "var(--text-tertiary)" }}>
                              {g.lots.length === 1
                                ? `${g.lots[0].modelCode} · ${g.lots[0].color}`
                                : `${distinctModels.length} mẫu`}
                            </span>
                          </span>

                          {/* 5. Chi tiết theo size / mẫu */}
                          <span className="size-pills">
                            {distinctModels.slice(0, 4).map((m) => (
                              <span key={m} className="size-pill">
                                <strong>{m}</strong>
                              </span>
                            ))}
                            {distinctModels.length > 4 ? (
                              <span className="size-pill">+{distinctModels.length - 4}</span>
                            ) : null}
                          </span>

                          {/* 6. Tổng (Thiếu) */}
                          <span className="orders-qty-cell tabular">
                            <span>
                              <strong>{formatNumber(g.totalReceived)}</strong>
                              <span style={{ color: "var(--text-tertiary)" }}>
                                /{formatNumber(g.totalOrdered)}
                              </span>
                            </span>
                            {g.totalRemaining !== 0 ? (
                              <span
                                style={{
                                  fontSize: "11px",
                                  fontWeight: 600,
                                  color: g.totalRemaining > 0 ? "var(--red)" : "var(--amber)",
                                }}
                              >
                                {g.totalRemaining > 0
                                  ? `Thiếu ${formatNumber(g.totalRemaining)}`
                                  : `Dư ${formatNumber(Math.abs(g.totalRemaining))}`}
                              </span>
                            ) : null}
                          </span>

                          {/* 7. Số tiền */}
                          <span className="orders-qty-cell tabular">
                            {g.totalAmount > 0 ? (
                              <>
                                <strong>{formatVndCompact(g.totalAmount)}</strong>
                                <span
                                  style={{
                                    fontSize: "11px",
                                    fontWeight: g.remainingAmount > 0 ? 600 : 400,
                                    color: g.remainingAmount > 0 ? "var(--red)" : "var(--green)",
                                  }}
                                >
                                  {g.remainingAmount > 0
                                    ? `Nợ ${formatVndCompact(g.remainingAmount)}`
                                    : "Đã TT đủ"}
                                </span>
                              </>
                            ) : (
                              <span style={{ color: "var(--text-tertiary)" }}>—</span>
                            )}
                          </span>

                          {/* 8. Trạng thái & TT */}
                          <span className="orders-status-cell">
                            <span className={groupSt.badgeClass}>{groupSt.label}</span>
                          </span>
                        </button>
                        <div className="orders-row-action-cell">
                          <button
                            type="button"
                            className="btn-glass"
                            style={{ height: "26px", padding: "0 9px", fontSize: "12px" }}
                            aria-label={`Nhập hàng nhanh cho đơn ${g.orderCode}`}
                            onClick={() => onQuickReceive(g.lots[0])}
                          >
                            <PackagePlus size={13} />
                            <span>Nhập đơn</span>
                          </button>
                        </div>
                      </div>
                    );
                  }

                  const lot = row.lot;
                  const st = lotStatusInfo(lot);
                  const dueSt = dueDateStatus(lot, remindBeforeDays, today);
                  const selected = lot.id === selectedLotId;

                  return (
                    <div
                      key={row.key}
                      className="orders-row-wrap orders-row-wrap--grouped"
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
                        className="orders-row-btn-full"
                        onClick={() => onSelectLot(lot)}
                      >
                        <span className="child-row-branch">
                          <span>↳</span>
                          <span>#{row.lotIndex}</span>
                        </span>
                        <span className="tabular truncate" style={{ color: "var(--text-tertiary)", fontSize: "12px" }}>
                          {formatDateVn(lot.orderDate)}
                        </span>
                        <span className="due-cell tabular">
                          {lot.dueDate ? (
                            <>
                              <span style={{ fontSize: "12px", color: "var(--text-secondary)" }}>
                                {formatDateVn(lot.dueDate)}
                              </span>
                              {dueSt ? (
                                <span className={dueSt.badgeClass} style={{ fontSize: "10.5px", padding: "1px 6px" }}>
                                  {dueSt.label}
                                </span>
                              ) : null}
                            </>
                          ) : (
                            <span style={{ color: "var(--text-tertiary)" }}>—</span>
                          )}
                        </span>
                        <span className="model-cell">
                          <span
                            className="color-dot"
                            style={{ backgroundColor: colorSwatchHex(lot.color, lot.colorHex) }}
                          />
                          <span className="truncate">
                            <strong>{lot.modelCode}</strong>{" "}
                            <span style={{ color: "var(--text-secondary)" }}>{lot.color}</span>
                          </span>
                        </span>
                        <span className="size-pills">
                          {lot.sizes.map((sz) => {
                            const state =
                              sz.qtyRemaining === 0
                                ? "ok"
                                : sz.qtyRemaining > 0
                                  ? "short"
                                  : "over";
                            return (
                              <span key={sz.id} className="size-pill" data-state={state}>
                                <strong>{sz.size}</strong>
                                <span>
                                  {sz.qtyReceived}/{sz.qtyOrdered}
                                </span>
                              </span>
                            );
                          })}
                        </span>
                        <span className="orders-qty-cell tabular">
                          <span>
                            <strong>{formatNumber(lot.totalReceived)}</strong>
                            <span style={{ color: "var(--text-tertiary)" }}>
                              /{formatNumber(lot.totalOrdered)}
                            </span>
                          </span>
                          {lot.totalRemaining !== 0 ? (
                            <span
                              style={{
                                fontSize: "11px",
                                fontWeight: 600,
                                color: lot.totalRemaining > 0 ? "var(--red)" : "var(--amber)",
                              }}
                            >
                              {lot.totalRemaining > 0
                                ? `Thiếu ${formatNumber(lot.totalRemaining)}`
                                : `Dư ${formatNumber(Math.abs(lot.totalRemaining))}`}
                            </span>
                          ) : null}
                        </span>
                        <span
                          className="tabular"
                          title={
                            lot.totalAmount > 0
                              ? `Tiền hàng: ${formatVnd(lot.subtotalAmount)} · VAT ${lot.vatRate}%: ${formatVnd(lot.vatAmount)} · Tổng: ${formatVnd(lot.totalAmount)}`
                              : undefined
                          }
                          style={{
                            display: "flex",
                            flexDirection: "column",
                            gap: "1px",
                            fontSize: "12.5px",
                          }}
                        >
                          {lot.totalAmount > 0 ? (
                            <>
                              <strong>
                                {formatVndCompact(lot.totalAmount)}
                                {lot.vatRate > 0 ? (
                                  <span style={{ fontSize: "10px", color: "var(--text-tertiary)", fontWeight: 500 }}>
                                    {" "}
                                    (+{lot.vatRate}%)
                                  </span>
                                ) : null}
                              </strong>
                              <span
                                style={{
                                  fontSize: "11px",
                                  fontWeight: lot.remainingAmount > 0 ? 600 : 400,
                                  color: lot.remainingAmount > 0 ? "var(--red)" : "var(--green)",
                                }}
                              >
                                {lot.remainingAmount > 0
                                  ? `Nợ ${formatVndCompact(lot.remainingAmount)}`
                                  : "Đã TT đủ"}
                              </span>
                            </>
                          ) : (
                            <span style={{ color: "var(--text-tertiary)" }}>—</span>
                          )}
                        </span>
                        <span className="orders-status-cell">
                          <span className={st.badgeClass}>{st.label}</span>
                          <span
                            className={paymentBadgeClass(lot.paymentStatus)}
                            title={paymentLabel(lot.paymentStatus)}
                          >
                            {paymentShortLabel(lot.paymentStatus)}
                          </span>
                        </span>
                        <span style={{ textAlign: "right" }}>
                          <span className="orders-child-detail-hint">Chi tiết ›</span>
                        </span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
