import { useEffect, useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Edit3,
  Plus,
  Repeat,
  Sparkles,
  Store,
  Trash2,
  X,
} from "lucide-react";
import { api } from "../../api";
import { SpecularButton } from "../../components/LiquidPrimitives";
import { LiquidSelect, type LiquidSelectOption } from "../../components/LiquidSelect";
import type {
  ExpenseDto,
  ExpenseOptionsDto,
  ExpensePaymentMethod,
  RecurringExpenseDto,
  ReimbursementStatus,
} from "../../types";
import {
  currentMonthIso,
  formatMonthVn,
  formatNumber,
  formatVnd,
  parseVndInput,
} from "../../utils/format";
import { ExpenseCombo } from "./ExpenseCombo";

interface RecurringExpensesModalProps {
  open: boolean;
  branch: string;
  options: ExpenseOptionsDto;
  expenses: ExpenseDto[];
  defaultMonth: string;
  onClose: () => void;
  onChanged: () => Promise<void>;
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
];

export function RecurringExpensesModal({
  open,
  branch: lockedBranch,
  options,
  expenses,
  defaultMonth,
  onClose,
  onChanged,
  onToast,
}: RecurringExpensesModalProps) {
  const [targetMonth, setTargetMonth] = useState(currentMonthIso());

  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [category, setCategory] = useState("Thuê mặt bằng");
  const [title, setTitle] = useState("");
  const [payer, setPayer] = useState("Quỹ shop");
  const [method, setMethod] = useState<ExpensePaymentMethod>("bank");
  const [reimb, setReimb] = useState<ReimbursementStatus>("fund");
  const [amount, setAmount] = useState(0);
  const [dayOfMonth, setDayOfMonth] = useState(5);
  const [vendor, setVendor] = useState("");
  const [notes, setNotes] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [showMore, setShowMore] = useState(false);

  const [busy, setBusy] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setTargetMonth(
      defaultMonth && defaultMonth !== "all" ? defaultMonth : currentMonthIso(),
    );
    setFormOpen(false);
    setEditingId(null);
    setConfirmDeleteId(null);
    setError(null);
  }, [open, lockedBranch, defaultMonth]);

  const monthlyCategoryItems = useMemo(
    () =>
      options.categories
        .filter((c) => c.expenseType === "monthly")
        .map((c) => ({
          key: `${c.id}`,
          label: c.name,
          dotHex: c.colorHex,
        })),
    [options.categories],
  );

  const payerItems = useMemo(
    () =>
      options.payers.map((p) => ({
        key: `${p.id}`,
        label: p.name,
        tag: p.isFund ? "Quỹ" : undefined,
      })),
    [options.payers],
  );

  const generatedTemplateIds = useMemo(() => {
    const set = new Set<number>();
    for (const e of expenses) {
      if (e.billingMonth === targetMonth && e.recurringTemplateId !== null) {
        set.add(e.recurringTemplateId);
      }
    }
    return set;
  }, [expenses, targetMonth]);

  const visibleTemplates = useMemo(
    () => options.recurringTemplates.filter((t) => t.branch === lockedBranch),
    [options.recurringTemplates, lockedBranch],
  );

  const pendingGenerateCount = useMemo(
    () =>
      visibleTemplates.filter((t) => t.isActive && !generatedTemplateIds.has(t.id))
        .length,
    [visibleTemplates, generatedTemplateIds],
  );

  if (!open) return null;

  const resetForm = () => {
    setEditingId(null);
    setCategory("Thuê mặt bằng");
    setTitle("");
    setPayer("Quỹ shop");
    setMethod("bank");
    setReimb("fund");
    setAmount(0);
    setDayOfMonth(5);
    setVendor("");
    setNotes("");
    setIsActive(true);
    setShowMore(false);
    setError(null);
  };

  const startAdd = () => {
    resetForm();
    setFormOpen(true);
  };

  const startEdit = (tpl: RecurringExpenseDto) => {
    setEditingId(tpl.id);
    setCategory(tpl.category);
    setTitle(tpl.title);
    setPayer(tpl.payer);
    setMethod(tpl.paymentMethod);
    setReimb(tpl.reimbursementStatus === "pending" ? "pending" : "fund");
    setAmount(tpl.amount);
    setDayOfMonth(tpl.dayOfMonth);
    setVendor(tpl.vendor);
    setNotes(tpl.notes);
    setIsActive(tpl.isActive);
    setShowMore(false);
    setError(null);
    setFormOpen(true);
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!category.trim() || !payer.trim() || amount <= 0) {
      setError("Vui lòng chọn hạng mục, người chi và nhập số tiền > 0");
      return;
    }
    const effectiveTitle = title.trim() || category.trim();
    setBusy(true);
    try {
      await api.upsertRecurringExpense({
        id: editingId,
        branch: lockedBranch,
        category: category.trim(),
        title: effectiveTitle,
        payer: payer.trim(),
        paymentMethod: method,
        reimbursementStatus: reimb,
        amount,
        dayOfMonth,
        vendor: vendor.trim(),
        notes: notes.trim(),
        isActive,
      });
      await onChanged();
      onToast(editingId ? "Đã cập nhật mẫu cố định" : "Đã thêm mẫu chi phí cố định");
      setFormOpen(false);
      resetForm();
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleActive = async (tpl: RecurringExpenseDto) => {
    setBusy(true);
    try {
      await api.upsertRecurringExpense({
        id: tpl.id,
        branch: tpl.branch,
        category: tpl.category,
        title: tpl.title,
        payer: tpl.payer,
        paymentMethod: tpl.paymentMethod,
        reimbursementStatus: tpl.reimbursementStatus,
        amount: tpl.amount,
        dayOfMonth: tpl.dayOfMonth,
        vendor: tpl.vendor,
        notes: tpl.notes,
        isActive: !tpl.isActive,
      });
      await onChanged();
    } catch (err) {
      onToast(`Lỗi: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (confirmDeleteId !== id) {
      setConfirmDeleteId(id);
      return;
    }
    setBusy(true);
    try {
      await api.deleteRecurringExpense(id);
      setConfirmDeleteId(null);
      await onChanged();
      onToast("Đã xóa mẫu chi phí cố định");
    } catch (err) {
      onToast(`Lỗi xóa: ${String(err)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleGenerate = async () => {
    setError(null);
    setBusy(true);
    try {
      const res = await api.generateRecurringExpenses(targetMonth, lockedBranch);
      await onChanged();
      if (res.createdCount > 0) {
        onToast(
          `Đã sinh ${res.createdCount} khoản chi cố định cho ${formatMonthVn(targetMonth)}`,
        );
      } else {
        onToast(
          `Các mẫu đang bật đều đã có trong ${formatMonthVn(targetMonth)}`,
        );
      }
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="backdrop-center">
      <button
        type="button"
        className="backdrop-scrim"
        aria-label="Đóng mẫu chi phí cố định"
        onClick={onClose}
      />
      <div
        className="glass-modal modal-card modal-card-lg"
        role="dialog"
        aria-modal="true"
        aria-label="Mẫu chi phí cố định hàng tháng"
      >
        <div className="modal-header">
          <div>
            <h2 style={{ margin: 0, fontSize: "17px", display: "flex", alignItems: "center", gap: "8px" }}>
              <Repeat size={17} />
              <span>Mẫu chi phí cố định · {lockedBranch}</span>
            </h2>
            <span style={{ fontSize: "12px", color: "var(--text-tertiary)" }}>
              Chỉ áp dụng cho chi nhánh {lockedBranch} — sinh nhanh tiền nhà, điện nước, phần mềm, lương cứng đầu mỗi tháng
            </span>
          </div>
          <button
            type="button"
            className="btn-icon"
            aria-label="Đóng mẫu chi phí cố định"
            onClick={onClose}
          >
            <X size={17} />
          </button>
        </div>

        <div className="modal-body">
          {error ? <div className="error-banner">{error}</div> : null}

          {/* Generate Bar */}
          <div className="recurring-generate-bar">
            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
              <span className="expense-context-pill">
                <Store size={13} aria-hidden="true" />
                <span>{lockedBranch}</span>
              </span>
              <label className="field-label" htmlFor="rec-gen-month" style={{ margin: 0 }}>
                Kỳ sinh:
              </label>
              <input
                id="rec-gen-month"
                type="month"
                className="input-field"
                style={{ width: "148px" }}
                value={targetMonth}
                onChange={(e) => setTargetMonth(e.target.value)}
              />
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <SpecularButton onClick={startAdd}>
                <Plus size={14} />
                <span>Thêm mẫu mới</span>
              </SpecularButton>
              <SpecularButton
                variant="primary"
                disabled={busy || pendingGenerateCount === 0}
                onClick={() => void handleGenerate()}
              >
                <Sparkles size={14} />
                <span>
                  {pendingGenerateCount > 0
                    ? `Sinh ${pendingGenerateCount} khoản (${formatMonthVn(targetMonth)})`
                    : `Đã sinh đủ ${formatMonthVn(targetMonth)}`}
                </span>
              </SpecularButton>
            </div>
          </div>

          {/* Collapsible Create/Edit Form */}
          {formOpen ? (
            <form className="recurring-form-card" onSubmit={handleSaveTemplate}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <strong style={{ fontSize: "13px" }}>
                  {editingId ? "Sửa mẫu chi phí cố định" : "Tạo mẫu chi phí cố định mới"}
                </strong>
                <button
                  type="button"
                  className="btn-ghost"
                  style={{ height: "24px", fontSize: "12px", padding: "0 8px" }}
                  onClick={() => setFormOpen(false)}
                >
                  Thu gọn
                </button>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.35fr) 170px", gap: "10px" }}>
                <div className="field-group">
                  <label className="field-label" htmlFor="tpl-title">Tên khoản chi ({lockedBranch})</label>
                  <input
                    id="tpl-title"
                    type="text"
                    className="input-field"
                    placeholder={`VD: Tiền nhà ${lockedBranch} (để trống lấy theo hạng mục)`}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="tpl-amount">Số tiền dự kiến (₫)</label>
                  <input
                    id="tpl-amount"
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
                  <label className="field-label" htmlFor="tpl-cat">Hạng mục</label>
                  <ExpenseCombo
                    id="tpl-cat"
                    value={category}
                    items={monthlyCategoryItems}
                    ariaLabel="Hạng mục mẫu cố định"
                    onChangeText={setCategory}
                    onSelectItem={(item) => setCategory(item.label)}
                    required
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="tpl-payer">Người chi</label>
                  <ExpenseCombo
                    id="tpl-payer"
                    value={payer}
                    items={payerItems}
                    ariaLabel="Người chi mẫu cố định"
                    onChangeText={setPayer}
                    onSelectItem={(item) => {
                      setPayer(item.label);
                      setReimb(item.tag === "Quỹ" ? "fund" : "pending");
                    }}
                    required
                  />
                </div>
              </div>

              {showMore ? (
                <div className="expense-advanced-box">
                  <div className="money-input-grid">
                    <div className="field-group">
                      <label className="field-label" htmlFor="tpl-day">Ngày chi (1–31)</label>
                      <input
                        id="tpl-day"
                        type="number"
                        min={1}
                        max={31}
                        className="input-field tabular"
                        value={dayOfMonth}
                        onChange={(e) =>
                          setDayOfMonth(Math.min(31, Math.max(1, Number.parseInt(e.target.value, 10) || 1)))
                        }
                      />
                    </div>
                    <div className="field-group">
                      <label className="field-label" htmlFor="tpl-method">Hình thức</label>
                      <LiquidSelect
                        id="tpl-method"
                        fullWidth
                        ariaLabel="Hình thức mẫu cố định"
                        value={method}
                        onChange={setMethod}
                        options={METHOD_OPTIONS}
                      />
                    </div>
                    <div className="field-group">
                      <label className="field-label" htmlFor="tpl-reimb">Hoàn ứng</label>
                      <LiquidSelect
                        id="tpl-reimb"
                        fullWidth
                        ariaLabel="Hoàn ứng mẫu cố định"
                        value={reimb}
                        onChange={setReimb}
                        options={REIMB_OPTIONS}
                      />
                    </div>
                  </div>

                  <div className="field-group">
                    <label className="field-label" htmlFor="tpl-notes">Diễn giải (tùy chọn)</label>
                    <input
                      id="tpl-notes"
                      type="text"
                      className="input-field"
                      placeholder="Ghi chú thêm nếu cần..."
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                    />
                  </div>

                  <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "12.5px" }}>
                    <input
                      type="checkbox"
                      checked={isActive}
                      onChange={(e) => setIsActive(e.target.checked)}
                    />
                    <span>Đang kích hoạt để sinh tự động hàng tháng</span>
                  </label>
                </div>
              ) : null}

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                <button
                  type="button"
                  className="btn-ghost"
                  style={{ height: "28px", fontSize: "12px", padding: "0 9px", gap: "5px" }}
                  onClick={() => setShowMore((v) => !v)}
                >
                  <span>Tùy chọn thêm (Ngày chi: mùng {dayOfMonth})</span>
                  {showMore ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                </button>

                <SpecularButton variant="primary" type="submit" disabled={busy}>
                  {editingId ? "Cập nhật mẫu" : "Lưu mẫu"}
                </SpecularButton>
              </div>
            </form>
          ) : null}

          {/* Templates List */}
          {visibleTemplates.length === 0 ? (
            <div className="empty-state" style={{ padding: "28px 16px" }}>
              <p style={{ margin: 0, fontWeight: 600 }}>Chưa có mẫu chi phí cố định nào</p>
              <span style={{ fontSize: "12.5px", color: "var(--text-tertiary)" }}>
                Thêm các khoản lặp lại như tiền thuê nhà, điện nước, internet, phần mềm POS để sinh nhanh đầu tháng.
              </span>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              {visibleTemplates.map((tpl) => {
                const alreadyGenerated = generatedTemplateIds.has(tpl.id);
                return (
                  <div
                    key={tpl.id}
                    className="recurring-card"
                    style={{ opacity: tpl.isActive ? 1 : 0.62 }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: "10px", minWidth: 0, flex: 1 }}>
                      <input
                        type="checkbox"
                        aria-label={`Bật/tắt mẫu ${tpl.title}`}
                        checked={tpl.isActive}
                        disabled={busy}
                        onChange={() => void handleToggleActive(tpl)}
                      />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
                          <span style={{ fontWeight: 600, fontSize: "13.5px" }}>{tpl.title}</span>
                          <span className="expense-cat-pill">
                            <span
                              className="color-dot"
                              style={{ width: "7px", height: "7px", backgroundColor: tpl.categoryColor }}
                            />
                            <span>{tpl.category}</span>
                          </span>
                          <span className="badge badge-slate">{tpl.branch}</span>
                          {alreadyGenerated ? (
                            <span className="badge badge-green">
                              Đã sinh {formatMonthVn(targetMonth)}
                            </span>
                          ) : (
                            <span className="badge badge-slate">
                              Chưa sinh {formatMonthVn(targetMonth)}
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: "12px", color: "var(--text-tertiary)", marginTop: "2px" }}>
                          Ngày {tpl.dayOfMonth} hàng tháng · {tpl.payer}
                          {tpl.vendor ? ` · ${tpl.vendor}` : ""}
                          {tpl.notes ? ` · ${tpl.notes}` : ""}
                        </div>
                      </div>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0 }}>
                      <span className="tabular" style={{ fontWeight: 700, fontSize: "13.5px" }}>
                        {formatVnd(tpl.amount)}
                      </span>
                      <button
                        type="button"
                        className="btn-icon"
                        aria-label={`Sửa mẫu ${tpl.title}`}
                        onClick={() => startEdit(tpl)}
                      >
                        <Edit3 size={14} />
                      </button>
                      <button
                        type="button"
                        className="btn-icon"
                        aria-label={
                          confirmDeleteId === tpl.id
                            ? `Xác nhận xóa mẫu ${tpl.title}`
                            : `Xóa mẫu ${tpl.title}`
                        }
                        onClick={() => void handleDelete(tpl.id)}
                      >
                        <Trash2
                          size={14}
                          style={{
                            color: confirmDeleteId === tpl.id ? "var(--red)" : undefined,
                          }}
                        />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="modal-footer">
          <SpecularButton onClick={onClose}>Đóng</SpecularButton>
        </div>
      </div>
    </div>
  );
}
