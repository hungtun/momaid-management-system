import { useEffect, useMemo, useRef, useState } from "react";
import { Plus, Trash2, X } from "lucide-react";
import { api } from "../../api";
import type { CatalogOptionsDto, CreateLotItemInput, PaymentStatus } from "../../types";
import { ColorInput } from "../../components/ColorInput";
import { SpecularButton } from "../../components/LiquidPrimitives";
import { LiquidSelect, type LiquidSelectOption } from "../../components/LiquidSelect";
import { ModelCombobox } from "../../components/ModelCombobox";
import {
  DEFAULT_VAT_RATE,
  calcVatTotals,
  formatNumber,
  formatVnd,
  nextMmOrderCode,
  parseVndInput,
  todayIso,
} from "../../utils/format";

const PAYMENT_STATUS_OPTIONS: LiquidSelectOption<PaymentStatus>[] = [
  { value: "unpaid", label: "Chưa thanh toán" },
  { value: "deposited", label: "Đã cọc" },
  { value: "partial", label: "Thanh toán 1 phần" },
  { value: "paid", label: "Đã thanh toán" },
];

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
    subtotalAmount: 0,
    vatRate: DEFAULT_VAT_RATE,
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
  const [dueDate, setDueDate] = useState("");
  const [items, setItems] = useState<CreateLotItemInput[]>([emptyItem()]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const codeEditedRef = useRef(false);
  const orderCodesRef = useRef(options.orderCodes);
  orderCodesRef.current = options.orderCodes;

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    codeEditedRef.current = false;
    setError(null);
    setOrderDate(todayIso());
    setDueDate("");
    setItems([emptyItem()]);
    const fallbackCode = nextMmOrderCode(orderCodesRef.current);
    setOrderCode(fallbackCode);
    api
      .getNextOrderCode()
      .then((next) => {
        if (!cancelled && !codeEditedRef.current) {
          setOrderCode(next);
        }
      })
      .catch(() => {
        if (!cancelled && !codeEditedRef.current) {
          setOrderCode(fallbackCode);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const recentModels = useMemo(
    () =>
      [...options.savedModels]
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.id - a.id)
        .slice(0, 3),
    [options.savedModels],
  );

  const recentColors = useMemo(
    () =>
      [...options.savedColors]
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.id - a.id)
        .slice(0, 3),
    [options.savedColors],
  );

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
        dueDate,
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
        aria-modal="true"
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

          <div className="form-grid-3">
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
                onChange={(e) => {
                  codeEditedRef.current = true;
                  setOrderCode(e.target.value);
                }}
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
            <div className="field-group">
              <label className="field-label" htmlFor="create-due-date">
                Ngày hẹn trả (tuỳ chọn)
              </label>
              <input
                id="create-due-date"
                type="date"
                className="input-field"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>
          </div>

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
                  <ModelCombobox
                    id={`m-${idx}`}
                    value={item.modelCode}
                    savedModels={options.savedModels}
                    ariaLabel={`Mã mẫu #${idx + 1}`}
                    placeholder="VD: MMS"
                    onChangeText={(code) => {
                      const matched = options.savedModels.find(
                        (m) => m.code.toUpperCase() === code.trim(),
                      );
                      if (matched && matched.defaultUnitPrice > 0 && item.unitPrice === 0) {
                        const qty = lotQtySum(item.sizes);
                        const subtotalAmount = matched.defaultUnitPrice * qty;
                        const { totalAmount } = calcVatTotals(subtotalAmount, item.vatRate);
                        updateItem(idx, {
                          modelCode: code,
                          unitPrice: matched.defaultUnitPrice,
                          subtotalAmount,
                          totalAmount,
                          paymentStatus: suggestPayStatus(
                            totalAmount,
                            item.paidAmount,
                            item.paymentStatus,
                          ),
                        });
                      } else {
                        updateItem(idx, { modelCode: code });
                      }
                    }}
                    onSelectModel={(sm) => {
                      const nextUp =
                        sm.defaultUnitPrice > 0 && item.unitPrice === 0
                          ? sm.defaultUnitPrice
                          : item.unitPrice;
                      const qty = lotQtySum(item.sizes);
                      const nextSub = nextUp > 0 ? nextUp * qty : item.subtotalAmount;
                      const { totalAmount } = calcVatTotals(nextSub, item.vatRate);
                      updateItem(idx, {
                        modelCode: sm.code,
                        unitPrice: nextUp,
                        subtotalAmount: nextSub,
                        totalAmount,
                        paymentStatus: suggestPayStatus(
                          totalAmount,
                          item.paidAmount,
                          item.paymentStatus,
                        ),
                      });
                    }}
                    required
                  />
                  {recentModels.length > 0 ? (
                    <div className="saved-chip-row">
                      {recentModels.map((sm) => (
                        <button
                          key={sm.id}
                          type="button"
                          className="saved-chip"
                          data-active={item.modelCode === sm.code}
                          title={sm.displayName || sm.code}
                          onClick={() => {
                            const nextUp =
                              sm.defaultUnitPrice > 0 && item.unitPrice === 0
                                ? sm.defaultUnitPrice
                                : item.unitPrice;
                            const qty = lotQtySum(item.sizes);
                            const nextSub = nextUp > 0 ? nextUp * qty : item.subtotalAmount;
                            const { totalAmount } = calcVatTotals(nextSub, item.vatRate);
                            updateItem(idx, {
                              modelCode: sm.code,
                              unitPrice: nextUp,
                              subtotalAmount: nextSub,
                              totalAmount,
                              paymentStatus: suggestPayStatus(
                                totalAmount,
                                item.paidAmount,
                                item.paymentStatus,
                              ),
                            });
                          }}
                        >
                          <span className="truncate">{sm.code}</span>
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor={`c-${idx}`}>
                    Màu (Chữ + RGB)
                  </label>
                  <ColorInput
                    id={`c-${idx}`}
                    value={item.color}
                    colorHex={item.colorHex}
                    savedSwatches={options.colorSwatches}
                    savedColors={options.savedColors}
                    onSelectSavedColor={(sc) =>
                      updateItem(idx, { color: sc.name, colorHex: sc.hex })
                    }
                    textAriaLabel={`Màu sắc #${idx + 1}`}
                    pickerAriaLabel={`Chọn mã màu RGB #${idx + 1}`}
                    placeholder="VD: Đen, Xanh bơ..."
                    onChangeText={(nextText) => updateItem(idx, { color: nextText })}
                    onChangeHex={(nextHex) => updateItem(idx, { colorHex: nextHex })}
                    required
                  />
                  {recentColors.length > 0 ? (
                    <div className="saved-chip-row">
                      {recentColors.map((sc) => (
                        <button
                          key={sc.id}
                          type="button"
                          className="saved-chip"
                          data-active={item.color.trim().toLowerCase() === sc.name.toLowerCase()}
                          title={sc.name}
                          onClick={() =>
                            updateItem(idx, { color: sc.name, colorHex: sc.hex })
                          }
                        >
                          <span
                            className="color-dot"
                            style={{ width: "10px", height: "10px", backgroundColor: sc.hex }}
                          />
                          <span className="truncate">{sc.name}</span>
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor={`p-${idx}`}>
                    Thanh toán
                  </label>
                  <LiquidSelect
                    id={`p-${idx}`}
                    fullWidth
                    ariaLabel="Thanh toán"
                    value={item.paymentStatus}
                    onChange={(next) => updateItem(idx, { paymentStatus: next })}
                    options={PAYMENT_STATUS_OPTIONS}
                  />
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
                        const nextSub =
                          item.unitPrice > 0 ? item.unitPrice * nextQty : item.subtotalAmount;
                        const { totalAmount } = calcVatTotals(nextSub, item.vatRate);
                        updateItem(idx, {
                          sizes: nextSizes,
                          subtotalAmount: nextSub,
                          totalAmount,
                          paymentStatus: suggestPayStatus(
                            totalAmount,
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
                        onClick={() => {
                          const nextSizes = item.sizes.filter((_, k) => k !== sIdx);
                          const nextQty = lotQtySum(nextSizes);
                          const nextSub =
                            item.unitPrice > 0 ? item.unitPrice * nextQty : item.subtotalAmount;
                          const { totalAmount } = calcVatTotals(nextSub, item.vatRate);
                          updateItem(idx, {
                            sizes: nextSizes,
                            subtotalAmount: nextSub,
                            totalAmount,
                          });
                        }}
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
                  onClick={() => {
                    const nextSizes = [...item.sizes, { size: "XL", qtyOrdered: 10 }];
                    const nextQty = lotQtySum(nextSizes);
                    const nextSub =
                      item.unitPrice > 0 ? item.unitPrice * nextQty : item.subtotalAmount;
                    const { totalAmount } = calcVatTotals(nextSub, item.vatRate);
                    updateItem(idx, {
                      sizes: nextSizes,
                      subtotalAmount: nextSub,
                      totalAmount,
                    });
                  }}
                >
                  <Plus size={13} />
                  <span>Thêm size</span>
                </button>
              </div>

              <div className="money-input-grid">
                <div className="field-group">
                  <label className="field-label" htmlFor={`up-${idx}`}>
                    Đơn giá (₫)
                  </label>
                  <input
                    id={`up-${idx}`}
                    type="text"
                    inputMode="numeric"
                    className="input-field tabular"
                    aria-label={`Đơn giá chưa VAT mẫu #${idx + 1}`}
                    placeholder="0"
                    value={item.unitPrice > 0 ? formatNumber(item.unitPrice) : ""}
                    onChange={(e) => {
                      const unitPrice = parseVndInput(e.target.value);
                      const qty = lotQtySum(item.sizes);
                      const subtotalAmount = unitPrice > 0 ? unitPrice * qty : 0;
                      const { totalAmount } = calcVatTotals(subtotalAmount, item.vatRate);
                      updateItem(idx, {
                        unitPrice,
                        subtotalAmount,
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
                  <label className="field-label" htmlFor={`tot-${idx}`}>
                    Tiền hàng (₫)
                  </label>
                  <input
                    id={`tot-${idx}`}
                    type="text"
                    inputMode="numeric"
                    className="input-field tabular"
                    aria-label={`Tiền hàng chưa VAT mẫu #${idx + 1}`}
                    placeholder="0"
                    value={item.subtotalAmount > 0 ? formatNumber(item.subtotalAmount) : ""}
                    onChange={(e) => {
                      const subtotalAmount = parseVndInput(e.target.value);
                      const { totalAmount } = calcVatTotals(subtotalAmount, item.vatRate);
                      updateItem(idx, {
                        subtotalAmount,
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
                    Đã TT / cọc (₫)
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

              {(() => {
                const { vatAmount, totalAmount } = calcVatTotals(item.subtotalAmount, item.vatRate);
                const debt = totalAmount - item.paidAmount;
                return (
                  <div className="vat-summary-bar tabular">
                    <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
                      <input
                        type="checkbox"
                        checked={item.vatRate === DEFAULT_VAT_RATE}
                        onChange={(e) => {
                          const nextVat = e.target.checked ? DEFAULT_VAT_RATE : 0;
                          const nextCalc = calcVatTotals(item.subtotalAmount, nextVat);
                          updateItem(idx, {
                            vatRate: nextVat,
                            totalAmount: nextCalc.totalAmount,
                            paymentStatus: suggestPayStatus(
                              nextCalc.totalAmount,
                              item.paidAmount,
                              item.paymentStatus,
                            ),
                          });
                        }}
                      />
                      <span>
                        Cộng 8% VAT ({formatNumber(lotQtySum(item.sizes))}c)
                      </span>
                    </label>
                    {totalAmount > 0 || item.paidAmount > 0 ? (
                      <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                        <span>
                          {item.vatRate > 0
                            ? `${formatVnd(item.subtotalAmount)} + VAT ${item.vatRate}% (${formatVnd(vatAmount)}) = `
                            : "Tổng: "}
                          <strong style={{ color: "var(--text-primary)" }}>
                            {formatVnd(totalAmount)}
                          </strong>
                        </span>
                        <span
                          style={{
                            fontWeight: 600,
                            color: debt > 0 ? "var(--red)" : "var(--green)",
                          }}
                        >
                          {debt > 0 ? `Còn nợ: ${formatVnd(debt)}` : "Đã thanh toán đủ"}
                        </span>
                      </div>
                    ) : null}
                  </div>
                );
              })()}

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
