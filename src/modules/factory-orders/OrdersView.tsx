import { useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { ArrowUpDown, PackagePlus, Plus, Search, Settings2, SlidersHorizontal, X } from "lucide-react";
import type { DashboardStatsDto, OrderLotDto } from "../../types";
import {
  LiquidSegmented,
  SpecularButton,
  type SegmentedOption,
} from "../../components/LiquidPrimitives";
import { LiquidSelect, type LiquidSelectOption } from "../../components/LiquidSelect";
import {
  colorSwatchHex,
  formatDateVn,
  formatNumber,
  formatVnd,
  formatVndCompact,
  lotStatusInfo,
  paymentBadgeClass,
  paymentLabel,
  paymentShortLabel,
} from "../../utils/format";

export type OrderStatusFilter = "all" | "shortage" | "not_started" | "done" | "anomaly";
type SortMode =
  | "date_desc"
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
  { value: "code_desc", label: "Mã đặt cao → thấp" },
  { value: "remaining_desc", label: "Thiếu nhiều nhất" },
  { value: "amount_desc", label: "Tiền đơn cao → thấp" },
  { value: "debt_desc", label: "Còn nợ nhiều nhất" },
  { value: "model_asc", label: "Theo tên mẫu A → Z" },
];

interface OrdersViewProps {
  lots: OrderLotDto[];
  stats: DashboardStatsDto;
  selectedLotId: number | null;
  search: string;
  onSearchChange: (val: string) => void;
  modelFilter: string;
  onModelFilterChange: (val: string) => void;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  onSelectLot: (lot: OrderLotDto) => void;
  onQuickReceive: (lot: OrderLotDto) => void;
  onOpenCreateOrder: () => void;
  onOpenImportCsv: () => void;
  onOpenLibrary: () => void;
}

