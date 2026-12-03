import { useEffect, useState } from "react";
import { Plus, Trash2, X } from "lucide-react";
import { api } from "../../api";
import type { CatalogOptionsDto, CreateLotItemInput, PaymentStatus } from "../../types";
import { ColorInput } from "../../components/ColorInput";
import { SpecularButton } from "../../components/LiquidPrimitives";
import { formatNumber, formatVnd, parseVndInput, todayIso } from "../../utils/format";

interface CreateOrderModalProps {
  open: boolean;
  options: CatalogOptionsDto;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onToast: (msg: string) => void;
}

function emptyItem(): CreateLotItemInput {
  return {
    modelCode: "",
    color: "",
    colorHex: "",
    paymentStatus: "unpaid",
    unitPrice: 0,
    totalAmount: 0,
    paidAmount: 0,
    notes: "",
    sizes: [
      { size: "S", qtyOrdered: 30 },
      { size: "M", qtyOrdered: 30 },
      { size: "L", qtyOrdered: 30 },
    ],
  };
}

function lotQtySum(sizes: { qtyOrdered: number }[]): number {
  return sizes.reduce((sum, s) => sum + (s.qtyOrdered || 0), 0);
}

function suggestPayStatus(
  totalAmount: number,
  paidAmount: number,
  current: PaymentStatus,
): PaymentStatus {
  if (totalAmount > 0 && paidAmount >= totalAmount) return "paid";
  if (paidAmount > 0 && current === "unpaid") return "deposited";
  if (paidAmount === 0 && totalAmount > 0 && current === "paid") return "unpaid";
  return current;
}

