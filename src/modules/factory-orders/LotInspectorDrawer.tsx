import { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Edit3,
  PackagePlus,
  Trash2,
  X,
} from "lucide-react";
import { api } from "../../api";
import type { OrderLotDto, PaymentStatus, ReceivingEntryDto } from "../../types";
import { LiquidSegmented, SpecularButton } from "../../components/LiquidPrimitives";
import {
  DEFAULT_VAT_RATE,
  calcVatTotals,
  colorSwatchHex,
  dueDateStatus,
  formatDateVn,
  formatNumber,
  formatVnd,
  lotStatusInfo,
  parseVndInput,
  rgbStringFromHex,
} from "../../utils/format";

interface LotInspectorDrawerProps {
  lot: OrderLotDto | null;
  onClose: () => void;
  onOpenReceive: (lot: OrderLotDto) => void;
  onOpenEdit: (lot: OrderLotDto) => void;
  onEditReceipt: (entry: ReceivingEntryDto) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}

export function LotInspectorDrawer({
  lot,
  onClose,
  onOpenReceive,
  onOpenEdit,
  onEditReceipt,
  onRefresh,
  onToast,
}: LotInspectorDrawerProps) {
  const [entries, setEntries] = useState<ReceivingEntryDto[]>([]);
  const [loadingEntries, setLoadingEntries] = useState(false);
  const [entriesError, setEntriesError] = useState<string | null>(null);
  const [notesDraft, setNotesDraft] = useState("");
  const [savingNotes, setSavingNotes] = useState(false);
  const [unitPriceDraft, setUnitPriceDraft] = useState(0);
  const [subtotalAmountDraft, setSubtotalAmountDraft] = useState(0);
  const [vatRateDraft, setVatRateDraft] = useState(DEFAULT_VAT_RATE);
  const [paidAmountDraft, setPaidAmountDraft] = useState(0);
  const [savingMoney, setSavingMoney] = useState(false);
  const [colorHexDraft, setColorHexDraft] = useState("");
  const colorSaveTimerRef = useRef<number | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (!lot) return;
    setNotesDraft(lot.notes);
    setUnitPriceDraft(lot.unitPrice);
    setSubtotalAmountDraft(lot.subtotalAmount);
    setVatRateDraft(lot.vatRate);
    setPaidAmountDraft(lot.paidAmount);
    setColorHexDraft(lot.colorHex);
    setConfirmDelete(false);
    return () => {
      if (colorSaveTimerRef.current !== null) {
        window.clearTimeout(colorSaveTimerRef.current);
        colorSaveTimerRef.current = null;
      }
    };
  }, [lot?.id, lot?.updatedAt]);

  useEffect(() => {
    if (!lot) return;
    let cancelled = false;
    setLoadingEntries(true);
    setEntriesError(null);
    api
      .listReceivingEntries(lot.id, false)
      .then((res) => {
        if (!cancelled) setEntries(res);
      })
      .catch((err) => {
        if (!cancelled) setEntriesError(String(err));
      })
      .finally(() => {
        if (!cancelled) setLoadingEntries(false);
      });
    return () => {
      cancelled = true;
    };
  }, [lot?.id, lot?.updatedAt]);

  if (!lot) return null;

  const st = lotStatusInfo(lot);
  const dueSt = dueDateStatus(lot);
  const pct =
    lot.totalOrdered > 0
      ? Math.min(100, Math.round((lot.totalReceived / lot.totalOrdered) * 100))
      : 0;

  const handleDueDateChange = async (nextDue: string) => {
    if (nextDue === lot.dueDate) return;
    try {
      await api.patchLotStatus({ id: lot.id, dueDate: nextDue });
      await onRefresh();
      onToast(
        nextDue
          ? `Đã đặt hẹn trả ${formatDateVn(nextDue)} cho lô ${lot.orderCode}`
          : `Đã xóa ngày hẹn trả lô ${lot.orderCode}`,
      );
    } catch (err) {
      onToast(`Lỗi lưu ngày hẹn trả: ${String(err)}`);
    }
  };

  const handleToggleDone = async () => {
    try {
      await api.patchLotStatus({ id: lot.id, isDone: !lot.isDone });
      await onRefresh();
      onToast(lot.isDone ? "Đã bỏ đánh dấu chốt đơn" : "Đã đánh dấu chốt đơn (DONE)");
    } catch (err) {
      onToast(`Lỗi cập nhật: ${String(err)}`);
    }
  };

  const handlePaymentChange = async (next: PaymentStatus) => {
    try {
      await api.patchLotStatus({ id: lot.id, paymentStatus: next });
      await onRefresh();
    } catch (err) {
      onToast(`Lỗi cập nhật thanh toán: ${String(err)}`);
    }
  };

  const handleSaveNotes = async () => {
    if (notesDraft === lot.notes) return;
    setSavingNotes(true);
    try {
      await api.patchLotStatus({ id: lot.id, notes: notesDraft });
      await onRefresh();
      onToast("Đã lưu ghi chú");
    } catch (err) {
      onToast(`Lỗi lưu ghi chú: ${String(err)}`);
    } finally {
      setSavingNotes(false);
    }
  };

  const vatCalc = calcVatTotals(subtotalAmountDraft, vatRateDraft);

  const moneyDirty =
    unitPriceDraft !== lot.unitPrice ||
    subtotalAmountDraft !== lot.subtotalAmount ||
    vatRateDraft !== lot.vatRate ||
    paidAmountDraft !== lot.paidAmount;

  const handleSaveMoney = async () => {
    setSavingMoney(true);
    try {
      const nextStatus: PaymentStatus =
        vatCalc.totalAmount > 0 && paidAmountDraft >= vatCalc.totalAmount
          ? "paid"
          : paidAmountDraft > 0 && lot.paymentStatus === "unpaid"
            ? "deposited"
            : lot.paymentStatus;
      await api.patchLotStatus({
        id: lot.id,
        unitPrice: unitPriceDraft,
        subtotalAmount: subtotalAmountDraft,
        vatRate: vatRateDraft,
        totalAmount: vatCalc.totalAmount,
        paidAmount: paidAmountDraft,
        paymentStatus: nextStatus,
      });
      await onRefresh();
      onToast("Đã lưu thông tin số tiền");
    } catch (err) {
      onToast(`Lỗi lưu số tiền: ${String(err)}`);
    } finally {
      setSavingMoney(false);
    }
  };

  const handleMarkFullyPaid = async () => {
    if (vatCalc.totalAmount <= 0) return;
    setSavingMoney(true);
    try {
      setPaidAmountDraft(vatCalc.totalAmount);
      await api.patchLotStatus({
        id: lot.id,
        unitPrice: unitPriceDraft,
        subtotalAmount: subtotalAmountDraft,
        vatRate: vatRateDraft,
        totalAmount: vatCalc.totalAmount,
        paidAmount: vatCalc.totalAmount,
        paymentStatus: "paid",
      });
      await onRefresh();
      onToast(`Đã tất toán đủ ${formatVnd(vatCalc.totalAmount)} cho lô ${lot.orderCode}`);
    } catch (err) {
      onToast(`Lỗi tất toán: ${String(err)}`);
    } finally {
      setSavingMoney(false);
    }
  };

  const handleDeleteLot = async () => {
    try {
      await api.deleteOrderLot(lot.id);
      onClose();
      await onRefresh();
      onToast(`Đã xóa lô ${lot.orderCode} · ${lot.modelCode} ${lot.color}`);
    } catch (err) {
      onToast(`Lỗi xóa lô: ${String(err)}`);
    }
  };

  const handleDeleteReceipt = async (id: number) => {
    try {
      await api.deleteReceivingEntry(id);
      const next = await api.listReceivingEntries(lot.id, false);
      setEntries(next);
      await onRefresh();
      onToast("Đã xóa dòng nhập hàng");
    } catch (err) {
      onToast(`Lỗi xóa phiếu nhập: ${String(err)}`);
    }
  };

  const resolvedColorHex = colorSwatchHex(lot.color, colorHexDraft || lot.colorHex);

  const commitColorHex = async (nextHex: string) => {
    if (nextHex === lot.colorHex) return;
    try {
      await api.patchLotStatus({ id: lot.id, colorHex: nextHex });
      await onRefresh();
    } catch (err) {
      onToast(`Lỗi lưu màu RGB: ${String(err)}`);
    }
  };

  const handleColorHexChange = (nextHex: string) => {
    const clean = nextHex.toLowerCase();
    setColorHexDraft(clean);
    if (colorSaveTimerRef.current !== null) {
      window.clearTimeout(colorSaveTimerRef.current);
    }
    colorSaveTimerRef.current = window.setTimeout(() => {
      colorSaveTimerRef.current = null;
      void commitColorHex(clean);
    }, 250);
  };

  return (
    <div className="backdrop">
      <button
        type="button"
        className="backdrop-scrim"
        aria-label="Đóng chi tiết lô"
        onClick={onClose}
      />
      <aside
        className="glass-drawer inspector-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={`Chi tiết lô ${lot.orderCode}`}
      >
        <div className="drawer-header">
          <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <span className="code-tag">{lot.orderCode}</span>
              <input
                type="color"
                className="drawer-color-swatch"
                aria-label={`Chọn màu RGB cho ${lot.color}`}
                title={`Đổi màu RGB (${resolvedColorHex.toUpperCase()} · ${rgbStringFromHex(resolvedColorHex)})`}
                value={resolvedColorHex}
                onChange={(e) => handleColorHexChange(e.target.value)}
                onBlur={() => {
                  if (colorSaveTimerRef.current !== null) {
                    window.clearTimeout(colorSaveTimerRef.current);
                    colorSaveTimerRef.current = null;
                    void commitColorHex(resolvedColorHex);
                  }
                }}
              />
              <strong style={{ fontSize: "16px" }}>
                {lot.modelCode} · {lot.color}
              </strong>
            </div>
            <span style={{ fontSize: "12px", color: "var(--text-tertiary)" }}>
              Ngày đặt: {formatDateVn(lot.orderDate)}
              {lot.dueDate ? ` · Hẹn trả: ${formatDateVn(lot.dueDate)}` : ""} · Cập nhật{" "}
              {lot.receivingCount} phiếu nhập
            </span>
          </div>
          <button
            type="button"
            className="btn-icon"
            aria-label="Đóng chi tiết lô"
            onClick={onClose}
          >
            <X size={17} />
          </button>
        </div>

        <div className="drawer-body">
          {/* Progress Summary */}
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span className={st.badgeClass}>{st.label}</span>
              <span className="tabular" style={{ fontSize: "13px", fontWeight: 600 }}>
                {formatNumber(lot.totalReceived)} / {formatNumber(lot.totalOrdered)} chiếc ({pct}%)
              </span>
            </div>
            <div className="progress-track">
              <div
                className="progress-fill"
                data-complete={lot.totalRemaining <= 0 && !lot.hasSizeImbalance}
                style={{ width: `${pct}%` }}
              />
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "8px",
                padding: "8px 10px",
                borderRadius: "var(--radius-md)",
                border: "1px solid var(--border-hairline)",
                background: "var(--bg-input)",
              }}
            >
              <label
                htmlFor="drawer-due-date"
                style={{ fontSize: "12.5px", fontWeight: 600, color: "var(--text-secondary)", whiteSpace: "nowrap" }}
              >
                Ngày hẹn trả
              </label>
              <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
                {dueSt ? <span className={dueSt.badgeClass}>{dueSt.label}</span> : null}
                <input
                  id="drawer-due-date"
                  type="date"
                  className="input-field"
                  aria-label="Ngày hẹn trả hàng"
                  style={{ height: "28px", fontSize: "12.5px", width: "136px" }}
                  value={lot.dueDate}
                  onChange={(e) => void handleDueDateChange(e.target.value)}
                />
                {lot.dueDate ? (
                  <button
                    type="button"
                    className="btn-icon"
                    aria-label="Xóa ngày hẹn trả"
                    title="Xóa ngày hẹn trả"
                    style={{ width: "24px", height: "24px" }}
                    onClick={() => void handleDueDateChange("")}
                  >
                    <X size={13} />
                  </button>
                ) : null}
              </div>
            </div>
          </div>

          {/* Size Breakdown */}
          <div>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: "6px",
              }}
            >
              <span className="field-label">Bảng chi tiết theo size</span>
              <SpecularButton
                variant="primary"
                style={{ height: "28px", padding: "0 11px", fontSize: "12.5px" }}
                onClick={() => onOpenReceive(lot)}
              >
                <PackagePlus size={14} />
                <span>Nhập hàng cho lô này</span>
              </SpecularButton>
            </div>
            <table className="detail-table">
              <thead>
                <tr>
                  <th>Size</th>
                  <th>Đặt</th>
                  <th>Đã nhập</th>
                  <th>Còn thiếu</th>
                </tr>
              </thead>
              <tbody>
                {lot.sizes.map((sz) => (
                  <tr key={sz.id}>
                    <td>
                      <strong>{sz.size}</strong>
                      {sz.isExtraSize ? (
                        <span
                          className="badge badge-amber"
                          style={{ marginLeft: "6px", fontSize: "10.5px" }}
                        >
                          Ngoài đơn
                        </span>
                      ) : null}
                    </td>
                    <td className="tabular">{formatNumber(sz.qtyOrdered)}</td>
                    <td className="tabular">{formatNumber(sz.qtyReceived)}</td>
                    <td
                      className="tabular"
                      style={{
                        fontWeight: 600,
                        color:
                          sz.qtyRemaining > 0
                            ? "var(--red)"
                            : sz.qtyRemaining < 0
                              ? "var(--amber)"
                              : "var(--green)",
                      }}
                    >
                      {formatNumber(sz.qtyRemaining)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Money & Payment Summary */}
          <div
            className="field-group"
            style={{
              padding: "12px",
              borderRadius: "var(--radius-md)",
              border: "1px solid var(--border-hairline)",
              background: "var(--bg-input)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
              <span className="field-label">Số tiền & Công nợ</span>
              <div style={{ display: "flex", gap: "6px" }}>
                {moneyDirty ? (
                  <SpecularButton
                    style={{ height: "24px", fontSize: "12px", padding: "0 10px" }}
                    disabled={savingMoney}
                    onClick={handleSaveMoney}
                  >
                    {savingMoney ? "Đang lưu..." : "Lưu số tiền"}
                  </SpecularButton>
                ) : null}
                {vatCalc.totalAmount > 0 && paidAmountDraft < vatCalc.totalAmount ? (
                  <SpecularButton
                    variant="primary"
                    style={{ height: "24px", fontSize: "12px", padding: "0 10px" }}
                    disabled={savingMoney}
                    onClick={handleMarkFullyPaid}
                  >
                    TT đủ
                  </SpecularButton>
                ) : null}
              </div>
            </div>

            <div className="money-input-grid">
              <div className="field-group">
                <label className="field-label" htmlFor="drawer-unit-price">
                  Đơn giá (₫)
                </label>
                <input
                  id="drawer-unit-price"
                  type="text"
                  inputMode="numeric"
                  className="input-field tabular"
                  aria-label="Đơn giá chưa VAT mỗi chiếc"
                  placeholder="0"
                  value={unitPriceDraft > 0 ? formatNumber(unitPriceDraft) : ""}
                  onChange={(e) => {
                    const up = parseVndInput(e.target.value);
                    setUnitPriceDraft(up);
                    if (up > 0) setSubtotalAmountDraft(up * lot.totalOrdered);
                  }}
                />
              </div>
              <div className="field-group">
                <label className="field-label" htmlFor="drawer-total-amount">
                  Tiền hàng (₫)
                </label>
                <input
                  id="drawer-total-amount"
                  type="text"
                  inputMode="numeric"
                  className="input-field tabular"
                  aria-label="Tiền hàng chưa VAT của lô"
                  placeholder="0"
                  value={subtotalAmountDraft > 0 ? formatNumber(subtotalAmountDraft) : ""}
                  onChange={(e) => setSubtotalAmountDraft(parseVndInput(e.target.value))}
                />
              </div>
              <div className="field-group">
                <label className="field-label" htmlFor="drawer-paid-amount">
                  Đã TT / cọc (₫)
                </label>
                <input
                  id="drawer-paid-amount"
                  type="text"
                  inputMode="numeric"
                  className="input-field tabular"
                  aria-label="Số tiền đã thanh toán"
                  placeholder="0"
                  value={paidAmountDraft > 0 ? formatNumber(paidAmountDraft) : ""}
                  onChange={(e) => setPaidAmountDraft(parseVndInput(e.target.value))}
                />
              </div>
            </div>

            <div className="vat-summary-bar tabular">
              <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={vatRateDraft === DEFAULT_VAT_RATE}
                  onChange={(e) => setVatRateDraft(e.target.checked ? DEFAULT_VAT_RATE : 0)}
                />
                <span>
                  VAT 8%{vatRateDraft > 0 ? `: +${formatVnd(vatCalc.vatAmount)}` : " (đang tắt)"}
                </span>
              </label>
              <span>
                Tổng: <strong style={{ color: "var(--text-primary)" }}>{formatVnd(vatCalc.totalAmount)}</strong>
              </span>
              <span
                style={{
                  fontWeight: 700,
                  color: vatCalc.totalAmount - paidAmountDraft > 0 ? "var(--red)" : "var(--green)",
                }}
              >
                {vatCalc.totalAmount === 0
                  ? "Chưa nhập số tiền"
                  : vatCalc.totalAmount - paidAmountDraft > 0
                    ? `Còn nợ: ${formatVnd(vatCalc.totalAmount - paidAmountDraft)}`
                    : "Đã thanh toán đủ"}
              </span>
            </div>
          </div>

          {/* Status & Payment Controls */}
          <div className="field-group">
            <span className="field-label">Trạng thái thanh toán & Chốt đơn</span>
            <div style={{ display: "flex", flexWrap: "wrap", gap: "8px", alignItems: "center" }}>
              <LiquidSegmented
                ariaLabel="Trạng thái thanh toán"
                value={lot.paymentStatus}
                onChange={handlePaymentChange}
                options={[
                  { value: "unpaid", label: "Chưa TT" },
                  { value: "deposited", label: "Đã cọc" },
                  { value: "partial", label: "1 phần" },
                  { value: "paid", label: "Đã TT" },
                ]}
              />
              <SpecularButton
                onClick={handleToggleDone}
                style={{
                  background: lot.isDone ? "var(--green-bg)" : undefined,
                  color: lot.isDone ? "var(--green)" : undefined,
                }}
              >
                <CheckCircle2 size={14} />
                <span>{lot.isDone ? "Đã chốt (DONE)" : "Đánh dấu DONE"}</span>
              </SpecularButton>
            </div>
          </div>

          {/* Notes */}
          <div className="field-group">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <label className="field-label" htmlFor="lot-notes-input">
                Ghi chú lô hàng
              </label>
              {notesDraft !== lot.notes ? (
                <SpecularButton
                  style={{ height: "24px", fontSize: "12px", padding: "0 10px" }}
                  disabled={savingNotes}
                  onClick={handleSaveNotes}
                >
                  {savingNotes ? "Đang lưu..." : "Lưu ghi chú"}
                </SpecularButton>
              ) : null}
            </div>
            <textarea
              id="lot-notes-input"
              className="textarea-field"
              value={notesDraft}
              placeholder="Ví dụ: Thiếu khoen, đã tất toán, chia làm 2 đợt may..."
              onChange={(e) => setNotesDraft(e.target.value)}
            />
          </div>

          {/* Linked Receiving History */}
          <div className="field-group">
            <span className="field-label">Lịch sử nhập hàng của lô ({entries.length})</span>
            {entriesError ? (
              <div className="error-banner">{entriesError}</div>
            ) : loadingEntries ? (
              <span style={{ fontSize: "12.5px", color: "var(--text-tertiary)" }}>
                Đang tải lịch sử nhập...
              </span>
            ) : entries.length === 0 ? (
              <span style={{ fontSize: "12.5px", color: "var(--text-tertiary)" }}>
                Chưa có đợt nhập nào được gắn vào lô này.
              </span>
            ) : (
              <table className="detail-table">
                <thead>
                  <tr>
                    <th>Ngày nhập</th>
                    <th>Size</th>
                    <th>SL</th>
                    <th>Ghi chú</th>
                    <th style={{ textAlign: "right" }}>Sửa</th>
                  </tr>
                </thead>
                <tbody>
                  {entries.map((e) => (
                    <tr key={e.id}>
                      <td className="tabular">{formatDateVn(e.receivedDate)}</td>
                      <td>
                        <strong>{e.size}</strong>
                      </td>
                      <td className="tabular">+{formatNumber(e.qtyReceived)}</td>
                      <td
                        className="truncate"
                        style={{ maxWidth: "120px", color: "var(--text-tertiary)" }}
                        title={e.notes}
                      >
                        {e.notes || "—"}
                      </td>
                      <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                        <button
                          type="button"
                          className="btn-icon"
                          aria-label={`Sửa phiếu nhập ${e.size} ngày ${e.receivedDate}`}
                          onClick={() => onEditReceipt(e)}
                        >
                          <Edit3 size={13} />
                        </button>
                        <button
                          type="button"
                          className="btn-icon"
                          style={{ color: "var(--red)" }}
                          aria-label={`Xóa phiếu nhập ${e.size} ngày ${e.receivedDate}`}
                          onClick={() => handleDeleteReceipt(e.id)}
                        >
                          <Trash2 size={13} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        <div className="drawer-footer">
          {confirmDelete ? (
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <span style={{ fontSize: "12.5px", color: "var(--red)", fontWeight: 600 }}>
                Xác nhận xóa lô này?
              </span>
              <SpecularButton variant="danger-ghost" onClick={handleDeleteLot}>
                Xóa hẳn
              </SpecularButton>
              <SpecularButton onClick={() => setConfirmDelete(false)}>
                Hủy
              </SpecularButton>
            </div>
          ) : (
            <SpecularButton
              variant="danger-ghost"
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 size={14} />
              <span>Xóa lô</span>
            </SpecularButton>
          )}

          <SpecularButton onClick={() => onOpenEdit(lot)}>
            <Edit3 size={14} />
            <span>Sửa đơn đặt</span>
          </SpecularButton>
        </div>
      </aside>
    </div>
  );
}