export function OrdersView({
  lots,
  stats,
  selectedLotId,
  search,
  onSearchChange,
  modelFilter,
  onModelFilterChange,
  searchInputRef,
  onSelectLot,
  onQuickReceive,
  onOpenCreateOrder,
  onOpenImportCsv,
  onOpenLibrary,
}: OrdersViewProps) {
  const [statusFilter, setStatusFilter] = useState<OrderStatusFilter>("all");
  const [paymentFilter, setPaymentFilter] = useState<string>("all");
  const [sortMode, setSortMode] = useState<SortMode>("date_desc");

  const scrollRef = useRef<HTMLDivElement | null>(null);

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
    let notStarted = 0;
    let done = 0;
    let anomaly = 0;
    for (const l of lots) {
      if (!l.isDone && l.totalRemaining > 0) shortage += 1;
      if (l.totalReceived === 0 && l.totalOrdered > 0 && !l.isDone) notStarted += 1;
      if (l.isDone || (l.totalRemaining === 0 && !l.hasSizeImbalance)) done += 1;
      if (l.hasSizeImbalance || l.totalRemaining < 0 || l.sizes.some((s) => s.size.includes("(trùng"))) {
        anomaly += 1;
      }
    }
    return { all: lots.length, shortage, notStarted, done, anomaly };
  }, [lots]);

  const filteredLots = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = lots.filter((l) => {
      if (modelFilter !== "all" && l.modelCode !== modelFilter) return false;
      if (paymentFilter !== "all" && l.paymentStatus !== paymentFilter) return false;

      if (statusFilter === "shortage" && (l.isDone || l.totalRemaining <= 0)) return false;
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
        formatDateVn(l.orderDate).toLowerCase().includes(q)
      );
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortMode === "remaining_desc") {
        return b.totalRemaining - a.totalRemaining || b.id - a.id;
      }
      if (sortMode === "amount_desc") {
        return b.totalAmount - a.totalAmount || b.id - a.id;
      }
      if (sortMode === "debt_desc") {
        return b.remainingAmount - a.remainingAmount || b.id - a.id;
      }
      if (sortMode === "model_asc") {
        return a.modelCode.localeCompare(b.modelCode) || a.color.localeCompare(b.color);
      }
      if (sortMode === "code_desc") {
        const na = Number.parseInt(a.orderCode.replace(/\D/g, ""), 10) || 0;
        const nb = Number.parseInt(b.orderCode.replace(/\D/g, ""), 10) || 0;
        return nb - na || b.id - a.id;
      }
      return b.orderDate.localeCompare(a.orderDate) || b.id - a.id;
    });
    return sorted;
  }, [lots, search, modelFilter, paymentFilter, statusFilter, sortMode]);

  const rowCount = filteredLots.length;

  const rowVirtualizer = useVirtualizer({
    count: rowCount,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 68,
    overscan: 12,
  });

  const fulfillmentPct =
    stats.totalOrdered > 0
      ? Math.round((stats.totalReceived / stats.totalOrdered) * 100)
      : 0;

  const statusOptions: SegmentedOption<OrderStatusFilter>[] = [
    { value: "all", label: "Tất cả", count: statusCounts.all },
    { value: "shortage", label: "Còn thiếu", count: statusCounts.shortage },
    { value: "not_started", label: "Chưa nhập", count: statusCounts.notStarted },
    { value: "done", label: "Đủ / Chốt", count: statusCounts.done },
    { value: "anomaly", label: "Lệch / Dư", count: statusCounts.anomaly },
  ];

  const resetFilters = () => {
    onSearchChange("");
    onModelFilterChange("all");
    setPaymentFilter("all");
    setStatusFilter("all");
  };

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
                placeholder="Tìm mã đặt, mẫu, màu, ghi chú..."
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
              onChange={setStatusFilter}
              options={statusOptions}
            />
          </div>

          <div className="toolbar-right">
            <SpecularButton onClick={onOpenLibrary}>
              <Settings2 size={14} />
              <span>Thiết lập</span>
            </SpecularButton>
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
            {modelFilter !== "all" || paymentFilter !== "all" ? (
              <button
                type="button"
                className="btn-ghost toolbar-reset-btn"
                onClick={() => {
                  onModelFilterChange("all");
                  setPaymentFilter("all");
                }}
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
        ) : rowCount === 0 ? (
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
              <span>Mẫu &amp; Màu</span>
              <span>Chi tiết theo size (Nhập / Đặt)</span>
              <span>Tổng (Thiếu)</span>
              <span>Số tiền</span>
              <span>Trạng thái &amp; TT</span>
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
                const lot = filteredLots[vRow.index];
                const st = lotStatusInfo(lot);
                const selected = lot.id === selectedLotId;

                return (
                    <div
                      key={lot.id}
                      className="orders-row-wrap"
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
                        className="orders-row-main-btn"
                        onClick={() => onSelectLot(lot)}
                      >
                        <span>
                          <span className="code-tag">{lot.orderCode}</span>
                        </span>
                        <span className="tabular" style={{ color: "var(--text-secondary)" }}>
                          {formatDateVn(lot.orderDate)}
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
                        <span className="tabular">
                          <strong>{formatNumber(lot.totalReceived)}</strong>
                          <span style={{ color: "var(--text-tertiary)" }}>
                            /{formatNumber(lot.totalOrdered)}
                          </span>{" "}
                          {lot.totalRemaining !== 0 ? (
                            <span
                              style={{
                                fontSize: "12px",
                                fontWeight: 600,
                                color: lot.totalRemaining > 0 ? "var(--red)" : "var(--amber)",
                              }}
                            >
                              ({lot.totalRemaining > 0 ? `-${lot.totalRemaining}` : `+${Math.abs(lot.totalRemaining)}`})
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
                      </button>
                      <div className="orders-row-action-cell">
                        <button
                          type="button"
                          className="btn-glass"
                          style={{ height: "26px", padding: "0 9px", fontSize: "12px" }}
                          aria-label={`Nhập hàng cho lô ${lot.orderCode} ${lot.modelCode} ${lot.color}`}
                          onClick={() => onQuickReceive(lot)}
                        >
                          <PackagePlus size={13} />
                          <span>Nhập</span>
                        </button>
                      </div>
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
