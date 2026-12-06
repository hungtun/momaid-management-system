import { useEffect, useMemo, useRef, useState } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import {
  ChevronDown,
  ChevronUp,
  FileText,
  Paperclip,
  Plus,
  RefreshCw,
  Store,
  Trash2,
  X,
} from "lucide-react";
import { api } from "../../api";
import { LiquidSegmented, SpecularButton } from "../../components/LiquidPrimitives";
import { LiquidSelect, type LiquidSelectOption } from "../../components/LiquidSelect";
import type {
  ExpenseDto,
  ExpenseOptionsDto,
  ExpensePaymentMethod,
  ExpenseType,
  ReceiptInfoDto,
  ReimbursementStatus,
} from "../../types";
import {
  currentMonthIso,
  formatFileSize,
  formatNumber,
  parseVndInput,
  todayIso,
} from "../../utils/format";
import { ExpenseCombo } from "./ExpenseCombo";

interface ExpenseModalProps {
  open: boolean;
  editingExpense: ExpenseDto | null;
  options: ExpenseOptionsDto;
  defaultType: ExpenseType;
  defaultBranch: string;
  defaultMonth: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
  onToast: (msg: string) => void;
}

const METHOD_OPTIONS: LiquidSelectOption<ExpensePaymentMethod>[] = [
  { value: "bank", label: "Chuyển khoản" },
  { value: "cash", label: "Tiền mặt" },
  { value: "card", label: "Thẻ / POS" },
];

const REIMB_OPTIONS: LiquidSelectOption<ReimbursementStatus>[] = [
  { value: "fund", label: "Quỹ shop" },
  { value: "pending", label: "Chờ hoàn ứng" },
  { value: "reimbursed", label: "Đã hoàn ứng" },
];

