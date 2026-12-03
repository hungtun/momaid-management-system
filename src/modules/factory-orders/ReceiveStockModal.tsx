import { useEffect, useMemo, useState } from "react";
import { CheckCheck, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { api } from "../../api";
import type { CatalogOptionsDto, OrderLotDto, ReceiveLineInput } from "../../types";
import { LiquidSegmented, SpecularButton } from "../../components/LiquidPrimitives";
import { LiquidSelect, type LiquidSelectOption } from "../../components/LiquidSelect";
import { colorSwatchHex, formatNumber, todayIso } from "../../utils/format";

interface ReceiveStockModalProps {
  open: boolean;
  targetLot: OrderLotDto | null;
  allLots: OrderLotDto[];
  options: CatalogOptionsDto;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onToast: (msg: string) => void;
}

type ReceiveMode = "by_order" | "unlinked";

function keyFor(lotId: number, size: string): string {
  return `${lotId}::${size}`;
}

function emptyFreeLine(): ReceiveLineInput {
  return {
    lotId: null,
    orderCode: "",
    modelCode: "",
    color: "",
    size: "S",
    qtyReceived: 0,
    notes: "",
  };
}

export function ReceiveStockModal({
  open,
  targetLot,
  allLots,
  options,
  onClose,
  onSaved,
  onToast,
}: ReceiveStockModalProps) {
  const [mode, setMode] = useState<ReceiveMode>("by_order");
  const [receivedDate, setReceivedDate] = useState(todayIso());
  const [selectedOrderCode, setSelectedOrderCode] = useState("");
  const [batchNote, setBatchNote] = useState("");
  const [hideCompleted, setHideCompleted] = useState(false);
  const [qtyMap, setQtyMap] = useState<Record<string, number>>({});
  const [freeLines, setFreeLines] = useState<ReceiveLineInput[]>([emptyFreeLine()]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const orderGroups = useMemo(() => {
    const grouped = new Map<
      string,
      {
        orderCode: string;
        lots: OrderLotDto[];
        totalRemaining: number;
        latestDate: string;
      }
    >();
    for (const lot of allLots) {
      const existing = grouped.get(lot.orderCode);
      if (existing) {
        existing.lots.push(lot);
        existing.totalRemaining += Math.max(0, lot.totalRemaining);
        if (lot.orderDate > existing.latestDate) existing.latestDate = lot.orderDate;
      } else {
        grouped.set(lot.orderCode, {
          orderCode: lot.orderCode,
          lots: [lot],
          totalRemaining: Math.max(0, lot.totalRemaining),
          latestDate: lot.orderDate,
        });
      }
    }
    return Array.from(grouped.values()).sort((a, b) => {
      const na = Number.parseInt(a.orderCode.replace(/\D/g, ""), 10) || 0;
      const nb = Number.parseInt(b.orderCode.replace(/\D/g, ""), 10) || 0;
      return nb - na || b.latestDate.localeCompare(a.latestDate);
    });
  }, [allLots]);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setMode("by_order");
    setReceivedDate(todayIso());
    setBatchNote("");
    setHideCompleted(false);
    setQtyMap({});
    setFreeLines([emptyFreeLine()]);

    if (targetLot) {
      setSelectedOrderCode(targetLot.orderCode);
    } else {
      const firstOpenGroup =
        orderGroups.find((g) => g.totalRemaining > 0) ?? orderGroups[0];
      setSelectedOrderCode(firstOpenGroup?.orderCode ?? "");
    }
  }, [open, targetLot, orderGroups]);

  const lotsInOrder = useMemo(() => {
    const group = orderGroups.find((g) => g.orderCode === selectedOrderCode);
    if (!group) return [];
    const list = [...group.lots];
    if (targetLot && targetLot.orderCode === selectedOrderCode) {
      list.sort((a, b) => {
        if (a.id === targetLot.id) return -1;
        if (b.id === targetLot.id) return 1;
        return a.id - b.id;
      });
    }
    return list;
  }, [orderGroups, selectedOrderCode, targetLot]);

  const visibleLots = useMemo(() => {
    if (!hideCompleted) return lotsInOrder;
    return lotsInOrder.filter((l) => !l.isDone && l.totalRemaining > 0);
  }, [lotsInOrder, hideCompleted]);

  const summary = useMemo(() => {
    if (mode === "unlinked") {
      const active = freeLines.filter((l) => l.qtyReceived > 0);
      return {
        lineCount: active.length,
        totalQty: active.reduce((s, l) => s + l.qtyReceived, 0),
      };
    }
    let lineCount = 0;
    let totalQty = 0;
    for (const lot of lotsInOrder) {
      for (const sz of lot.sizes) {
        if (sz.isExtraSize && sz.qtyOrdered === 0) continue;
        const val = qtyMap[keyFor(lot.id, sz.size)] ?? 0;
        if (val > 0) {
          lineCount += 1;
          totalQty += val;
        }
      }
    }
    return { lineCount, totalQty };
  }, [mode, freeLines, lotsInOrder, qtyMap]);

  const orderGroupOptions = useMemo<LiquidSelectOption[]>(
    () =>
      orderGroups.map((g) => ({
        value: g.orderCode,
        label: `${g.orderCode} · ${g.lots.length} mẫu`,
        description:
          g.totalRemaining > 0
            ? `Còn thiếu ${formatNumber(g.totalRemaining)}c`
            : "Đã đủ hàng",
      })),
    [orderGroups],
  );

  if (!open) return null;

  const handleOrderChange = (nextCode: string) => {
    setSelectedOrderCode(nextCode);
    setQtyMap({});
    setError(null);
  };

  const setSizeQty = (lotId: number, size: string, value: number) => {
    const clean = Number.isFinite(value) ? Math.max(0, value) : 0;
    setQtyMap((prev) => ({ ...prev, [keyFor(lotId, size)]: clean }));
  };

  const fillLotRemaining = (lot: OrderLotDto) => {
    setQtyMap((prev) => {
      const next = { ...prev };
      for (const sz of lot.sizes) {
        if (sz.isExtraSize && sz.qtyOrdered === 0) continue;
        next[keyFor(lot.id, sz.size)] = Math.max(0, sz.qtyRemaining);
      }
      return next;
    });
  };

  const clearLotQty = (lot: OrderLotDto) => {
    setQtyMap((prev) => {
      const next = { ...prev };
      for (const sz of lot.sizes) {
        delete next[keyFor(lot.id, sz.size)];
      }
      return next;
    });
  };

  const fillOrderRemaining = () => {
    const next: Record<string, number> = {};
    for (const lot of lotsInOrder) {
      if (lot.isDone) continue;
      for (const sz of lot.sizes) {
        if (sz.isExtraSize && sz.qtyOrdered === 0) continue;
        const rem = Math.max(0, sz.qtyRemaining);
        if (rem > 0) next[keyFor(lot.id, sz.size)] = rem;
      }
    }
    setQtyMap(next);
  };

  const resetOrderToZero = () => {
    setQtyMap({});
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    let payloadLines: ReceiveLineInput[] = [];
    if (mode === "by_order") {
      const note = batchNote.trim();
      for (const lot of lotsInOrder) {
        for (const sz of lot.sizes) {
          if (sz.isExtraSize && sz.qtyOrdered === 0) continue;
          const qty = qtyMap[keyFor(lot.id, sz.size)] ?? 0;
          if (qty > 0) {
            payloadLines.push({
              lotId: lot.id,
              orderCode: lot.orderCode,
              modelCode: lot.modelCode,
              color: lot.color,
              size: sz.size,
              qtyReceived: qty,
              notes: note,
            });
          }
        }
      }
      if (payloadLines.length === 0) {
        setError("Vui lòng nhập số lượng lớn hơn 0 cho ít nhất 1 size.");
        return;
      }
    } else {
      payloadLines = freeLines.filter((l) => l.qtyReceived > 0);
      if (payloadLines.length === 0) {
        setError("Vui lòng nhập số lượng lớn hơn 0 cho ít nhất 1 dòng.");
        return;
      }
    }

    setSaving(true);
    try {
      const ids = await api.createReceivingBatch({
        receivedDate,
        lines: payloadLines,
      });
      await onSaved();
      const total = payloadLines.reduce((s, l) => s + l.qtyReceived, 0);
      onToast(
        `Đã ghi nhận ${formatNumber(total)} chiếc (${ids.length} dòng nhập)`,
      );
      onClose();
    } catch (err) {
      setError(String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="backdrop-center">
      <button
        type="button"
        className="backdrop-scrim"
        aria-label="Đóng ghi nhận nhập hàng"
        onClick={onClose}
      />
      <form
        className="glass-modal modal-card modal-card-lg"
        role="dialog"
        aria-modal="true"
        aria-label="Ghi nhận nhập hàng từ xưởng"
        onSubmit={handleSubmit}
      >
        <div className="modal-header">
          <div>
            <h2 style={{ margin: 0, fontSize: "17px" }}>
              {mode === "by_order" && selectedOrderCode
                ? `Ghi phiếu nhập · Đơn ${selectedOrderCode}`
                : "Ghi phiếu nhập hàng mới"}
            </h2>
            <span style={{ fontSize: "12px", color: "var(--text-tertiary)" }}>
              Hiển thị tất cả mẫu trong đơn — chỉ cần gõ số lượng vào size có hàng về, còn lại để 0
            </span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <LiquidSegmented
              ariaLabel="Chế độ nhập hàng"
              value={mode}
              onChange={(m) => {
                setMode(m);
                setError(null);
              }}
              options={[
                { value: "by_order", label: "Theo mã đặt" },
                { value: "unlinked", label: "Nhập lẻ / Chưa gắn mã" },
              ]}
            />
            <button
              type="button"
              className="btn-icon"
              aria-label="Đóng hộp thoại nhập hàng"
              onClick={onClose}
            >
              <X size={17} />
            </button>
          </div>
        </div>

        <div className="modal-body">
          {error ? <div className="error-banner">{error}</div> : null}

          {mode === "by_order" ? (
            <>
              <div className="receive-top-grid">
                <div className="field-group">
                  <label className="field-label" htmlFor="rec-order-code">
                    Chọn mã đặt hàng
                  </label>
                  <LiquidSelect
                    id="rec-order-code"
                    fullWidth
                    ariaLabel="Chọn mã đặt hàng"
                    value={selectedOrderCode}
                    onChange={handleOrderChange}
                    disabled={orderGroups.length === 0}
                    placeholder="Chưa có đơn đặt nào"
                    options={orderGroupOptions}
                  />
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="rec-date">
                    Ngày nhập hàng
                  </label>
                  <input
                    id="rec-date"
                    type="date"
                    className="input-field"
                    value={receivedDate}
                    onChange={(e) => setReceivedDate(e.target.value)}
                    required
                  />
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="rec-batch-note">
                    Ghi chú đợt nhập (tùy chọn)
                  </label>
                  <input
                    id="rec-batch-note"
                    type="text"
                    className="input-field"
                    placeholder="VD: Giao đợt 1 qua GHTK..."
                    value={batchNote}
                    onChange={(e) => setBatchNote(e.target.value)}
                  />
                </div>
              </div>

              {lotsInOrder.length > 0 ? (
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "8px",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <span style={{ fontSize: "12.5px", color: "var(--text-secondary)" }}>
                      <strong>{lotsInOrder.length}</strong> mẫu trong đơn{" "}
                      <span className="code-tag">{selectedOrderCode}</span>
                    </span>
                    <button
                      type="button"
                      className="btn-glass"
                      aria-pressed={hideCompleted}
                      style={{
                        height: "26px",
                        fontSize: "12px",
                        padding: "0 10px",
                        background: hideCompleted ? "var(--accent-soft)" : undefined,
                        color: hideCompleted ? "var(--accent-text)" : undefined,
                      }}
                      onClick={() => setHideCompleted((v) => !v)}
                    >
                      {hideCompleted ? "Đang ẩn mẫu đã đủ" : "Ẩn mẫu đã đủ"}
                    </button>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                    <SpecularButton
                      style={{ height: "28px", fontSize: "12px", padding: "0 10px" }}
                      onClick={fillOrderRemaining}
                    >
                      <CheckCheck size={13} />
                      <span>Điền đủ cả đơn</span>
                    </SpecularButton>
                    <SpecularButton
                      style={{ height: "28px", fontSize: "12px", padding: "0 10px" }}
                      onClick={resetOrderToZero}
                    >
                      <RotateCcw size={13} />
                      <span>Đặt lại về 0</span>
                    </SpecularButton>
                  </div>
                </div>
              ) : null}

              {visibleLots.length === 0 ? (
                <div className="empty-state" style={{ padding: "28px 16px" }}>
                  <p style={{ margin: 0, fontWeight: 600, color: "var(--text-primary)" }}>
                    {lotsInOrder.length === 0
                      ? "Chưa có lô đặt nào để nhập hàng"
                      : "Tất cả mẫu trong đơn này đã nhập đủ"}
                  </p>
                  {hideCompleted && lotsInOrder.length > 0 ? (
                    <SpecularButton onClick={() => setHideCompleted(false)}>
                      Hiện tất cả {lotsInOrder.length} mẫu
                    </SpecularButton>
                  ) : null}
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                  {visibleLots.map((lot) => {
                    const orderedSizes = lot.sizes.filter(
                      (s) => !(s.isExtraSize && s.qtyOrdered === 0),
                    );
                    const lotTypedSum = orderedSizes.reduce(
                      (s, sz) => s + (qtyMap[keyFor(lot.id, sz.size)] ?? 0),
                      0,
                    );
                    const isFocused = targetLot?.id === lot.id;

                    return (
                      <div
                        key={lot.id}
                        className="receive-lot-card"
                        data-focused={isFocused}
                      >
                        <div className="receive-lot-head">
                          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                            <span
                              className="color-dot"
                              style={{ backgroundColor: colorSwatchHex(lot.color, lot.colorHex) }}
                            />
                            <strong style={{ fontSize: "14px" }}>
                              {lot.modelCode} · {lot.color}
                            </strong>
                            {lot.isDone ? (
                              <span className="badge badge-green">Đã chốt</span>
                            ) : lot.totalRemaining > 0 ? (
                              <span className="badge badge-red">
                                Thiếu {formatNumber(lot.totalRemaining)}c
                              </span>
                            ) : lot.totalRemaining < 0 ? (
                              <span className="badge badge-amber">
                                Dư {formatNumber(Math.abs(lot.totalRemaining))}c
                              </span>
                            ) : (
                              <span className="badge badge-green">Đủ hàng</span>
                            )}
                            {lotTypedSum > 0 ? (
                              <span className="badge badge-slate tabular">
                                Nhập +{formatNumber(lotTypedSum)}c
                              </span>
                            ) : null}
                          </div>

                          <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                            {lot.totalRemaining > 0 ? (
                              <button
                                type="button"
                                className="btn-glass"
                                style={{ height: "24px", fontSize: "11.5px", padding: "0 9px" }}
                                onClick={() => fillLotRemaining(lot)}
                              >
                                Đủ
                              </button>
                            ) : null}
                            {lotTypedSum > 0 ? (
                              <button
                                type="button"
                                className="btn-glass"
                                style={{ height: "24px", fontSize: "11.5px", padding: "0 9px" }}
                                onClick={() => clearLotQty(lot)}
                              >
                                Về 0
                              </button>
                            ) : null}
                          </div>
                        </div>

                        <div className="receive-size-grid">
                          {orderedSizes.map((sz) => {
                            const k = keyFor(lot.id, sz.size);
                            const inputId = `rec-qty-${lot.id}-${sz.id}`;
                            const qty = qtyMap[k] ?? 0;
                            const nextRemaining = sz.qtyRemaining - qty;

                            return (
                              <div
                                key={sz.id}
                                className="receive-size-cell"
                                data-active={qty > 0}
                              >
                                <label
                                  htmlFor={inputId}
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "space-between",
                                    fontSize: "12px",
                                    cursor: "pointer",
                                  }}
                                >
                                  <strong>Size {sz.size}</strong>
                                  <span
                                    className="tabular"
                                    style={{
                                      fontSize: "11px",
                                      fontWeight: 600,
                                      color:
                                        sz.qtyRemaining > 0
                                          ? "var(--red)"
                                          : sz.qtyRemaining < 0
                                            ? "var(--amber)"
                                            : "var(--green)",
                                    }}
                                  >
                                    {sz.qtyRemaining > 0
                                      ? `thiếu ${sz.qtyRemaining}`
                                      : sz.qtyRemaining < 0
                                        ? `dư ${Math.abs(sz.qtyRemaining)}`
                                        : "đủ"}
                                  </span>
                                </label>

                                <input
                                  id={inputId}
                                  type="number"
                                  min={0}
                                  className="input-field tabular"
                                  value={qty}
                                  onFocus={(e) => e.currentTarget.select()}
                                  onChange={(e) =>
                                    setSizeQty(
                                      lot.id,
                                      sz.size,
                                      Number.parseInt(e.target.value, 10) || 0,
                                    )
                                  }
                                />

                                <span
                                  className="tabular"
                                  style={{
                                    fontSize: "11px",
                                    color:
                                      qty > 0
                                        ? nextRemaining > 0
                                          ? "var(--red)"
                                          : nextRemaining < 0
                                            ? "var(--amber)"
                                            : "var(--green)"
                                        : "var(--text-tertiary)",
                                    fontWeight: qty > 0 ? 600 : 400,
                                  }}
                                >
                                  {qty > 0
                                    ? `Còn: ${sz.qtyRemaining} → ${nextRemaining}`
                                    : `Đặt ${sz.qtyOrdered} · Đã ${sz.qtyReceived}`}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              <div className="field-group" style={{ maxWidth: "200px" }}>
                <label className="field-label" htmlFor="rec-free-date">
                  Ngày nhập hàng
                </label>
                <input
                  id="rec-free-date"
                  type="date"
                  className="input-field"
                  value={receivedDate}
                  onChange={(e) => setReceivedDate(e.target.value)}
                  required
                />
              </div>

              <datalist id="rec-models">
                {options.modelCodes.map((m) => (
                  <option key={m} value={m} />
                ))}
              </datalist>
              <datalist id="rec-colors">
                {options.colors.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>

              {freeLines.map((line, idx) => (
                <div key={idx} className="receive-free-grid">
                  <input
                    type="text"
                    list="rec-models"
                    className="input-field"
                    placeholder="Mẫu (VD: MMS)"
                    aria-label={`Mẫu dòng ${idx + 1}`}
                    value={line.modelCode}
                    onChange={(e) =>
                      setFreeLines((p) =>
                        p.map((l, i) =>
                          i === idx ? { ...l, modelCode: e.target.value.toUpperCase() } : l,
                        ),
                      )
                    }
                    required
                  />
                  <input
                    type="text"
                    list="rec-colors"
                    className="input-field"
                    placeholder="Màu (VD: Đen)"
                    aria-label={`Màu dòng ${idx + 1}`}
                    value={line.color}
                    onChange={(e) =>
                      setFreeLines((p) =>
                        p.map((l, i) => (i === idx ? { ...l, color: e.target.value } : l)),
                      )
                    }
                    required
                  />
                  <input
                    type="text"
                    className="input-field"
                    placeholder="Size"
                    aria-label={`Size dòng ${idx + 1}`}
                    value={line.size}
                    onChange={(e) =>
                      setFreeLines((p) =>
                        p.map((l, i) => (i === idx ? { ...l, size: e.target.value } : l)),
                      )
                    }
                    required
                  />
                  <input
                    type="number"
                    min={0}
                    className="input-field tabular"
                    placeholder="SL"
                    aria-label={`Số lượng dòng ${idx + 1}`}
                    value={line.qtyReceived}
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) =>
                      setFreeLines((p) =>
                        p.map((l, i) =>
                          i === idx
                            ? { ...l, qtyReceived: Number.parseInt(e.target.value, 10) || 0 }
                            : l,
                        ),
                      )
                    }
                    required
                  />
                  <input
                    type="text"
                    className="input-field"
                    placeholder="Ghi chú..."
                    aria-label={`Ghi chú dòng ${idx + 1}`}
                    value={line.notes}
                    onChange={(e) =>
                      setFreeLines((p) =>
                        p.map((l, i) => (i === idx ? { ...l, notes: e.target.value } : l)),
                      )
                    }
                  />
                  {freeLines.length > 1 ? (
                    <button
                      type="button"
                      className="btn-icon"
                      style={{ color: "var(--red)" }}
                      aria-label={`Xóa dòng ${idx + 1}`}
                      onClick={() => setFreeLines((p) => p.filter((_, i) => i !== idx))}
                    >
                      <Trash2 size={14} />
                    </button>
                  ) : (
                    <span />
                  )}
                </div>
              ))}

              <SpecularButton
                style={{ alignSelf: "flex-start" }}
                onClick={() => setFreeLines((prev) => [...prev, emptyFreeLine()])}
              >
                <Plus size={14} />
                <span>Thêm dòng nhập lẻ</span>
              </SpecularButton>
            </div>
          )}
        </div>

        <div className="modal-footer">
          <span className="tabular" style={{ fontSize: "13px", color: "var(--text-secondary)" }}>
            {summary.lineCount > 0 ? (
              <>
                Sẽ lưu:{" "}
                <strong style={{ color: "var(--text-primary)" }}>
                  +{formatNumber(summary.totalQty)} chiếc
                </strong>{" "}
                ({summary.lineCount} dòng)
              </>
            ) : (
              "Chưa nhập số lượng nào (mặc định 0 sẽ được bỏ qua)"
            )}
          </span>
          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <SpecularButton onClick={onClose}>Hủy</SpecularButton>
            <SpecularButton type="submit" variant="primary" disabled={saving}>
              {saving ? "Đang lưu..." : "Lưu phiếu nhập"}
            </SpecularButton>
          </div>
        </div>
      </form>
    </div>
  );
}
