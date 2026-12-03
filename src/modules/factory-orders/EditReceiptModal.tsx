import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { api } from "../../api";
import type { OrderLotDto, ReceivingEntryDto } from "../../types";
import { SpecularButton } from "../../components/LiquidPrimitives";
import { LiquidSelect, type LiquidSelectOption } from "../../components/LiquidSelect";
import { formatDateVn } from "../../utils/format";

interface EditReceiptModalProps {
  entry: ReceivingEntryDto | null;
  allLots: OrderLotDto[];
  onClose: () => void;
  onSaved: () => Promise<void>;
  onToast: (msg: string) => void;
}

export function EditReceiptModal({
  entry,
  allLots,
  onClose,
  onSaved,
  onToast,
}: EditReceiptModalProps) {
  const [lotId, setLotId] = useState<number | null>(null);
  const [orderCode, setOrderCode] = useState("");
  const [modelCode, setModelCode] = useState("");
  const [color, setColor] = useState("");
  const [size, setSize] = useState("");
  const [qtyReceived, setQtyReceived] = useState(0);
  const [receivedDate, setReceivedDate] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!entry) return;
    setError(null);
    setLotId(entry.lotId);
    setOrderCode(entry.orderCode);
    setModelCode(entry.modelCode);
    setColor(entry.color);
    setSize(entry.size);
    setQtyReceived(entry.qtyReceived);
    setReceivedDate(entry.receivedDate);
    setNotes(entry.notes);
  }, [entry]);

  const lotOptions = useMemo<LiquidSelectOption[]>(
    () => [
      { value: "", label: "Chưa gắn lô đặt" },
      ...allLots.map((l) => ({
        value: String(l.id),
        label: `${l.orderCode} · ${l.modelCode} ${l.color}`,
        description: formatDateVn(l.orderDate),
      })),
    ],
    [allLots],
  );

  if (!entry) return null;

  const handleLotChange = (raw: string) => {
    if (!raw) {
      setLotId(null);
      return;
    }
    const found = allLots.find((l) => l.id === Number(raw));
    if (found) {
      setLotId(found.id);
      setOrderCode(found.orderCode);
      setModelCode(found.modelCode);
      setColor(found.color);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await api.updateReceivingEntry({
        id: entry.id,
        lotId,
        orderCode,
        modelCode,
        color,
        size,
        qtyReceived,
        receivedDate,
        notes,
      });
      await onSaved();
      onToast("Đã cập nhật phiếu nhập hàng");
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
        aria-label="Đóng sửa phiếu nhập"
        onClick={onClose}
      />
      <form
        className="glass-modal modal-card modal-card-sm"
        role="dialog"
        aria-modal="true"
        aria-label="Sửa phiếu nhập hàng"
        onSubmit={handleSubmit}
      >
        <div className="modal-header">
          <h2 style={{ margin: 0, fontSize: "17px" }}>Sửa phiếu nhập hàng</h2>
          <button type="button" className="btn-icon" aria-label="Đóng sửa phiếu nhập" onClick={onClose}>
            <X size={17} />
          </button>
        </div>

        <div className="modal-body">
          {error ? <div className="error-banner">{error}</div> : null}

          <div className="field-group">
            <label className="field-label" htmlFor="edit-rec-lot">
              Gắn vào lô đặt hàng
            </label>
            <LiquidSelect
              id="edit-rec-lot"
              fullWidth
              ariaLabel="Gắn vào lô đặt hàng"
              value={lotId !== null ? String(lotId) : ""}
              onChange={handleLotChange}
              options={lotOptions}
            />
          </div>

          <div className="form-grid-2">
            <div className="field-group">
              <label className="field-label" htmlFor="edit-rec-model">
                Mẫu
              </label>
              <input
                id="edit-rec-model"
                type="text"
                className="input-field"
                disabled={lotId !== null}
                value={modelCode}
                onChange={(e) => setModelCode(e.target.value.toUpperCase())}
                required
              />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="edit-rec-color">
                Màu
              </label>
              <input
                id="edit-rec-color"
                type="text"
                className="input-field"
                disabled={lotId !== null}
                value={color}
                onChange={(e) => setColor(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="form-grid-3">
            <div className="field-group">
              <label className="field-label" htmlFor="edit-rec-size">
                Size
              </label>
              <input
                id="edit-rec-size"
                type="text"
                className="input-field"
                value={size}
                onChange={(e) => setSize(e.target.value)}
                required
              />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="edit-rec-qty">
                Số lượng
              </label>
              <input
                id="edit-rec-qty"
                type="number"
                className="input-field tabular"
                value={qtyReceived}
                onChange={(e) => setQtyReceived(Number.parseInt(e.target.value, 10) || 0)}
                required
              />
            </div>
            <div className="field-group">
              <label className="field-label" htmlFor="edit-rec-date">
                Ngày nhập
              </label>
              <input
                id="edit-rec-date"
                type="date"
                className="input-field"
                value={receivedDate}
                onChange={(e) => setReceivedDate(e.target.value)}
              />
            </div>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="edit-rec-notes">
              Ghi chú
            </label>
            <input
              id="edit-rec-notes"
              type="text"
              className="input-field"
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
