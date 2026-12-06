import { useEffect, useMemo, useState } from "react";
import { Plus, X } from "lucide-react";
import { api } from "../../api";
import type { CatalogOptionsDto, OrderLotDto, PaymentStatus, SizeInput } from "../../types";
import { ColorInput } from "../../components/ColorInput";
import { SpecularButton } from "../../components/LiquidPrimitives";
import { LiquidSelect, type LiquidSelectOption } from "../../components/LiquidSelect";
import { ModelCombobox } from "../../components/ModelCombobox";
import {
  DEFAULT_VAT_RATE,
  calcVatTotals,
  formatNumber,
  formatVnd,
  parseVndInput,
} from "../../utils/format";

const PAYMENT_STATUS_OPTIONS: LiquidSelectOption<PaymentStatus>[] = [
  { value: "unpaid", label: "Chưa thanh toán" },
  { value: "deposited", label: "Đã cọc" },
  { value: "partial", label: "Thanh toán 1 phần" },
  { value: "paid", label: "Đã thanh toán" },
];

interface EditLotModalProps {
  lot: OrderLotDto | null;
  options: CatalogOptionsDto;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onToast: (msg: string) => void;
}

export function EditLotModal({ lot, options, onClose, onSaved, onToast }: EditLotModalProps) {
  const [orderCode, setOrderCode] = useState("");
  const [orderDate, setOrderDate] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [modelCode, setModelCode] = useState("");
  const [color, setColor] = useState("");
  const [colorHex, setColorHex] = useState("");
  const [isDone, setIsDone] = useState(false);
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>("unpaid");
  const [unitPrice, setUnitPrice] = useState(0);
  const [subtotalAmount, setSubtotalAmount] = useState(0);
  const [vatRate, setVatRate] = useState(DEFAULT_VAT_RATE);
  const [paidAmount, setPaidAmount] = useState(0);
  const [notes, setNotes] = useState("");
  const [sizes, setSizes] = useState<SizeInput[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!lot) return;
    setError(null);
    setOrderCode(lot.orderCode);
    setOrderDate(lot.orderDate);
    setDueDate(lot.dueDate);
    setModelCode(lot.modelCode);
    setColor(lot.color);
    setColorHex(lot.colorHex);
    setIsDone(lot.isDone);
    setPaymentStatus(lot.paymentStatus);
    setUnitPrice(lot.unitPrice);
    setSubtotalAmount(lot.subtotalAmount);
    setVatRate(lot.vatRate);
    setPaidAmount(lot.paidAmount);
    setNotes(lot.notes);
    setSizes(
      lot.sizes
        .filter((s) => !s.isExtraSize)
        .map((s) => ({ size: s.size, qtyOrdered: s.qtyOrdered })),
    );
  }, [lot]);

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

  if (!lot) return null;

  const { vatAmount, totalAmount } = calcVatTotals(subtotalAmount, vatRate);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await api.updateOrderLot({
        id: lot.id,
        orderCode,
        orderDate,
        dueDate,
        modelCode,
        color,
        colorHex,
        isDone,
        paymentStatus,
        unitPrice,
        subtotalAmount,
        vatRate,
        totalAmount,
        paidAmount,
        notes,
        sizes,
      });
      await onSaved();
      onToast(`Đã cập nhật lô ${orderCode} · ${modelCode} ${color}`);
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
        aria-label="Đóng sửa đơn đặt"
        onClick={onClose}
      />
      <form
        className="glass-modal modal-card"
        role="dialog"
        aria-modal="true"
        aria-label={`Chỉnh sửa lô ${lot.orderCode}`}
        onSubmit={handleSubmit}
      >
        <div className="modal-header">
          <h2 style={{ margin: 0, fontSize: "17px" }}>
            Sửa đơn đặt · {lot.orderCode} ({lot.modelCode} {lot.color})
          </h2>
          <button type="button" className="btn-icon" aria-label="Đóng sửa đơn" onClick={onClose}>
            <X size={17} />
          </button>
        </div>

        <div className="modal-body">
          {error ? <div className="error-banner">{error}</div> : null}

          <div className="form-grid-3">
            <div className="field-group">
              <label className="field-label" htmlFor="edit-code">
                Mã đặt
              </label>
              <input
                id="edit-code"
                type="text"
                className="input-field"
                value={orderCode}
                onChange={(e) => setOrderCode(e.target.value)}
                required
              />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="edit-date">
                Ngày đặt
              </label>
              <input
                id="edit-date"
                type="date"
                className="input-field"
                value={orderDate}
                onChange={(e) => setOrderDate(e.target.value)}
                required
              />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="edit-due-date">
                Ngày hẹn trả (tuỳ chọn)
              </label>
              <input
                id="edit-due-date"
                type="date"
                className="input-field"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
              />
            </div>
          </div>

          <div className="form-grid-3">
            <div className="field-group">
              <label className="field-label" htmlFor="edit-model">
                Mẫu
              </label>
              <ModelCombobox
                id="edit-model"
                value={modelCode}
                savedModels={options.savedModels}
                ariaLabel="Mã mẫu"
                onChangeText={setModelCode}
                onSelectModel={(sm) => {
                  setModelCode(sm.code);
                  if (sm.defaultUnitPrice > 0 && unitPrice === 0) {
                    const qty = sizes.reduce((sum, s) => sum + (s.qtyOrdered || 0), 0);
                    setUnitPrice(sm.defaultUnitPrice);
                    setSubtotalAmount(sm.defaultUnitPrice * qty);
                  }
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
                      data-active={modelCode === sm.code}
                      title={sm.displayName || sm.code}
                      onClick={() => {
                        setModelCode(sm.code);
                        if (sm.defaultUnitPrice > 0 && unitPrice === 0) {
                          const qty = sizes.reduce((sum, s) => sum + (s.qtyOrdered || 0), 0);
                          setUnitPrice(sm.defaultUnitPrice);
                          setSubtotalAmount(sm.defaultUnitPrice * qty);
                        }
                      }}
                    >
                      <span className="truncate">{sm.code}</span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="edit-color">
                Màu (Chữ + RGB)
              </label>
              <ColorInput
                id="edit-color"
                value={color}
                colorHex={colorHex}
                savedSwatches={options.colorSwatches}
                savedColors={options.savedColors}
                onSelectSavedColor={(sc) => {
                  setColor(sc.name);
                  setColorHex(sc.hex);
                }}
                textAriaLabel="Tên màu"
                pickerAriaLabel="Chọn màu RGB"
                onChangeText={setColor}
                onChangeHex={setColorHex}
                required
              />
              {recentColors.length > 0 ? (
                <div className="saved-chip-row">
                  {recentColors.map((sc) => (
                    <button
                      key={sc.id}
                      type="button"
                      className="saved-chip"
                      data-active={color.trim().toLowerCase() === sc.name.toLowerCase()}
                      title={sc.name}
                      onClick={() => {
                        setColor(sc.name);
                        setColorHex(sc.hex);
                      }}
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
              <label className="field-label" htmlFor="edit-pay">
                Thanh toán
              </label>
              <LiquidSelect
                id="edit-pay"
                fullWidth
                ariaLabel="Thanh toán"
                value={paymentStatus}
                onChange={setPaymentStatus}
                options={PAYMENT_STATUS_OPTIONS}
              />
            </div>
          </div>

          <div className="field-group">
            <span className="field-label">Số lượng đặt theo size</span>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
              {sizes.map((sz, idx) => (
                <div key={idx} style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                  <input
                    type="text"
                    className="input-field"
                    aria-label={`Tên size ${idx + 1}`}
                    style={{ width: "92px", fontWeight: 600 }}
                    value={sz.size}
                    onChange={(e) =>
                      setSizes((p) =>
                        p.map((s, i) => (i === idx ? { ...s, size: e.target.value } : s)),
                      )
                    }
                  />
                  <input
                    type="number"
                    min={0}
                    className="input-field tabular"
                    aria-label={`Số lượng đặt size ${sz.size}`}
                    style={{ width: "76px" }}
                    value={sz.qtyOrdered}
                    onChange={(e) =>
                      setSizes((p) =>
                        p.map((s, i) =>
                          i === idx
                            ? { ...s, qtyOrdered: Number.parseInt(e.target.value, 10) || 0 }
                            : s,
                        ),
                      )
                    }
                  />
                  {sizes.length > 1 ? (
                    <button
                      type="button"
                      className="btn-icon"
                      aria-label={`Xóa size ${sz.size}`}
                      onClick={() => setSizes((p) => p.filter((_, i) => i !== idx))}
                    >
                      <X size={13} />
                    </button>
                  ) : null}
                </div>
              ))}
              <SpecularButton
                onClick={() => setSizes((p) => [...p, { size: "L", qtyOrdered: 0 }])}
              >
                <Plus size={13} />
                <span>Thêm size</span>
              </SpecularButton>
            </div>
          </div>

          <div className="money-input-grid">
            <div className="field-group">
              <label className="field-label" htmlFor="edit-unit-price">
                Đơn giá (₫)
              </label>
              <input
                id="edit-unit-price"
                type="text"
                inputMode="numeric"
                className="input-field tabular"
                aria-label="Đơn giá chưa VAT trên mỗi chiếc"
                placeholder="0"
                value={unitPrice > 0 ? formatNumber(unitPrice) : ""}
                onChange={(e) => {
                  const up = parseVndInput(e.target.value);
                  const qty = sizes.reduce((sum, s) => sum + (s.qtyOrdered || 0), 0);
                  setUnitPrice(up);
                  if (up > 0) setSubtotalAmount(up * qty);
                }}
              />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="edit-total-amount">
                Tiền hàng (₫)
              </label>
              <input
                id="edit-total-amount"
                type="text"
                inputMode="numeric"
                className="input-field tabular"
                aria-label="Tiền hàng chưa VAT"
                placeholder="0"
                value={subtotalAmount > 0 ? formatNumber(subtotalAmount) : ""}
                onChange={(e) => {
                  const nextSub = parseVndInput(e.target.value);
                  setSubtotalAmount(nextSub);
                  const nextTotal = calcVatTotals(nextSub, vatRate).totalAmount;
                  if (nextTotal > 0 && paidAmount >= nextTotal) setPaymentStatus("paid");
                }}
              />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="edit-paid-amount">
                Đã TT / cọc (₫)
              </label>
              <input
                id="edit-paid-amount"
                type="text"
                inputMode="numeric"
                className="input-field tabular"
                aria-label="Số tiền đã thanh toán"
                placeholder="0"
                value={paidAmount > 0 ? formatNumber(paidAmount) : ""}
                onChange={(e) => {
                  const nextPaid = parseVndInput(e.target.value);
                  setPaidAmount(nextPaid);
                  if (totalAmount > 0 && nextPaid >= totalAmount) setPaymentStatus("paid");
                  else if (nextPaid > 0 && paymentStatus === "unpaid") setPaymentStatus("deposited");
                }}
              />
            </div>
          </div>

          <div className="vat-summary-bar tabular">
            <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={vatRate === DEFAULT_VAT_RATE}
                onChange={(e) => {
                  const nextVat = e.target.checked ? DEFAULT_VAT_RATE : 0;
                  setVatRate(nextVat);
                }}
              />
              <span>
                Cộng 8% VAT ({formatNumber(sizes.reduce((sum, s) => sum + (s.qtyOrdered || 0), 0))}c)
              </span>
            </label>
            {totalAmount > 0 || paidAmount > 0 ? (
              <div style={{ display: "flex", alignItems: "center", gap: "10px", flexWrap: "wrap" }}>
                <span>
                  {vatRate > 0
                    ? `${formatVnd(subtotalAmount)} + VAT ${vatRate}% (${formatVnd(vatAmount)}) = `
                    : "Tổng: "}
                  <strong style={{ color: "var(--text-primary)" }}>
                    {formatVnd(totalAmount)}
                  </strong>
                </span>
                <span
                  style={{
                    fontWeight: 600,
                    color: totalAmount - paidAmount > 0 ? "var(--red)" : "var(--green)",
                  }}
                >
                  {totalAmount - paidAmount > 0
                    ? `Còn nợ: ${formatVnd(totalAmount - paidAmount)}`
                    : "Đã thanh toán đủ"}
                </span>
              </div>
            ) : null}
          </div>

          <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "13px", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={isDone}
              onChange={(e) => setIsDone(e.target.checked)}
            />
            <span>Đánh dấu đã chốt đơn (DONE)</span>
          </label>

          <div className="field-group">
            <label className="field-label" htmlFor="edit-notes">
              Ghi chú
            </label>
            <textarea
              id="edit-notes"
              className="textarea-field"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </div>

        <div className="modal-footer">
          <SpecularButton onClick={onClose}>Hủy</SpecularButton>
          <SpecularButton type="submit" variant="primary" disabled={saving}>
            {saving ? "Đang lưu..." : "Lưu thay đổi"}
          </SpecularButton>
        </div>
      </form>
    </div>
  );
}