export function ExpenseModal({
  open,
  editingExpense,
  options,
  defaultType,
  defaultBranch,
  defaultMonth,
  onClose,
  onSaved,
  onToast,
}: ExpenseModalProps) {
  const isEditing = editingExpense !== null;
  const visible = open || isEditing;

  const [expenseType, setExpenseType] = useState<ExpenseType>("setup");
  const [branch, setBranch] = useState("Nha Trang");
  const [expenseDate, setExpenseDate] = useState(todayIso());
  const [billingMonth, setBillingMonth] = useState(currentMonthIso());
  const [manualMonth, setManualMonth] = useState(false);
  const [category, setCategory] = useState("");
  const [title, setTitle] = useState("");
  const [payer, setPayer] = useState("Quỹ shop");
  const [paymentMethod, setPaymentMethod] = useState<ExpensePaymentMethod>("bank");
  const [reimbStatus, setReimbStatus] = useState<ReimbursementStatus>("fund");
  const [amount, setAmount] = useState(0);
  const [vendor, setVendor] = useState("");
  const [notes, setNotes] = useState("");

  const [receiptFile, setReceiptFile] = useState("");
  const [receiptName, setReceiptName] = useState("");
  const [receiptInfo, setReceiptInfo] = useState<ReceiptInfoDto | null>(null);
  const stagedFilesRef = useRef<string[]>([]);

  const [saving, setSaving] = useState(false);
  const [allowReassign, setAllowReassign] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fallbackBranch = options.branches[0]?.name ?? "Nha Trang";

  useEffect(() => {
    if (!visible) return;
    setError(null);
    setAllowReassign(false);
    setShowAdvanced(false);
    stagedFilesRef.current = [];

    if (editingExpense) {
      setExpenseType(editingExpense.expenseType);
      setBranch(editingExpense.branch);
      setExpenseDate(editingExpense.expenseDate);
      setBillingMonth(
        editingExpense.billingMonth || editingExpense.expenseDate.slice(0, 7) || currentMonthIso(),
      );
      setManualMonth(
        Boolean(
          editingExpense.billingMonth &&
            editingExpense.billingMonth !== editingExpense.expenseDate.slice(0, 7),
        ),
      );
      setCategory(editingExpense.category);
      setTitle(editingExpense.title);
      setPayer(editingExpense.payer);
      setPaymentMethod(editingExpense.paymentMethod);
      setReimbStatus(editingExpense.reimbursementStatus);
      setAmount(editingExpense.amount);
      setVendor(editingExpense.vendor);
      setNotes(editingExpense.notes);
      setReceiptFile(editingExpense.receiptFile);
      setReceiptName(editingExpense.receiptName);

      if (editingExpense.receiptFile) {
        api
          .readExpenseReceipt(editingExpense.receiptFile, editingExpense.receiptName)
          .then((info) => setReceiptInfo(info))
          .catch(() => setReceiptInfo(null));
      } else {
        setReceiptInfo(null);
      }
    } else {
      const today = todayIso();
      const targetMonth =
        defaultMonth && defaultMonth !== "all" ? defaultMonth : today.slice(0, 7);
      const initialDate =
        targetMonth === today.slice(0, 7) ? today : `${targetMonth}-01`;
      setExpenseType(defaultType);
      setBranch(
        defaultBranch && defaultBranch !== "all" ? defaultBranch : fallbackBranch,
      );
      setExpenseDate(initialDate);
      setBillingMonth(targetMonth);
      setManualMonth(false);
      setCategory("");
      setTitle("");
      setPayer("Quỹ shop");
      setPaymentMethod("bank");
      setReimbStatus("fund");
      setAmount(0);
      setVendor("");
      setNotes("");
      setReceiptFile("");
      setReceiptName("");
      setReceiptInfo(null);
    }
  }, [visible, editingExpense?.id, defaultType, defaultBranch, defaultMonth, fallbackBranch]);

  const branchOptions = useMemo<LiquidSelectOption[]>(() => {
    const names = new Set(options.branches.map((b) => b.name));
    if (branch && !names.has(branch)) names.add(branch);
    return Array.from(names).map((n) => ({ value: n, label: n }));
  }, [options.branches, branch]);

  const scopedCategories = useMemo(
    () => options.categories.filter((c) => c.expenseType === expenseType),
    [options.categories, expenseType],
  );

  const categoryComboItems = useMemo(
    () =>
      scopedCategories.map((c) => ({
        key: `${c.id}`,
        label: c.name,
        dotHex: c.colorHex,
      })),
    [scopedCategories],
  );

  const recentCategories = useMemo(
    () => scopedCategories.slice(0, 3),
    [scopedCategories],
  );

  const payerComboItems = useMemo(
    () =>
      options.payers.map((p) => ({
        key: `${p.id}`,
        label: p.name,
        tag: p.isFund ? "Quỹ" : undefined,
      })),
    [options.payers],
  );

  const recentPayers = useMemo(
    () => options.payers.slice(0, 3),
    [options.payers],
  );

  if (!visible) return null;

  const cleanupStagedReceipts = async (keepFile?: string) => {
    const toRemove = stagedFilesRef.current.filter((f) => f && f !== keepFile);
    stagedFilesRef.current = [];
    await Promise.all(
      toRemove.map((f) => api.deleteOrphanReceipt(f).catch(() => {})),
    );
  };

  const handleClose = () => {
    void cleanupStagedReceipts();
    onClose();
  };

  const handlePickReceipt = async () => {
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
      const saved = await api.saveExpenseReceipt(selected);
      stagedFilesRef.current.push(saved.fileName);
      setReceiptFile(saved.fileName);
      setReceiptName(saved.originalName);
      setReceiptInfo(saved);
    } catch (err) {
      setError(String(err));
    }
  };

  const handleClearReceipt = () => {
    setReceiptFile("");
    setReceiptName("");
    setReceiptInfo(null);
  };

  const handleSelectPayer = (nextName: string, isFundHint?: boolean) => {
    setPayer(nextName);
    const matched = options.payers.find(
      (p) => p.name.toLowerCase() === nextName.trim().toLowerCase(),
    );
    const isFund = isFundHint ?? matched?.isFund ?? nextName.toLowerCase().includes("quỹ");
    if (!isEditing) {
      setReimbStatus(isFund ? "fund" : "pending");
    } else if (isFund && reimbStatus !== "fund") {
      setReimbStatus("fund");
    } else if (!isFund && reimbStatus === "fund") {
      setReimbStatus("pending");
    }
  };

  const persistExpense = async (addAnother: boolean) => {
    setError(null);
    if (!category.trim()) {
      setError("Vui lòng chọn hoặc nhập hạng mục");
      return;
    }
    if (!payer.trim()) {
      setError("Vui lòng nhập người chi");
      return;
    }
    if (amount <= 0) {
      setError("Số tiền cần lớn hơn 0₫");
      return;
    }

    const effectiveTitle = title.trim() || category.trim();

    setSaving(true);
    try {
      const effectiveBilling =
        expenseType === "monthly" ? billingMonth : expenseDate.slice(0, 7);

      if (editingExpense) {
        await api.updateExpense({
          id: editingExpense.id,
          expenseType,
          branch,
          expenseDate,
          billingMonth: effectiveBilling,
          category: category.trim(),
          title: effectiveTitle,
          payer: payer.trim(),
          paymentMethod,
          reimbursementStatus: reimbStatus,
          amount,
          vendor: vendor.trim(),
          notes: notes.trim(),
          receiptFile,
          receiptName,
        });
        await cleanupStagedReceipts(receiptFile);
        await onSaved();
        onToast(`Đã cập nhật khoản chi: ${effectiveTitle}`);
        onClose();
      } else {
        await api.createExpense({
          expenseType,
          branch,
          expenseDate,
          billingMonth: effectiveBilling,
          category: category.trim(),
          title: effectiveTitle,
          payer: payer.trim(),
          paymentMethod,
          reimbursementStatus: reimbStatus,
          amount,
          vendor: vendor.trim(),
          notes: notes.trim(),
          receiptFile,
          receiptName,
          recurringTemplateId: null,
        });
        await cleanupStagedReceipts(receiptFile);
        await onSaved();
        onToast(`Đã ghi khoản chi: ${effectiveTitle}`);

        if (addAnother) {
          setTitle("");
          setAmount(0);
          setVendor("");
          setNotes("");
          setReceiptFile("");
          setReceiptName("");
          setReceiptInfo(null);
          stagedFilesRef.current = [];
        } else {
          onClose();
        }
      }
    } catch (err) {
      setError(String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void persistExpense(false);
  };

  return (
    <div className="backdrop-center">
      <button
        type="button"
        className="backdrop-scrim"
        aria-label="Đóng biểu mẫu khoản chi"
        onClick={handleClose}
      />
      <form
        className="glass-modal modal-card"
        role="dialog"
        aria-modal="true"
        aria-label={isEditing ? `Sửa khoản chi · ${branch}` : `Ghi khoản chi · ${branch}`}
        onSubmit={handleSubmit}
      >
        <div className="modal-header">
          <div>
            <h2 style={{ margin: 0, fontSize: "17px" }}>
              {isEditing
                ? `Sửa khoản chi · ${branch}`
                : expenseType === "setup"
                  ? `Ghi chi phí mở chi nhánh · ${branch}`
                  : `Ghi chi phí hàng tháng · ${branch}`}
            </h2>
            <span style={{ fontSize: "12px", color: "var(--text-tertiary)" }}>
              {expenseType === "setup"
                ? "Khoản đầu tư ban đầu khi setup chi nhánh (tách biệt chi phí hàng tháng)"
                : "Chi phí vận hành định kỳ theo kỳ tháng"}
            </span>
          </div>
          <button
            type="button"
            className="btn-icon"
            aria-label="Đóng biểu mẫu khoản chi"
            onClick={handleClose}
          >
            <X size={17} />
          </button>
        </div>

        <div className="modal-body">
          {error ? <div className="error-banner">{error}</div> : null}

          <div className="expense-context-bar">
            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
              <span className="expense-context-pill">
                <Store size={13} aria-hidden="true" />
                <span>Chi nhánh: {branch}</span>
              </span>
              <span className="badge badge-slate">
                {expenseType === "setup" ? "Mở chi nhánh (1 lần)" : "Hàng tháng (Vận hành)"}
              </span>
            </div>
            {isEditing ? (
              <button
                type="button"
                className="btn-ghost"
                style={{ height: "24px", fontSize: "12px", padding: "0 8px" }}
                onClick={() => setAllowReassign((v) => !v)}
              >
                {allowReassign ? "Khóa lại" : "Đổi chi nhánh / loại"}
              </button>
            ) : null}
          </div>

          {isEditing && allowReassign ? (
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "minmax(0, 1.15fr) minmax(0, 0.85fr)",
                gap: "12px",
                alignItems: "end",
              }}
            >
              <div className="field-group">
                <span className="field-label">Phân loại</span>
                <LiquidSegmented
                  ariaLabel="Phân loại chi phí"
                  value={expenseType}
                  onChange={(next) => {
                    setExpenseType(next);
                    const stillValid = options.categories.some(
                      (c) =>
                        c.expenseType === next &&
                        c.name.toLowerCase() === category.trim().toLowerCase(),
                    );
                    if (!stillValid) setCategory("");
                  }}
                  options={[
                    { value: "monthly", label: "Hàng tháng" },
                    { value: "setup", label: "Mở chi nhánh" },
                  ]}
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="exp-branch">
                  Chi nhánh
                </label>
                <LiquidSelect
                  id="exp-branch"
                  fullWidth
                  ariaLabel="Chọn chi nhánh"
                  value={branch}
                  onChange={setBranch}
                  options={branchOptions}
                />
              </div>
            </div>
          ) : null}

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "minmax(0, 1.35fr) 176px",
              gap: "12px",
            }}
          >
            <div className="field-group">
              <label className="field-label" htmlFor="exp-title">
                Nội dung chi
              </label>
              <input
                id="exp-title"
                type="text"
                className="input-field"
                placeholder={
                  expenseType === "setup"
                    ? "VD: Bảng hiệu Alu (để trống tự lấy theo hạng mục)"
                    : "VD: Tiền nhà T12 (để trống tự lấy theo hạng mục)"
                }
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="exp-amount">
                Số tiền (₫)
              </label>
              <input
                id="exp-amount"
                type="text"
                inputMode="numeric"
                className="input-field tabular"
                style={{ fontWeight: 700 }}
                value={amount > 0 ? formatNumber(amount) : ""}
                placeholder="0"
                onChange={(e) => setAmount(parseVndInput(e.target.value))}
                required
              />
            </div>
          </div>

          <div className="form-grid-2">
            <div className="field-group">
              <label className="field-label" htmlFor="exp-category">
                Hạng mục
              </label>
              <ExpenseCombo
                id="exp-category"
                value={category}
                items={categoryComboItems}
                ariaLabel="Hạng mục chi phí"
                placeholder="Chọn hoặc gõ hạng mục..."
                onChangeText={setCategory}
                onSelectItem={(item) => setCategory(item.label)}
                required
              />
              {recentCategories.length > 0 ? (
                <div className="saved-chip-row">
                  {recentCategories.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className="saved-chip"
                      data-active={category.trim().toLowerCase() === c.name.toLowerCase()}
                      title={c.name}
                      onClick={() => setCategory(c.name)}
                    >
                      <span
                        className="color-dot"
                        style={{ width: "9px", height: "9px", backgroundColor: c.colorHex }}
                      />
                      <span className="truncate">{c.name}</span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="exp-payer">
                Người chi
              </label>
              <ExpenseCombo
                id="exp-payer"
                value={payer}
                items={payerComboItems}
                ariaLabel="Người chi"
                placeholder="VD: Quỹ shop, Hưng, Mai..."
                onChangeText={(next) => handleSelectPayer(next)}
                onSelectItem={(item) =>
                  handleSelectPayer(item.label, item.tag === "Quỹ")
                }
                required
              />
              {recentPayers.length > 0 ? (
                <div className="saved-chip-row">
                  {recentPayers.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className="saved-chip"
                      data-active={payer.trim().toLowerCase() === p.name.toLowerCase()}
                      title={p.name}
                      onClick={() => handleSelectPayer(p.name, p.isFund)}
                    >
                      <span className="truncate">{p.name}</span>
                    </button>
                  ))}
                </div>
              ) : null}
              {reimbStatus !== "fund" && !showAdvanced ? (
                <label
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "6px",
                    fontSize: "12px",
                    color: "var(--text-secondary)",
                    marginTop: "2px",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={reimbStatus === "reimbursed"}
                    onChange={(e) =>
                      setReimbStatus(e.target.checked ? "reimbursed" : "pending")
                    }
                  />
                  <span>Đã hoàn ứng xong</span>
                </label>
              ) : null}
            </div>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "165px minmax(0, 1fr)",
              gap: "12px",
            }}
          >
            <div className="field-group">
              <label className="field-label" htmlFor="exp-date">
                Ngày chi
              </label>
              <input
                id="exp-date"
                type="date"
                className="input-field"
                value={expenseDate}
                onChange={(e) => {
                  const val = e.target.value;
                  setExpenseDate(val);
                  if (!manualMonth && val.length >= 7) {
                    setBillingMonth(val.slice(0, 7));
                  }
                }}
                required
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="exp-notes">
                Diễn giải (tùy chọn)
              </label>
              <input
                id="exp-notes"
                type="text"
                className="input-field"
                placeholder="Ghi chú thêm nếu cần..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </div>

          {/* Utility row: Attach Receipt + Toggle Optional Fields */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", flexWrap: "wrap" }}>
            {receiptFile ? (
              <div className="receipt-attach-card" style={{ flex: 1, minWidth: "240px" }}>
                {receiptInfo?.previewDataUrl ? (
                  <img
                    src={receiptInfo.previewDataUrl}
                    alt={receiptName || "Ảnh hóa đơn"}
                    className="receipt-thumb-sm"
                  />
                ) : (
                  <div className="receipt-thumb-file">
                    <FileText size={18} />
                  </div>
                )}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div className="truncate" style={{ fontSize: "12.5px", fontWeight: 600 }}>
                    {receiptName || receiptFile}
                  </div>
                  <div style={{ fontSize: "11px", color: "var(--text-tertiary)" }}>
                    {receiptInfo?.exists
                      ? `${formatFileSize(receiptInfo.sizeBytes)} · Lưu offline`
                      : "Đang tải tệp..."}
                  </div>
                </div>
                <div style={{ display: "flex", gap: "4px", flexShrink: 0 }}>
                  <SpecularButton
                    style={{ height: "26px", padding: "0 8px", fontSize: "11.5px" }}
                    onClick={handlePickReceipt}
                  >
                    <RefreshCw size={12} />
                    <span>Đổi</span>
                  </SpecularButton>
                  <button
                    type="button"
                    className="btn-icon"
                    aria-label="Gỡ hóa đơn đính kèm"
                    onClick={handleClearReceipt}
                  >
                    <Trash2 size={13} style={{ color: "var(--red)" }} />
                  </button>
                </div>
              </div>
            ) : (
              <SpecularButton onClick={handlePickReceipt}>
                <Paperclip size={14} />
                <span>Đính kèm hóa đơn</span>
              </SpecularButton>
            )}

            <button
              type="button"
              className="btn-ghost"
              style={{ height: "30px", fontSize: "12px", padding: "0 10px", gap: "5px" }}
              onClick={() => setShowAdvanced((v) => !v)}
            >
              <span>Tùy chọn thêm</span>
              {showAdvanced ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            </button>
          </div>

          {showAdvanced ? (
            <div className="expense-advanced-box">
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns:
                    expenseType === "monthly" ? "repeat(3, minmax(0, 1fr))" : "repeat(2, minmax(0, 1fr))",
                  gap: "10px",
                }}
              >
                <div className="field-group">
                  <label className="field-label" htmlFor="exp-method">
                    Hình thức
                  </label>
                  <LiquidSelect
                    id="exp-method"
                    fullWidth
                    ariaLabel="Hình thức thanh toán"
                    value={paymentMethod}
                    onChange={setPaymentMethod}
                    options={METHOD_OPTIONS}
                  />
                </div>

                <div className="field-group">
                  <label className="field-label" htmlFor="exp-reimb">
                    Hoàn ứng
                  </label>
                  <LiquidSelect
                    id="exp-reimb"
                    fullWidth
                    ariaLabel="Trạng thái hoàn ứng"
                    value={reimbStatus}
                    onChange={setReimbStatus}
                    options={REIMB_OPTIONS}
                  />
                </div>

                {expenseType === "monthly" ? (
                  <div className="field-group">
                    <label className="field-label" htmlFor="exp-month">
                      Kỳ hạch toán
                    </label>
                    <input
                      id="exp-month"
                      type="month"
                      className="input-field"
                      value={billingMonth}
                      onChange={(e) => {
                        setBillingMonth(e.target.value);
                        setManualMonth(true);
                      }}
                    />
                  </div>
                ) : null}
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="exp-vendor">
                  Nhà cung cấp / Thợ / Chủ nhà
                </label>
                <input
                  id="exp-vendor"
                  type="text"
                  className="input-field"
                  placeholder="VD: Quảng cáo Minh Anh, Cô Lan chủ nhà..."
                  value={vendor}
                  onChange={(e) => setVendor(e.target.value)}
                />
              </div>
            </div>
          ) : null}
        </div>

        <div className="modal-footer">
          <SpecularButton onClick={handleClose}>Hủy</SpecularButton>
          {!isEditing ? (
            <SpecularButton
              disabled={saving}
              onClick={() => void persistExpense(true)}
            >
              <Plus size={14} />
              <span>Lưu &amp; Thêm tiếp</span>
            </SpecularButton>
          ) : null}
          <SpecularButton variant="primary" type="submit" disabled={saving}>
            {saving
              ? "Đang lưu..."
              : isEditing
                ? "Lưu thay đổi"
                : "Lưu khoản chi"}
          </SpecularButton>
        </div>
      </form>
    </div>
  );
}