export function CreateOrderModal({
  open,
  options,
  onClose,
  onSaved,
  onToast,
}: CreateOrderModalProps) {
  const [orderCode, setOrderCode] = useState("");
  const [orderDate, setOrderDate] = useState(todayIso());
  const [items, setItems] = useState<CreateLotItemInput[]>([emptyItem()]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setOrderDate(todayIso());
    setItems([emptyItem()]);
    api
      .getNextOrderCode()
      .then((next) => setOrderCode(next))
      .catch(() => setOrderCode("mm1"));
  }, [open]);

  if (!open) return null;

  const updateItem = (idx: number, patch: Partial<CreateLotItemInput>) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  };

  const applyPreset = (idx: number, preset: "sml" | "fs") => {
    if (preset === "fs") {
      updateItem(idx, { sizes: [{ size: "Freesize", qtyOrdered: 50 }] });
    } else {
      updateItem(idx, {
        sizes: [
          { size: "S", qtyOrdered: 30 },
          { size: "M", qtyOrdered: 30 },
          { size: "L", qtyOrdered: 30 },
        ],
      });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      const ids = await api.createBatchOrder({
        orderCode,
        orderDate,
        items,
      });
      await onSaved();
      onToast(`Đã tạo ${ids.length} lô trong đơn ${orderCode}`);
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
        aria-label="Đóng tạo đơn đặt"
        onClick={onClose}
      />
      <form
        className="glass-modal modal-card"
        role="dialog"
        aria-label="Tạo đơn đặt xưởng mới"
        onSubmit={handleSubmit}
      >
        <div className="modal-header">
          <div>
            <h2 style={{ margin: 0, fontSize: "17px" }}>Tạo đơn đặt xưởng mới</h2>
            <span style={{ fontSize: "12px", color: "var(--text-tertiary)" }}>
              Có thể thêm nhiều mẫu/màu chung 1 mã đặt hàng
            </span>
          </div>
          <button type="button" className="btn-icon" aria-label="Đóng hộp thoại" onClick={onClose}>
            <X size={17} />
          </button>
        </div>

        <div className="modal-body">
          {error ? <div className="error-banner">{error}</div> : null}

          <div className="form-grid-2">
            <div className="field-group">
              <label className="field-label" htmlFor="create-order-code">
                Mã đặt
              </label>
              <input
                id="create-order-code"
                type="text"
                list="order-codes-list"
                className="input-field"
                value={orderCode}
                onChange={(e) => setOrderCode(e.target.value)}
                required
              />
              <datalist id="order-codes-list">
                {options.orderCodes.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="create-order-date">
                Ngày đặt
              </label>
              <input
                id="create-order-date"
                type="date"
                className="input-field"
                value={orderDate}
                onChange={(e) => setOrderDate(e.target.value)}
                required
              />
            </div>
          </div>

          <datalist id="model-codes-list">
            {options.modelCodes.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
          <datalist id="colors-list">
            {options.colors.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>

          {items.map((item, idx) => (
            <div
              key={idx}
              style={{
                padding: "12px",
                borderRadius: "var(--radius-md)",
                border: "1px solid var(--border-hairline)",
                background: "var(--bg-input)",
                display: "flex",
                flexDirection: "column",
                gap: "10px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <strong style={{ fontSize: "13px" }}>Mẫu #{idx + 1}</strong>
                <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                  <button
                    type="button"
                    className="btn-glass"
                    style={{ height: "24px", fontSize: "11.5px", padding: "0 8px" }}
                    onClick={() => applyPreset(idx, "sml")}
                  >
                    S / M / L
                  </button>
                  <button
                    type="button"
                    className="btn-glass"
                    style={{ height: "24px", fontSize: "11.5px", padding: "0 8px" }}
                    onClick={() => applyPreset(idx, "fs")}
                  >
                    Freesize
                  </button>
                  {items.length > 1 ? (
                    <button
                      type="button"
                      className="btn-icon"
                      aria-label={`Xóa mẫu #${idx + 1}`}
                      style={{ color: "var(--red)" }}
                      onClick={() => setItems((p) => p.filter((_, i) => i !== idx))}
                    >
                      <Trash2 size={14} />
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="form-grid-3">
                <div className="field-group">
                  <label className="field-label" htmlFor={`m-${idx}`}>
                    Mẫu
                  </label>
                  <input
                    id={`m-${idx}`}
                    type="text"
                    list="model-codes-list"
                    className="input-field"
                    aria-label={`Mã mẫu #${idx + 1}`}
                    placeholder="VD: MMS"
                    value={item.modelCode}
                    onChange={(e) => updateItem(idx, { modelCode: e.target.value.toUpperCase() })}
                    required
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor={`c-${idx}`}>
                    Màu (Chữ + RGB)
                  </label>
                  <ColorInput
                    id={`c-${idx}`}
                    listId="colors-list"
                    value={item.color}
                    colorHex={item.colorHex}
                    savedSwatches={options.colorSwatches}
                    textAriaLabel={`Màu sắc #${idx + 1}`}
                    pickerAriaLabel={`Chọn mã màu RGB #${idx + 1}`}
                    placeholder="VD: Đen, Xanh bơ..."
                    onChangeText={(nextText) => updateItem(idx, { color: nextText })}
                    onChangeHex={(nextHex) => updateItem(idx, { colorHex: nextHex })}
                    required
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor={`p-${idx}`}>
                    Thanh toán
                  </label>
                  <select
                    id={`p-${idx}`}
                    className="select-field"
                    value={item.paymentStatus}
                    onChange={(e) =>
                      updateItem(idx, { paymentStatus: e.target.value as PaymentStatus })
                    }
                  >
                    <option value="unpaid">Chưa thanh toán</option>
                    <option value="deposited">Đã cọc</option>
                    <option value="partial">Thanh toán 1 phần</option>
                    <option value="paid">Đã thanh toán</option>
                  </select>
                </div>
              </div>

              <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "flex-end" }}>
                {item.sizes.map((sz, sIdx) => (
                  <div
                    key={sIdx}
                    style={{ display: "flex", alignItems: "center", gap: "4px" }}
                  >
                    <input
                      type="text"
                      className="input-field"
                      aria-label="Tên size"
                      style={{ width: "68px", fontWeight: 600 }}
                      value={sz.size}
                      onChange={(e) => {
                        const nextSizes = [...item.sizes];
                        nextSizes[sIdx] = { ...sz, size: e.target.value };
                        updateItem(idx, { sizes: nextSizes });
                      }}
                    />
                    <input
                      type="number"
                      min={0}
                      className="input-field tabular"
                      aria-label={`Số lượng size ${sz.size}`}
                      style={{ width: "74px" }}
                      value={sz.qtyOrdered}
                      onChange={(e) => {
                        const nextSizes = [...item.sizes];
                        nextSizes[sIdx] = {
                          ...sz,
                          qtyOrdered: Number.parseInt(e.target.value, 10) || 0,
                        };
                        const nextQty = lotQtySum(nextSizes);
                        const nextTotal =
                          item.unitPrice > 0 ? item.unitPrice * nextQty : item.totalAmount;
                        updateItem(idx, {
                          sizes: nextSizes,
                          totalAmount: nextTotal,
                          paymentStatus: suggestPayStatus(
                            nextTotal,
                            item.paidAmount,
                            item.paymentStatus,
                          ),
                        });
                      }}
                    />
                    {item.sizes.length > 1 ? (
                      <button
                        type="button"
                        className="btn-icon"
                        aria-label={`Xóa size ${sz.size}`}
                        onClick={() =>
                          updateItem(idx, {
                            sizes: item.sizes.filter((_, k) => k !== sIdx),
                          })
                        }
                      >
                        <X size={13} />
                      </button>
                    ) : null}
                  </div>
                ))}
                <button
                  type="button"
                  className="btn-glass"
                  style={{ height: "32px", fontSize: "12px", padding: "0 10px" }}
                  onClick={() =>
                    updateItem(idx, {
                      sizes: [...item.sizes, { size: "XL", qtyOrdered: 10 }],
                    })
                  }
                >
                  <Plus size={13} />
                  <span>Thêm size</span>
                </button>
              </div>

              <div className="money-input-grid">
                <div className="field-group">
                  <label className="field-label" htmlFor={`up-${idx}`}>
                    Đơn giá / cái (₫)
                  </label>
                  <input
                    id={`up-${idx}`}
                    type="text"
                    inputMode="numeric"
                    className="input-field tabular"
                    aria-label={`Đơn giá mẫu #${idx + 1}`}
                    placeholder="0"
                    value={item.unitPrice > 0 ? formatNumber(item.unitPrice) : ""}
                    onChange={(e) => {
                      const unitPrice = parseVndInput(e.target.value);
                      const qty = lotQtySum(item.sizes);
                      const nextTotal = unitPrice > 0 ? unitPrice * qty : 0;
                      updateItem(idx, {
                        unitPrice,
                        totalAmount: nextTotal,
                        paymentStatus: suggestPayStatus(
                          nextTotal,
                          item.paidAmount,
                          item.paymentStatus,
                        ),
                      });
                    }}
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor={`tot-${idx}`}>
                    Tổng tiền đơn (₫)
                  </label>
                  <input
                    id={`tot-${idx}`}
                    type="text"
                    inputMode="numeric"
                    className="input-field tabular"
                    aria-label={`Tổng tiền mẫu #${idx + 1}`}
                    placeholder="0"
                    value={item.totalAmount > 0 ? formatNumber(item.totalAmount) : ""}
                    onChange={(e) => {
                      const totalAmount = parseVndInput(e.target.value);
                      updateItem(idx, {
                        totalAmount,
                        paymentStatus: suggestPayStatus(
                          totalAmount,
                          item.paidAmount,
                          item.paymentStatus,
                        ),
                      });
                    }}
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor={`paid-${idx}`}>
                    Đã thanh toán / cọc (₫)
                  </label>
                  <input
                    id={`paid-${idx}`}
                    type="text"
                    inputMode="numeric"
                    className="input-field tabular"
                    aria-label={`Đã thanh toán mẫu #${idx + 1}`}
                    placeholder="0"
                    value={item.paidAmount > 0 ? formatNumber(item.paidAmount) : ""}
                    onChange={(e) => {
                      const paidAmount = parseVndInput(e.target.value);
                      updateItem(idx, {
                        paidAmount,
                        paymentStatus: suggestPayStatus(
                          item.totalAmount,
                          paidAmount,
                          item.paymentStatus,
                        ),
                      });
                    }}
                  />
                </div>
              </div>

              {item.totalAmount > 0 || item.paidAmount > 0 ? (
                <div
                  className="tabular"
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: "12px",
                    color: "var(--text-secondary)",
                  }}
                >
                  <span>Tổng SL: {formatNumber(lotQtySum(item.sizes))} chiếc</span>
                  <span
                    style={{
                      fontWeight: 600,
                      color:
                        item.totalAmount - item.paidAmount > 0 ? "var(--red)" : "var(--green)",
                    }}
                  >
                    {item.totalAmount - item.paidAmount > 0
                      ? `Còn nợ: ${formatVnd(item.totalAmount - item.paidAmount)}`
                      : "Đã thanh toán đủ"}
                  </span>
                </div>
              ) : null}

              <input
                type="text"
                className="input-field"
                placeholder="Ghi chú (tùy chọn)..."
                aria-label={`Ghi chú cho mẫu #${idx + 1}`}
                value={item.notes}
                onChange={(e) => updateItem(idx, { notes: e.target.value })}
              />
            </div>
          ))}

          <SpecularButton
            onClick={() => setItems((prev) => [...prev, emptyItem()])}
            style={{ alignSelf: "flex-start" }}
          >
            <Plus size={14} />
            <span>Thêm mẫu khác vào đơn {orderCode}</span>
          </SpecularButton>
        </div>

        <div className="modal-footer">
          <SpecularButton onClick={onClose}>Hủy</SpecularButton>
          <SpecularButton type="submit" variant="primary" disabled={saving}>
            {saving ? "Đang lưu..." : "Lưu đơn đặt"}
          </SpecularButton>
        </div>
      </form>
    </div>
  );
}
