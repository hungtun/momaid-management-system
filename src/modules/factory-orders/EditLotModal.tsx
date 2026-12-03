import { useEffect, useState } from "react";
import { Plus, X } from "lucide-react";
import { api } from "../../api";
import type { OrderLotDto, PaymentStatus, SizeInput } from "../../types";
import { ColorInput } from "../../components/ColorInput";
import { SpecularButton } from "../../components/LiquidPrimitives";
import { formatNumber, formatVnd, parseVndInput } from "../../utils/format";

interface EditLotModalProps {
  lot: OrderLotDto | null;
  colorSwatches?: Record<string, string>;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onToast: (msg: string) => void;
}

export function EditLotModal({ lot, colorSwatches, onClose, onSaved, onToast }: EditLotModalProps) {
  const [orderCode, setOrderCode] = useState("");
  const [orderDate, setOrderDate] = useState("");
  const [modelCode, setModelCode] = useState("");
  const [color, setColor] = useState("");
  const [colorHex, setColorHex] = useState("");
  const [isDone, setIsDone] = useState(false);
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>("unpaid");
  const [unitPrice, setUnitPrice] = useState(0);
  const [totalAmount, setTotalAmount] = useState(0);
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
    setModelCode(lot.modelCode);
    setColor(lot.color);
    setColorHex(lot.colorHex);
    setIsDone(lot.isDone);
    setPaymentStatus(lot.paymentStatus);
    setUnitPrice(lot.unitPrice);
    setTotalAmount(lot.totalAmount);
    setPaidAmount(lot.paidAmount);
    setNotes(lot.notes);
    setSizes(
      lot.sizes
        .filter((s) => !s.isExtraSize)
        .map((s) => ({ size: s.size, qtyOrdered: s.qtyOrdered })),
    );
  }, [lot]);

  if (!lot) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await api.updateOrderLot({
        id: lot.id,
        orderCode,
        orderDate,
        modelCode,
        color,
        colorHex,
        isDone,
        paymentStatus,
        unitPrice,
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

          <div className="form-grid-2">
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
          </div>

          <div className="form-grid-3">
            <div className="field-group">
              <label className="field-label" htmlFor="edit-model">
                Mẫu
              </label>
              <input
                id="edit-model"
                type="text"
                className="input-field"
                value={modelCode}
                onChange={(e) => setModelCode(e.target.value.toUpperCase())}
                required
              />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="edit-color">
                Màu (Chữ + RGB)
              </label>
              <ColorInput
                id="edit-color"
                value={color}
                colorHex={colorHex}
                savedSwatches={colorSwatches}
                textAriaLabel="Tên màu"
                pickerAriaLabel="Chọn màu RGB"
                onChangeText={setColor}
                onChangeHex={setColorHex}
                required
              />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="edit-pay">
                Thanh toán
              </label>
              <select
                id="edit-pay"
                className="select-field"
                value={paymentStatus}
                onChange={(e) => setPaymentStatus(e.target.value as PaymentStatus)}
              >
                <option value="unpaid">Chưa thanh toán</option>
                <option value="deposited">Đã cọc</option>
                <option value="partial">Thanh toán 1 phần</option>
                <option value="paid">Đã thanh toán</option>
              </select>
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
                Đơn giá / cái (₫)
              </label>
              <input
                id="edit-unit-price"
                type="text"
                inputMode="numeric"
                className="input-field tabular"
                aria-label="Đơn giá trên mỗi chiếc"
                placeholder="0"
                value={unitPrice > 0 ? formatNumber(unitPrice) : ""}
                onChange={(e) => {
                  const up = parseVndInput(e.target.value);
                  const qty = sizes.reduce((sum, s) => sum + (s.qtyOrdered || 0), 0);
                  const nextTotal = up > 0 ? up * qty : totalAmount;
                  setUnitPrice(up);
                  if (up > 0) setTotalAmount(nextTotal);
                }}
              />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="edit-total-amount">
                Tổng tiền đơn (₫)
              </label>
              <input
                id="edit-total-amount"
                type="text"
                inputMode="numeric"
                className="input-field tabular"
                aria-label="Tổng tiền đơn"
                placeholder="0"
                value={totalAmount > 0 ? formatNumber(totalAmount) : ""}
                onChange={(e) => {
                  const nextTotal = parseVndInput(e.target.value);
                  setTotalAmount(nextTotal);
                  if (nextTotal > 0 && paidAmount >= nextTotal) setPaymentStatus("paid");
                }}
              />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="edit-paid-amount">
                Đã thanh toán / cọc (₫)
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

          {totalAmount > 0 || paidAmount > 0 ? (
            <div
              className="tabular"
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontSize: "12.5px",
                color: "var(--text-secondary)",
              }}
            >
              <span>
                Tổng SL: {formatNumber(sizes.reduce((sum, s) => sum + (s.qtyOrdered || 0), 0))} chiếc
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
