import { useMemo, useState } from "react";
import { ArrowRight, Search, X } from "lucide-react";
import type { CatalogSummaryDto } from "../../types";
import { colorSwatchHex, formatDateVn, formatNumber, formatVnd } from "../../utils/format";

interface CatalogViewProps {
  catalog: CatalogSummaryDto[];
  onJumpToModel: (modelCode: string) => void;
}

export function CatalogView({ catalog, onJumpToModel }: CatalogViewProps) {
  const [search, setSearch] = useState("");

  const grouped = useMemo(() => {
    const q = search.trim().toLowerCase();
    const map = new Map<string, CatalogSummaryDto[]>();
    for (const item of catalog) {
      if (
        q &&
        !item.modelCode.toLowerCase().includes(q) &&
        !item.color.toLowerCase().includes(q)
      ) {
        continue;
      }
      const arr = map.get(item.modelCode) ?? [];
      arr.push(item);
      map.set(item.modelCode, arr);
    }
    return Array.from(map.entries()).map(([modelCode, colors]) => {
      const totalOrdered = colors.reduce((s, c) => s + c.totalOrdered, 0);
      const totalReceived = colors.reduce((s, c) => s + c.totalReceived, 0);
      const totalRemaining = colors.reduce((s, c) => s + c.totalRemaining, 0);
      const totalAmount = colors.reduce((s, c) => s + c.totalAmount, 0);
      const paidAmount = colors.reduce((s, c) => s + c.paidAmount, 0);
      const remainingAmount = colors.reduce((s, c) => s + c.remainingAmount, 0);
      const lotCount = colors.reduce((s, c) => s + c.lotCount, 0);
      return {
        modelCode,
        colors,
        totalOrdered,
        totalReceived,
        totalRemaining,
        totalAmount,
        paidAmount,
        remainingAmount,
        lotCount,
      };
    });
  }, [catalog, search]);

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0, gap: "12px" }}>
      <div className="glass-toolbar toolbar">
        <div className="toolbar-left">
          <div className="input-search-wrap">
            <Search size={14} className="input-search-icon" />
            <input
              type="text"
              className="input-field input-search"
              placeholder="Lọc theo mã mẫu hoặc màu sắc..."
              aria-label="Tìm mẫu sản phẩm"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search ? (
              <button
                type="button"
                className="btn-icon"
                aria-label="Xóa tìm mẫu"
                style={{ position: "absolute", right: "4px", width: "24px", height: "24px" }}
                onClick={() => setSearch("")}
              >
                <X size={13} />
              </button>
            ) : null}
          </div>
        </div>
        <span className="tabular" style={{ fontSize: "12.5px", color: "var(--text-tertiary)" }}>
          {grouped.length} mã mẫu · {catalog.length} biến thể màu
        </span>
      </div>

      <div
        style={{
          flex: 1,
          overflowY: "auto",
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(340px, 1fr))",
          gap: "12px",
          alignContent: "start",
          paddingBottom: "16px",
        }}
      >
        {grouped.map((g) => {
          const pct =
            g.totalOrdered > 0
              ? Math.min(100, Math.round((g.totalReceived / g.totalOrdered) * 100))
              : 0;
          return (
            <div
              key={g.modelCode}
              className="glass-panel"
              style={{
                borderRadius: "var(--radius-lg)",
                padding: "14px 16px",
                display: "flex",
                flexDirection: "column",
                gap: "10px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <div>
                  <strong style={{ fontSize: "16px" }}>{g.modelCode}</strong>
                  <div style={{ fontSize: "12px", color: "var(--text-tertiary)" }}>
                    {g.lotCount} lô · {g.colors.length} màu
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-glass"
                  style={{ height: "28px", fontSize: "12px", padding: "0 10px" }}
                  onClick={() => onJumpToModel(g.modelCode)}
                >
                  <span>Xem các lô</span>
                  <ArrowRight size={13} />
                </button>
              </div>

              <div className="progress-track">
                <div
                  className="progress-fill"
                  data-complete={g.totalRemaining <= 0}
                  style={{ width: `${pct}%` }}
                />
              </div>

              <div
                className="tabular"
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  fontSize: "12.5px",
                  color: "var(--text-secondary)",
                }}
              >
                <span>Đặt: {formatNumber(g.totalOrdered)}</span>
                <span>Nhập: {formatNumber(g.totalReceived)} ({pct}%)</span>
                <span
                  style={{
                    fontWeight: 600,
                    color: g.totalRemaining > 0 ? "var(--red)" : "var(--green)",
                  }}
                >
                  Thiếu: {formatNumber(g.totalRemaining)}
                </span>
              </div>

              {g.totalAmount > 0 ? (
                <div
                  className="tabular"
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: "12px",
                    color: "var(--text-secondary)",
                    background: "rgba(92, 98, 52, 0.06)",
                    padding: "6px 8px",
                    borderRadius: "var(--radius-sm)",
                  }}
                >
                  <span>Tổng: {formatVnd(g.totalAmount)}</span>
                  <span
                    style={{
                      fontWeight: 600,
                      color: g.remainingAmount > 0 ? "var(--red)" : "var(--green)",
                    }}
                  >
                    {g.remainingAmount > 0 ? `Nợ: ${formatVnd(g.remainingAmount)}` : "Đã TT đủ"}
                  </span>
                </div>
              ) : null}

              <div style={{ borderTop: "1px solid var(--border-hairline)", paddingTop: "8px", display: "flex", flexDirection: "column", gap: "6px" }}>
                {g.colors.map((c) => (
                  <div
                    key={`${c.modelCode}-${c.color}`}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      fontSize: "12.5px",
                    }}
                  >
                    <span style={{ display: "flex", alignItems: "center", gap: "7px" }}>
                      <span
                        className="color-dot"
                        style={{ backgroundColor: colorSwatchHex(c.color, c.colorHex) }}
                      />
                      <span>{c.color}</span>
                      <span style={{ color: "var(--text-tertiary)", fontSize: "11.5px" }}>
                        ({c.lotCount} lô · gần nhất {formatDateVn(c.lastOrderDate)})
                      </span>
                    </span>
                    <span className="tabular">
                      {formatNumber(c.totalReceived)}/{formatNumber(c.totalOrdered)}
                      {c.totalRemaining > 0 ? (
                        <span style={{ color: "var(--red)", fontWeight: 600 }}>
                          {" "}
                          (-{c.totalRemaining})
                        </span>
                      ) : null}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
