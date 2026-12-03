import { useState } from "react";
import { Check, CheckCircle2, ExternalLink, Link2, Wrench } from "lucide-react";
import { api } from "../../api";
import type { AnomalyDto, OrderLotDto, ReceivingEntryDto } from "../../types";
import { SpecularButton } from "../../components/LiquidPrimitives";
import { colorSwatchHex, formatDateVn, formatNumber } from "../../utils/format";

interface ReconciliationViewProps {
  lots: OrderLotDto[];
  receiving: ReceivingEntryDto[];
  anomalies: AnomalyDto[];
  onInspectLot: (lot: OrderLotDto) => void;
  onEditReceipt: (entry: ReceivingEntryDto) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}

export function ReconciliationView({
  lots,
  receiving,
  anomalies,
  onInspectLot,
  onEditReceipt,
  onRefresh,
  onToast,
}: ReconciliationViewProps) {
  const [selectedLotMap, setSelectedLotMap] = useState<Record<number, number>>({});
  const [showResolved, setShowResolved] = useState(false);

  const unlinkedEntries = receiving.filter((r) => r.lotId === null);
  const imbalancedLots = lots.filter((l) => l.hasSizeImbalance);

  const dupAnomalies = anomalies.filter(
    (a) => a.kind === "duplicate_size" && (showResolved || !a.resolved),
  );
  const otherAnomalies = anomalies.filter(
    (a) =>
      a.kind !== "duplicate_size" &&
      a.kind !== "unlinked_receipt" &&
      a.kind !== "unknown_lot_ref" &&
      (showResolved || !a.resolved),
  );

  const matchingLotsForReceipt = (entry: ReceivingEntryDto) => {
    const model = entry.modelCode.toUpperCase();
    const color = entry.color.toLowerCase();
    return lots.filter(
      (l) => l.modelCode.toUpperCase() === model && l.color.toLowerCase() === color,
    );
  };

  const handleLinkReceipt = async (entry: ReceivingEntryDto) => {
    const candidateLots = matchingLotsForReceipt(entry);
    const chosenId = selectedLotMap[entry.id] ?? candidateLots[0]?.id;
    if (!chosenId) {
      onToast("Vui lòng bấm Sửa để chọn lô đặt tương ứng.");
      return;
    }
    try {
      await api.updateReceivingEntry({
        id: entry.id,
        lotId: chosenId,
        orderCode: entry.orderCode,
        modelCode: entry.modelCode,
        color: entry.color,
        size: entry.size,
        qtyReceived: entry.qtyReceived,
        receivedDate: entry.receivedDate,
        notes: entry.notes,
      });
      await onRefresh();
      onToast(`Đã gắn phiếu nhập ${entry.modelCode} ${entry.color} vào lô đặt`);
    } catch (err) {
      onToast(`Lỗi gắn mã: ${String(err)}`);
    }
  };

  const handleFixDuplicateSize = async (anomaly: AnomalyDto) => {
    if (!anomaly.lotId) return;
    const lot = lots.find((l) => l.id === anomaly.lotId);
    const dupSize = lot?.sizes.find((s) => s.size.includes("(trùng"));
    if (!lot || !dupSize) {
      await api.resolveAnomaly(anomaly.id, true);
      await onRefresh();
      return;
    }
    try {
      await api.fixDuplicateSize(lot.id, dupSize.size, "L");
      await onRefresh();
      onToast(`Đã đổi "${dupSize.size}" thành size "L" cho lô ${lot.orderCode}`);
    } catch (err) {
      onToast(`Không thể tự đổi thành L: ${String(err)}. Hãy mở chi tiết lô để sửa.`);
    }
  };

  const handleToggleAnomaly = async (a: AnomalyDto) => {
    try {
      await api.resolveAnomaly(a.id, !a.resolved);
      await onRefresh();
    } catch (err) {
      onToast(`Lỗi cập nhật cảnh báo: ${String(err)}`);
    }
  };

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "14px",
        flex: 1,
        overflowY: "auto",
        paddingBottom: "16px",
      }}
    >
      {/* Section 1: Unlinked Receiving Entries */}
      <section className="glass-panel" style={{ borderRadius: "var(--radius-lg)", padding: "16px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "10px" }}>
          <div>
            <h3 style={{ margin: 0, fontSize: "15px" }}>
              Phiếu nhập chưa gắn mã đặt ({unlinkedEntries.length})
            </h3>
            <p style={{ margin: "2px 0 0", fontSize: "12.5px", color: "var(--text-tertiary)" }}>
              Các đợt hàng đã nhận từ xưởng nhưng sheet cũ để trống mã đặt hoặc sai mã lô.
            </p>
          </div>
        </div>

        {unlinkedEntries.length === 0 ? (
          <div style={{ display: "flex", alignItems: "center", gap: "8px", color: "var(--green)", fontSize: "13px" }}>
            <CheckCircle2 size={16} />
            <span>Tất cả phiếu nhập đã được gắn đúng mã đặt hàng.</span>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {unlinkedEntries.map((entry) => {
              const matches = matchingLotsForReceipt(entry);
              const selectedId = selectedLotMap[entry.id] ?? matches[0]?.id ?? "";
              return (
                <div
                  key={entry.id}
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "10px",
                    padding: "10px 12px",
                    borderRadius: "var(--radius-md)",
                    border: "1px solid var(--border-hairline)",
                    background: "var(--bg-input)",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    <span
                      className="color-dot"
                      style={{ backgroundColor: colorSwatchHex(entry.color, entry.colorHex) }}
                    />
                    <div>
                      <strong>
                        {entry.modelCode} · {entry.color} · Size {entry.size}
                      </strong>{" "}
                      <span className="tabular" style={{ color: "var(--green)", fontWeight: 600 }}>
                        +{formatNumber(entry.qtyReceived)}c
                      </span>
                      <div style={{ fontSize: "12px", color: "var(--text-tertiary)" }}>
                        Ngày nhập: {formatDateVn(entry.receivedDate)}
                        {entry.orderCode ? ` · Mã ghi: ${entry.orderCode}` : ""}
                        {entry.notes ? ` · ${entry.notes}` : ""}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    {matches.length > 0 ? (
                      <>
                        <select
                          className="select-field"
                          aria-label={`Chọn lô đặt cho phiếu ${entry.modelCode} ${entry.color}`}
                          value={selectedId}
                          onChange={(e) =>
                            setSelectedLotMap((prev) => ({
                              ...prev,
                              [entry.id]: Number(e.target.value),
                            }))
                          }
                        >
                          {matches.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.orderCode} ({formatDateVn(m.orderDate)}) · còn thiếu{" "}
                              {m.totalRemaining}c
                            </option>
                          ))}
                        </select>
                        <SpecularButton
                          variant="primary"
                          onClick={() => handleLinkReceipt(entry)}
                        >
                          <Link2 size={14} />
                          <span>Gắn lô</span>
                        </SpecularButton>
                      </>
                    ) : null}
                    <SpecularButton onClick={() => onEditReceipt(entry)}>Sửa</SpecularButton>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 2: Size Imbalance Lots */}
      <section className="glass-panel" style={{ borderRadius: "var(--radius-lg)", padding: "16px" }}>
        <div style={{ marginBottom: "10px" }}>
          <h3 style={{ margin: 0, fontSize: "15px" }}>
            Lô bị lệch size ({imbalancedLots.length})
          </h3>
          <p style={{ margin: "2px 0 0", fontSize: "12.5px", color: "var(--text-tertiary)" }}>
            Các lô có size bị nhập dư trong khi size khác vẫn đang thiếu (thường do nhập nhầm size khi ghi phiếu).
          </p>
        </div>

        {imbalancedLots.length === 0 ? (
          <div style={{ display: "flex", alignItems: "center", gap: "8px", color: "var(--green)", fontSize: "13px" }}>
            <CheckCircle2 size={16} />
            <span>Không có lô nào bị lệch cơ cấu size.</span>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {imbalancedLots.map((lot) => (
              <div
                key={lot.id}
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "10px",
                  padding: "10px 12px",
                  borderRadius: "var(--radius-md)",
                  border: "1px solid var(--border-hairline)",
                  background: "var(--bg-input)",
                }}
              >
                <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <span className="code-tag">{lot.orderCode}</span>
                    <strong>
                      {lot.modelCode} · {lot.color}
                    </strong>
                    <span style={{ fontSize: "12px", color: "var(--text-tertiary)" }}>
                      ({formatDateVn(lot.orderDate)})
                    </span>
                  </div>
                  <div className="size-pills">
                    {lot.sizes.map((sz) => (
                      <span
                        key={sz.id}
                        className="size-pill"
                        data-state={
                          sz.qtyRemaining === 0
                            ? "ok"
                            : sz.qtyRemaining > 0
                              ? "short"
                              : "over"
                        }
                      >
                        <strong>{sz.size}</strong>
                        <span>
                          {sz.qtyReceived}/{sz.qtyOrdered} (thiếu {sz.qtyRemaining})
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
                <SpecularButton onClick={() => onInspectLot(lot)}>
                  <ExternalLink size={14} />
                  <span>Mở chi tiết để sửa phiếu</span>
                </SpecularButton>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Section 3: Duplicate Sizes & Sheet Mismatches */}
      <section className="glass-panel" style={{ borderRadius: "var(--radius-lg)", padding: "16px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "10px" }}>
          <div>
            <h3 style={{ margin: 0, fontSize: "15px" }}>
              Cảnh báo từ dữ liệu CSV ({dupAnomalies.length + otherAnomalies.length})
            </h3>
            <p style={{ margin: "2px 0 0", fontSize: "12.5px", color: "var(--text-tertiary)" }}>
              Phát hiện trùng dòng size hoặc chênh lệch công thức giữa 2 sheet Google cũ.
            </p>
          </div>
          <SpecularButton onClick={() => setShowResolved((v) => !v)}>
            {showResolved ? "Ẩn mục đã xử lý" : "Hiện cả mục đã xử lý"}
          </SpecularButton>
        </div>

        {dupAnomalies.length === 0 && otherAnomalies.length === 0 ? (
          <div style={{ display: "flex", alignItems: "center", gap: "8px", color: "var(--green)", fontSize: "13px" }}>
            <CheckCircle2 size={16} />
            <span>Không còn cảnh báo nào chưa xử lý.</span>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {[...dupAnomalies, ...otherAnomalies].map((a) => {
              const targetLot = a.lotId ? lots.find((l) => l.id === a.lotId) : undefined;
              return (
                <div
                  key={a.id}
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "10px",
                    padding: "10px 12px",
                    borderRadius: "var(--radius-md)",
                    border: "1px solid var(--border-hairline)",
                    background: "var(--bg-input)",
                    opacity: a.resolved ? 0.58 : 1,
                  }}
                >
                  <div style={{ flex: 1, minWidth: "240px" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <span
                        className={
                          a.severity === "warning" ? "badge badge-amber" : "badge badge-slate"
                        }
                      >
                        {a.kind === "duplicate_size"
                          ? "Trùng size"
                          : a.kind === "sheet_mismatch"
                            ? "Lệch công thức cũ"
                            : "Thiếu ngày"}
                      </span>
                      <strong>{a.summary}</strong>
                    </div>
                    <p style={{ margin: "4px 0 0", fontSize: "12.5px", color: "var(--text-secondary)" }}>
                      {a.details}
                    </p>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    {a.kind === "duplicate_size" && !a.resolved ? (
                      <SpecularButton
                        variant="primary"
                        onClick={() => handleFixDuplicateSize(a)}
                      >
                        <Wrench size={13} />
                        <span>Đổi dòng trùng thành size L</span>
                      </SpecularButton>
                    ) : null}
                    {targetLot ? (
                      <SpecularButton onClick={() => onInspectLot(targetLot)}>
                        Xem lô
                      </SpecularButton>
                    ) : null}
                    <SpecularButton onClick={() => handleToggleAnomaly(a)}>
                      <Check size={14} />
                      <span>{a.resolved ? "Mở lại" : "Đã xử lý"}</span>
                    </SpecularButton>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
