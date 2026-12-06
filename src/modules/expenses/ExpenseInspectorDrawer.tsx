import { useEffect, useState } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import {
  Copy,
  Edit3,
  ExternalLink,
  FileText,
  FolderOpen,
  Paperclip,
  RefreshCw,
  Repeat,
  Trash2,
  X,
} from "lucide-react";
import { api } from "../../api";
import { LiquidSegmented, SpecularButton } from "../../components/LiquidPrimitives";
import type { ExpenseDto, ReceiptInfoDto, ReimbursementStatus } from "../../types";
import {
  expenseMethodLabel,
  expenseTypeLabel,
  formatDateVn,
  formatFileSize,
  formatMonthVn,
  formatVnd,
  reimbursementBadgeClass,
  reimbursementLabel,
} from "../../utils/format";

interface ExpenseInspectorDrawerProps {
  expense: ExpenseDto | null;
  onClose: () => void;
  onEdit: (expense: ExpenseDto) => void;
  onDuplicate: (expense: ExpenseDto) => Promise<void>;
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}

export function ExpenseInspectorDrawer({
  expense,
  onClose,
  onEdit,
  onDuplicate,
  onRefresh,
  onToast,
}: ExpenseInspectorDrawerProps) {
  const [receiptInfo, setReceiptInfo] = useState<ReceiptInfoDto | null>(null);
  const [loadingReceipt, setLoadingReceipt] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setConfirmDelete(false);
    setLightboxOpen(false);
    if (!expense || !expense.receiptFile) {
      setReceiptInfo(null);
      return;
    }
    let cancelled = false;
    setLoadingReceipt(true);
    api
      .readExpenseReceipt(expense.receiptFile, expense.receiptName)
      .then((info) => {
        if (!cancelled) setReceiptInfo(info);
      })
      .catch(() => {
        if (!cancelled) setReceiptInfo(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingReceipt(false);
      });
    return () => {
      cancelled = true;
    };
  }, [expense?.id, expense?.updatedAt, expense?.receiptFile]);

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setLightboxOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [lightboxOpen]);

  if (!expense) return null;

  const handleStatusChange = async (next: ReimbursementStatus) => {
    if (next === expense.reimbursementStatus) return;
    setBusy(true);
    try {
      await api.setExpenseReimbursement(expense.id, next);
      await onRefresh();
      onToast(`Đã chuyển trạng thái hoàn ứng: ${reimbursementLabel(next)}`);
    } catch (err) {
      onToast(`Lỗi: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleAttachOrReplaceReceipt = async () => {
    try {
      const selected = await openDialog({
        multiple: false,
        filters: [
          {
            name: "Hóa đơn (Ảnh / PDF)",
            extensions: ["png", "jpg", "jpeg", "webp", "gif", "heic", "pdf"],
          },
        ],
      });
      if (!selected) return;
      setBusy(true);
      const saved = await api.saveExpenseReceipt(selected);
      await api.updateExpense({
        id: expense.id,
        expenseType: expense.expenseType,
        branch: expense.branch,
        expenseDate: expense.expenseDate,
        billingMonth: expense.billingMonth,
        category: expense.category,
        title: expense.title,
        payer: expense.payer,
        paymentMethod: expense.paymentMethod,
        reimbursementStatus: expense.reimbursementStatus,
        amount: expense.amount,
        vendor: expense.vendor,
        notes: expense.notes,
        receiptFile: saved.fileName,
        receiptName: saved.originalName,
      });
      await onRefresh();
      onToast("Đã đính kèm hóa đơn");
    } catch (err) {
      onToast(`Lỗi đính kèm: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveReceipt = async () => {
    if (!expense.receiptFile) return;
    setBusy(true);
    try {
      await api.updateExpense({
        id: expense.id,
        expenseType: expense.expenseType,
        branch: expense.branch,
        expenseDate: expense.expenseDate,
        billingMonth: expense.billingMonth,
        category: expense.category,
        title: expense.title,
        payer: expense.payer,
        paymentMethod: expense.paymentMethod,
        reimbursementStatus: expense.reimbursementStatus,
        amount: expense.amount,
        vendor: expense.vendor,
        notes: expense.notes,
        receiptFile: "",
        receiptName: "",
      });
      await onRefresh();
      onToast("Đã gỡ tệp hóa đơn");
    } catch (err) {
      onToast(`Lỗi gỡ hóa đơn: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setBusy(true);
    try {
      await api.deleteExpense(expense.id);
      await onRefresh();
      onToast(`Đã xóa khoản chi: ${expense.title}`);
      onClose();
    } catch (err) {
      onToast(`Lỗi xóa: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="backdrop">
      <button
        type="button"
        className="backdrop-scrim"
        aria-label="Đóng chi tiết khoản chi"
        onClick={onClose}
      />
      <aside
        className="glass-drawer inspector-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={`Chi tiết khoản chi ${expense.title}`}
      >
        <div className="drawer-header">
          <div style={{ display: "flex", flexDirection: "column", gap: "6px", minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
              <span className="expense-cat-pill">
                <span
                  className="color-dot"
                  style={{ width: "8px", height: "8px", backgroundColor: expense.categoryColor }}
                />
                <span>{expense.category}</span>
              </span>
              <span className="badge badge-slate">{expenseTypeLabel(expense.expenseType)}</span>
              <span className="badge badge-slate">{expense.branch}</span>
              {expense.recurringTemplateId !== null ? (
                <span className="badge badge-slate" title="Tạo từ mẫu cố định hàng tháng">
                  <Repeat size={11} />
                  <span>Định kỳ</span>
                </span>
              ) : null}
            </div>
            <h2 style={{ margin: 0, fontSize: "17px", lineHeight: 1.3 }}>{expense.title}</h2>
          </div>

          <button
            type="button"
            className="btn-icon"
            aria-label="Đóng chi tiết khoản chi"
            onClick={onClose}
          >
            <X size={17} />
          </button>
        </div>

        <div className="drawer-body">
          {/* Amount Hero */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "12px 14px",
              borderRadius: "var(--radius-md)",
              border: "1px solid var(--border-hairline)",
              background: "var(--bg-input)",
            }}
          >
            <div>
              <div style={{ fontSize: "11.5px", color: "var(--text-tertiary)" }}>Số tiền chi</div>
              <div
                className="tabular"
                style={{ fontSize: "22px", fontWeight: 700, letterSpacing: "-0.02em" }}
              >
                {formatVnd(expense.amount)}
              </div>
            </div>
            <span className={reimbursementBadgeClass(expense.reimbursementStatus)}>
              {reimbursementLabel(expense.reimbursementStatus)}
            </span>
          </div>

          {/* 1-Click Reimbursement Switcher */}
          <div className="field-group">
            <span className="field-label">Cập nhật trạng thái hoàn ứng nhanh</span>
            <LiquidSegmented
              ariaLabel="Trạng thái hoàn ứng"
              value={expense.reimbursementStatus}
              onChange={(val) => void handleStatusChange(val)}
              options={[
                { value: "fund", label: "Quỹ shop" },
                { value: "pending", label: "Chờ hoàn ứng" },
                { value: "reimbursed", label: "Đã hoàn ứng" },
              ]}
            />
          </div>

          {/* Metadata Details */}
          <div className="expense-meta-grid">
            <div className="expense-meta-cell">
              <span className="expense-meta-label">Ngày chi</span>
              <span className="expense-meta-value tabular">{formatDateVn(expense.expenseDate)}</span>
            </div>
            {expense.expenseType === "monthly" ? (
              <div className="expense-meta-cell">
                <span className="expense-meta-label">Kỳ tháng</span>
                <span className="expense-meta-value">{formatMonthVn(expense.billingMonth)}</span>
              </div>
            ) : (
              <div className="expense-meta-cell">
                <span className="expense-meta-label">Hình thức</span>
                <span className="expense-meta-value">
                  {expenseMethodLabel(expense.paymentMethod)}
                </span>
              </div>
            )}
            <div className="expense-meta-cell">
              <span className="expense-meta-label">Người chi</span>
              <span className="expense-meta-value">{expense.payer}</span>
            </div>
            {expense.expenseType === "monthly" ? (
              <div className="expense-meta-cell">
                <span className="expense-meta-label">Hình thức</span>
                <span className="expense-meta-value">
                  {expenseMethodLabel(expense.paymentMethod)}
                </span>
              </div>
            ) : null}
            {expense.vendor ? (
              <div className="expense-meta-cell" style={{ gridColumn: "1 / -1" }}>
                <span className="expense-meta-label">Nhà cung cấp / Thợ / Chủ nhà</span>
                <span className="expense-meta-value">{expense.vendor}</span>
              </div>
            ) : null}
            {expense.reimbursedAt ? (
              <div className="expense-meta-cell" style={{ gridColumn: "1 / -1" }}>
                <span className="expense-meta-label">Ngày đã hoàn ứng</span>
                <span className="expense-meta-value tabular">
                  {formatDateVn(expense.reimbursedAt)}
                </span>
              </div>
            ) : null}
          </div>

          {/* Full Notes */}
          <div className="field-group">
            <span className="field-label">Diễn giải chi tiết</span>
            <div
              style={{
                padding: "10px 12px",
                borderRadius: "var(--radius-md)",
                border: "1px solid var(--border-hairline)",
                background: "var(--bg-input)",
                fontSize: "13px",
                lineHeight: 1.5,
                whiteSpace: "pre-wrap",
                color: expense.notes ? "var(--text-primary)" : "var(--text-tertiary)",
              }}
            >
              {expense.notes || "Chưa có diễn giải chi tiết."}
            </div>
          </div>

          {/* Receipt Preview Section */}
          <div className="field-group">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span className="field-label">Hóa đơn / Bill chuyển khoản</span>
              {expense.receiptFile ? (
                <button
                  type="button"
                  className="btn-ghost"
                  style={{ height: "24px", fontSize: "11.5px", padding: "0 8px" }}
                  disabled={busy}
                  onClick={() => void handleAttachOrReplaceReceipt()}
                >
                  <RefreshCw size={11} />
                  <span>Đổi tệp</span>
                </button>
              ) : null}
            </div>

            {expense.receiptFile ? (
              <div className="receipt-preview-box">
                {loadingReceipt ? (
                  <div style={{ padding: "18px", fontSize: "12.5px", color: "var(--text-tertiary)" }}>
                    Đang tải hóa đơn...
                  </div>
                ) : receiptInfo?.exists && receiptInfo.previewDataUrl ? (
                  <button
                    type="button"
                    className="receipt-preview-img-btn"
                    aria-label="Phóng to ảnh hóa đơn"
                    onClick={() => setLightboxOpen(true)}
                  >
                    <img
                      src={receiptInfo.previewDataUrl}
                      alt={receiptInfo.originalName}
                      className="receipt-preview-img"
                    />
                  </button>
                ) : (
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "10px",
                      padding: "12px",
                      color: receiptInfo?.exists ? "var(--text-secondary)" : "var(--red)",
                      fontSize: "12.5px",
                    }}
                  >
                    <FileText size={20} />
                    <span>
                      {receiptInfo?.exists
                        ? "Tệp PDF / HEIC — bấm Mở xem để đọc bằng ứng dụng mặc định trên Mac"
                        : "Không tìm thấy tệp hóa đơn trên ổ đĩa"}
                    </span>
                  </div>
                )}

                <div className="receipt-preview-meta">
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="truncate" style={{ fontSize: "12.5px", fontWeight: 600 }}>
                      {expense.receiptName || expense.receiptFile}
                    </div>
                    {receiptInfo?.exists ? (
                      <div style={{ fontSize: "11px", color: "var(--text-tertiary)" }}>
                        {formatFileSize(receiptInfo.sizeBytes)}
                      </div>
                    ) : null}
                  </div>
                  <div style={{ display: "flex", gap: "6px", flexShrink: 0 }}>
                    {receiptInfo?.exists ? (
                      <>
                        <SpecularButton
                          style={{ height: "28px", padding: "0 9px", fontSize: "12px" }}
                          onClick={() =>
                            void api
                              .openExpenseReceipt(expense.receiptFile)
                              .catch((err) => onToast(`Không mở được hóa đơn: ${String(err)}`))
                          }
                        >
                          <ExternalLink size={12} />
                          <span>Mở xem</span>
                        </SpecularButton>
                        <SpecularButton
                          style={{ height: "28px", padding: "0 9px", fontSize: "12px" }}
                          onClick={() =>
                            void api
                              .revealExpenseReceipt(expense.receiptFile)
                              .catch((err) => onToast(`Không mở được Finder: ${String(err)}`))
                          }
                        >
                          <FolderOpen size={12} />
                          <span>Finder</span>
                        </SpecularButton>
                      </>
                    ) : null}
                    <button
                      type="button"
                      className="btn-icon"
                      aria-label="Gỡ hóa đơn"
                      disabled={busy}
                      onClick={() => void handleRemoveReceipt()}
                    >
                      <Trash2 size={13} style={{ color: "var(--red)" }} />
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div>
                <SpecularButton
                  disabled={busy}
                  onClick={() => void handleAttachOrReplaceReceipt()}
                >
                  <Paperclip size={14} />
                  <span>Đính kèm ảnh hóa đơn / PDF</span>
                </SpecularButton>
              </div>
            )}
          </div>
        </div>

        <div className="drawer-footer">
          <button
            type="button"
            className="btn-danger-ghost"
            disabled={busy}
            onClick={() => void handleDelete()}
          >
            <Trash2 size={14} />
            <span>{confirmDelete ? "Bấm lại để xóa" : "Xóa"}</span>
          </button>

          <div style={{ display: "flex", gap: "8px" }}>
            <SpecularButton disabled={busy} onClick={() => void onDuplicate(expense)}>
              <Copy size={14} />
              <span>Nhân bản</span>
            </SpecularButton>
            <SpecularButton
              variant="primary"
              disabled={busy}
              onClick={() => onEdit(expense)}
            >
              <Edit3 size={14} />
              <span>Sửa</span>
            </SpecularButton>
          </div>
        </div>
      </aside>

      {lightboxOpen && receiptInfo?.previewDataUrl ? (
        <div className="receipt-lightbox" role="dialog" aria-modal="true" aria-label="Xem ảnh hóa đơn">
          <button
            type="button"
            className="backdrop-scrim"
            aria-label="Đóng xem ảnh hóa đơn"
            onClick={() => setLightboxOpen(false)}
          />
          <div className="receipt-lightbox-card glass-modal">
            <div className="modal-header" style={{ padding: "10px 14px" }}>
              <span className="truncate" style={{ fontSize: "13px", fontWeight: 600 }}>
                {receiptInfo.originalName}
              </span>
              <button
                type="button"
                className="btn-icon"
                aria-label="Đóng xem ảnh"
                onClick={() => setLightboxOpen(false)}
              >
                <X size={16} />
              </button>
            </div>
            <div style={{ padding: "12px", overflow: "auto", textAlign: "center" }}>
              <img
                src={receiptInfo.previewDataUrl}
                alt={receiptInfo.originalName}
                style={{ maxWidth: "84vw", maxHeight: "76vh", borderRadius: "var(--radius-sm)" }}
              />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
