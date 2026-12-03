import { useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Edit3, Link2, Plus, Search, Trash2, X } from "lucide-react";
import { api } from "../../api";
import type { ReceivingEntryDto } from "../../types";
import { SpecularButton } from "../../components/LiquidPrimitives";
import { LiquidSelect, type LiquidSelectOption } from "../../components/LiquidSelect";
import { colorSwatchHex, formatDateVn, formatNumber } from "../../utils/format";

interface ReceivingViewProps {
  entries: ReceivingEntryDto[];
  onOpenNewReceive: () => void;
  onEditEntry: (entry: ReceivingEntryDto) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}

export function ReceivingView({
  entries,
  onOpenNewReceive,
  onEditEntry,
  onRefresh,
  onToast,
}: ReceivingViewProps) {
  const [search, setSearch] = useState("");
  const [modelFilter, setModelFilter] = useState("all");
  const [unlinkedOnly, setUnlinkedOnly] = useState(false);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const uniqueModels = useMemo(() => {
    const s = new Set<string>();
    for (const e of entries) s.add(e.modelCode);
    return Array.from(s).sort();
  }, [entries]);

  const modelOptions = useMemo<LiquidSelectOption[]>(
    () => [
      { value: "all", label: "Mọi mẫu" },
      ...uniqueModels.map((m) => ({ value: m, label: `Mẫu ${m}` })),
    ],
    [uniqueModels],
  );

  const unlinkedCount = useMemo(
    () => entries.filter((e) => e.lotId === null).length,
    [entries],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((e) => {
      if (unlinkedOnly && e.lotId !== null) return false;
      if (modelFilter !== "all" && e.modelCode !== modelFilter) return false;
      if (!q) return true;
      return (
        e.orderCode.toLowerCase().includes(q) ||
        e.modelCode.toLowerCase().includes(q) ||
        e.color.toLowerCase().includes(q) ||
        e.size.toLowerCase().includes(q) ||
        e.notes.toLowerCase().includes(q) ||
        formatDateVn(e.receivedDate).toLowerCase().includes(q)
      );
    });
  }, [entries, search, modelFilter, unlinkedOnly]);

  const rowVirtualizer = useVirtualizer({
    count: filtered.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 48,
    overscan: 12,
  });

  const handleDelete = async (entry: ReceivingEntryDto) => {
    try {
      await api.deleteReceivingEntry(entry.id);
      await onRefresh();
      onToast(`Đã xóa phiếu nhập ${entry.modelCode} ${entry.color} (${entry.size})`);
    } catch (err) {
      onToast(`Lỗi xóa: ${String(err)}`);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0, gap: "12px" }}>
      <div className="glass-toolbar toolbar">
        <div className="toolbar-left">
          <div className="input-search-wrap">
            <Search size={14} className="input-search-icon" />
            <input
              type="text"
              className="input-field input-search"
              placeholder="Tìm mã đặt, mẫu, màu, ngày nhập..."
              aria-label="Tìm kiếm phiếu nhập hàng"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search ? (
              <button
                type="button"
                className="btn-icon"
                aria-label="Xóa tìm kiếm phiếu nhập"
                style={{ position: "absolute", right: "4px", width: "24px", height: "24px" }}
                onClick={() => setSearch("")}
              >
                <X size={13} />
              </button>
            ) : null}
          </div>

          <LiquidSelect
            ariaLabel="Lọc mẫu nhập hàng"
            value={modelFilter}
            onChange={setModelFilter}
            options={modelOptions}
          />

          <button
            type="button"
            className="btn-glass"
            aria-pressed={unlinkedOnly}
            style={{
              background: unlinkedOnly ? "var(--amber-bg)" : undefined,
              color: unlinkedOnly ? "var(--amber)" : undefined,
            }}
            onClick={() => setUnlinkedOnly((v) => !v)}
          >
            <Link2 size={14} />
            <span>Chưa gắn mã đặt ({unlinkedCount})</span>
          </button>
        </div>

        <div className="toolbar-right">
          <span className="tabular" style={{ fontSize: "12.5px", color: "var(--text-tertiary)" }}>
            {formatNumber(filtered.length)} phiếu
          </span>
          <SpecularButton variant="primary" onClick={onOpenNewReceive}>
            <Plus size={15} strokeWidth={2.2} />
            <span>Ghi phiếu nhập</span>
          </SpecularButton>
        </div>
      </div>

      <div className="glass-panel data-surface">
        {filtered.length === 0 ? (
          <div className="empty-state">
            <p style={{ margin: 0, fontWeight: 600, color: "var(--text-primary)" }}>
              Không có phiếu nhập nào khớp bộ lọc
            </p>
            <SpecularButton
              onClick={() => {
                setSearch("");
                setModelFilter("all");
                setUnlinkedOnly(false);
              }}
            >
              Xem tất cả phiếu nhập
            </SpecularButton>
          </div>
        ) : (
          <div className="table-scroll-frame">
            <div className="table-header receiving-grid-cols">
              <span>Ngày nhập</span>
              <span>Mã đặt</span>
              <span>Mẫu &amp; Màu</span>
              <span>Size</span>
              <span>Số lượng</span>
              <span>Ghi chú</span>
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
                const e = filtered[vRow.index];
                return (
                  <div
                    key={e.id}
                    className="virtual-row-static receiving-grid-cols"
                    style={{
                      position: "absolute",
                      top: 0,
                      left: 0,
                      width: "100%",
                      height: `${vRow.size}px`,
                      transform: `translateY(${vRow.start}px)`,
                    }}
                  >
                    <span className="tabular" style={{ color: "var(--text-secondary)" }}>
                      {e.receivedDate ? (
                        formatDateVn(e.receivedDate)
                      ) : (
                        <span className="badge badge-amber">Trống ngày</span>
                      )}
                    </span>
                    <span>
                      {e.lotId !== null ? (
                        <span className="code-tag">{e.orderCode}</span>
                      ) : (
                        <span className="badge badge-amber">
                          {e.orderCode ? `${e.orderCode} ?` : "Chưa gắn"}
                        </span>
                      )}
                    </span>
                    <span className="model-cell">
                      <span
                        className="color-dot"
                        style={{ backgroundColor: colorSwatchHex(e.color, e.colorHex) }}
                      />
                      <span className="truncate">
                        <strong>{e.modelCode}</strong>{" "}
                        <span style={{ color: "var(--text-secondary)" }}>{e.color}</span>
                      </span>
                    </span>
                    <span>
                      <strong>{e.size}</strong>
                    </span>
                    <span className="tabular" style={{ fontWeight: 600, color: "var(--green)" }}>
                      +{formatNumber(e.qtyReceived)}
                    </span>
                    <span
                      className="truncate"
                      style={{ color: "var(--text-tertiary)" }}
                      title={e.notes}
                    >
                      {e.notes || "—"}
                    </span>
                    <span style={{ display: "flex", justifyContent: "flex-end", gap: "4px" }}>
                      <button
                        type="button"
                        className="btn-icon"
                        aria-label={`Sửa phiếu ${e.modelCode} ${e.color} ${e.size}`}
                        onClick={() => onEditEntry(e)}
                      >
                        <Edit3 size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn-icon"
                        style={{ color: "var(--red)" }}
                        aria-label={`Xóa phiếu ${e.modelCode} ${e.color} ${e.size}`}
                        onClick={() => handleDelete(e)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </span>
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
