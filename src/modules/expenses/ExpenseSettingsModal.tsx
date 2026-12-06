import { useEffect, useMemo, useState } from "react";
import { Edit3, Plus, Settings2, Trash2, X } from "lucide-react";
import { api } from "../../api";
import { LiquidSegmented, SpecularButton } from "../../components/LiquidPrimitives";
import { LiquidSelect, type LiquidSelectOption } from "../../components/LiquidSelect";
import type { ExpenseOptionsDto, ExpenseType } from "../../types";
import { formatMonthVn, formatNumber, formatVnd, parseVndInput } from "../../utils/format";

interface ExpenseSettingsModalProps {
  open: boolean;
  options: ExpenseOptionsDto;
  initialTab?: SettingsTab;
  embedded?: boolean;
  defaultType: ExpenseType;
  defaultBranch: string;
  defaultMonth: string;
  onClose: () => void;
  onChanged: () => Promise<void>;
  onToast: (msg: string) => void;
}

export type SettingsTab = "budgets" | "categories" | "payers" | "branches";

export function ExpenseSettingsModal({
  open,
  options,
  initialTab = "budgets",
  embedded = false,
  defaultType,
  defaultBranch,
  defaultMonth,
  onClose,
  onChanged,
  onToast,
}: ExpenseSettingsModalProps) {
  const [tab, setTab] = useState<SettingsTab>("budgets");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Budgets tab state
  const [bType, setBType] = useState<ExpenseType>("setup");
  const [bBranch, setBBranch] = useState("Nha Trang");
  const [bPeriod, setBPeriod] = useState("default");
  const [bTotalAmount, setBTotalAmount] = useState(0);
  const [bCatDrafts, setBCatDrafts] = useState<Record<string, number>>({});

  // Categories tab state
  const [catType, setCatType] = useState<ExpenseType>("setup");
  const [editingCatId, setEditingCatId] = useState<number | null>(null);
  const [catName, setCatName] = useState("");
  const [catHex, setCatHex] = useState("#5c6234");

  // Payers tab state
  const [editingPayerId, setEditingPayerId] = useState<number | null>(null);
  const [payerName, setPayerName] = useState("");
  const [payerIsFund, setPayerIsFund] = useState(false);

  // Branches tab state
  const [editingBranchId, setEditingBranchId] = useState<number | null>(null);
  const [branchName, setBranchName] = useState("");

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setBType(defaultType);
    setBBranch(
      defaultBranch && defaultBranch !== "all"
        ? defaultBranch
        : options.branches[0]?.name ?? "Nha Trang",
    );
    setBPeriod(defaultMonth && defaultMonth !== "all" ? defaultMonth : "default");
    setCatType(defaultType);
    setEditingCatId(null);
    setCatName("");
    setCatHex("#5c6234");
    setEditingPayerId(null);
    setPayerName("");
    setPayerIsFund(false);
    setEditingBranchId(null);
    setBranchName("");
    setError(null);
  }, [open, initialTab, defaultType, defaultBranch, defaultMonth]);

  const effectivePeriodKey = bType === "setup" ? "all" : bPeriod || "default";

  useEffect(() => {
    if (!open) return;
    const totalMatch = options.budgets.find(
      (b) =>
        b.expenseType === bType &&
        b.branch === bBranch &&
        b.periodKey === effectivePeriodKey &&
        b.category === "",
    );
    setBTotalAmount(totalMatch?.budgetAmount ?? 0);

    const nextDrafts: Record<string, number> = {};
    for (const c of options.categories) {
      if (c.expenseType !== bType) continue;
      const match = options.budgets.find(
        (b) =>
          b.expenseType === bType &&
          b.branch === bBranch &&
          b.periodKey === effectivePeriodKey &&
          b.category === c.name,
      );
      nextDrafts[c.name] = match?.budgetAmount ?? 0;
    }
    setBCatDrafts(nextDrafts);
  }, [open, options.budgets, options.categories, bType, bBranch, effectivePeriodKey]);

  const branchSelectOptions = useMemo<LiquidSelectOption[]>(
    () => options.branches.map((b) => ({ value: b.name, label: b.name })),
    [options.branches],
  );

  const periodOptions = useMemo<LiquidSelectOption[]>(
    () => [
      { value: "default", label: "Mặc định hàng tháng" },
      ...options.months.map((m) => ({ value: m, label: formatMonthVn(m) })),
    ],
    [options.months],
  );

  const scopedCategories = useMemo(
    () =>
      [...options.categories]
        .filter((c) => c.expenseType === catType)
        .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id),
    [options.categories, catType],
  );

  const budgetCategories = useMemo(
    () =>
      [...options.categories]
        .filter((c) => c.expenseType === bType)
        .sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id),
    [options.categories, bType],
  );

  if (!open) return null;

  const handleSaveTotalBudget = async () => {
    setError(null);
    setBusy(true);
    try {
      await api.upsertExpenseBudget({
        expenseType: bType,
        branch: bBranch,
        periodKey: effectivePeriodKey,
        category: "",
        budgetAmount: bTotalAmount,
      });
      await onChanged();
      onToast(`Đã lưu ngân sách tổng cho ${bBranch}`);
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCategoryBudget = async (categoryName: string) => {
    setError(null);
    setBusy(true);
    try {
      await api.upsertExpenseBudget({
        expenseType: bType,
        branch: bBranch,
        periodKey: effectivePeriodKey,
        category: categoryName,
        budgetAmount: bCatDrafts[categoryName] ?? 0,
      });
      await onChanged();
      onToast(`Đã lưu định mức: ${categoryName}`);
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!catName.trim()) {
      setError("Nhập tên hạng mục");
      return;
    }
    setBusy(true);
    try {
      await api.upsertExpenseCategory({
        id: editingCatId,
        expenseType: catType,
        name: catName.trim(),
        colorHex: catHex,
      });
      await onChanged();
      onToast(editingCatId ? "Đã cập nhật hạng mục" : "Đã thêm hạng mục");
      setEditingCatId(null);
      setCatName("");
      setCatHex("#5c6234");
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCategory = async (id: number, name: string) => {
    setError(null);
    setBusy(true);
    try {
      await api.deleteExpenseCategory(id);
      await onChanged();
      onToast(`Đã xóa hạng mục: ${name}`);
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSavePayer = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!payerName.trim()) {
      setError("Nhập tên người chi / quỹ");
      return;
    }
    setBusy(true);
    try {
      await api.upsertExpensePayer({
        id: editingPayerId,
        name: payerName.trim(),
        isFund: payerIsFund,
      });
      await onChanged();
      onToast(editingPayerId ? "Đã cập nhật người chi" : "Đã thêm người chi");
      setEditingPayerId(null);
      setPayerName("");
      setPayerIsFund(false);
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDeletePayer = async (id: number, name: string) => {
    setError(null);
    setBusy(true);
    try {
      await api.deleteExpensePayer(id);
      await onChanged();
      onToast(`Đã xóa người chi: ${name}`);
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveBranch = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!branchName.trim()) {
      setError("Nhập tên chi nhánh");
      return;
    }
    setBusy(true);
    try {
      await api.upsertExpenseBranch({
        id: editingBranchId,
        name: branchName.trim(),
      });
      await onChanged();
      onToast(editingBranchId ? "Đã đổi tên chi nhánh" : "Đã thêm chi nhánh mới");
      setEditingBranchId(null);
      setBranchName("");
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteBranch = async (id: number, name: string) => {
    setError(null);
    setBusy(true);
    try {
      await api.deleteExpenseBranch(id);
      await onChanged();
      onToast(`Đã xóa chi nhánh: ${name}`);
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  };

  const bodyContent = (
    <div className={embedded ? "settings-embedded-body" : "modal-body"}>
      {!embedded ? (
        <LiquidSegmented
          ariaLabel="Chọn mục thiết lập"
          value={tab}
          onChange={(next) => {
            setTab(next);
            setError(null);
          }}
          options={[
            { value: "budgets", label: "Ngân sách" },
            { value: "categories", label: "Hạng mục" },
            { value: "payers", label: "Người chi" },
            { value: "branches", label: "Chi nhánh" },
          ]}
        />
      ) : null}

      {error ? <div className="error-banner">{error}</div> : null}

          {tab === "budgets" ? (
            <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns:
                    bType === "monthly" ? "auto 160px 180px" : "auto 180px",
                  gap: "10px",
                  alignItems: "end",
                }}
              >
                <div className="field-group">
                  <span className="field-label">Phân loại</span>
                  <LiquidSegmented
                    ariaLabel="Phân loại ngân sách"
                    value={bType}
                    onChange={setBType}
                    options={[
                      { value: "monthly", label: "Hàng tháng" },
                      { value: "setup", label: "Mở chi nhánh" },
                    ]}
                  />
                </div>
                <div className="field-group">
                  <span className="field-label">Chi nhánh</span>
                  <LiquidSelect
                    fullWidth
                    ariaLabel="Chi nhánh ngân sách"
                    value={bBranch}
                    onChange={setBBranch}
                    options={branchSelectOptions}
                  />
                </div>
                {bType === "monthly" ? (
                  <div className="field-group">
                    <span className="field-label">Áp dụng cho kỳ</span>
                    <LiquidSelect
                      fullWidth
                      ariaLabel="Kỳ áp dụng ngân sách"
                      value={bPeriod}
                      onChange={setBPeriod}
                      options={periodOptions}
                    />
                  </div>
                ) : null}
              </div>

              <div className="money-panel" style={{ display: "flex", alignItems: "end", gap: "10px" }}>
                <div className="field-group" style={{ flex: 1 }}>
                  <label className="field-label" htmlFor="budget-total-input">
                    Tổng ngân sách dự toán ({bType === "setup" ? `Mở shop ${bBranch}` : `${bBranch} · ${formatMonthVn(effectivePeriodKey)}`})
                  </label>
                  <input
                    id="budget-total-input"
                    type="text"
                    inputMode="numeric"
                    className="input-field tabular"
                    style={{ fontWeight: 700 }}
                    value={bTotalAmount > 0 ? formatNumber(bTotalAmount) : ""}
                    placeholder="VD: 250.000.000"
                    onChange={(e) => setBTotalAmount(parseVndInput(e.target.value))}
                  />
                </div>
                <SpecularButton
                  variant="primary"
                  disabled={busy}
                  onClick={() => void handleSaveTotalBudget()}
                >
                  Lưu tổng
                </SpecularButton>
              </div>

              <div className="field-group">
                <span className="field-label">Định mức từng hạng mục (tùy chọn)</span>
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  {budgetCategories.map((c) => (
                    <div key={c.id} className="settings-list-row">
                      <span style={{ display: "flex", alignItems: "center", gap: "8px", flex: 1, minWidth: 0 }}>
                        <span
                          className="color-dot"
                          style={{ width: "10px", height: "10px", backgroundColor: c.colorHex }}
                        />
                        <span className="truncate" style={{ fontSize: "13px" }}>{c.name}</span>
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        aria-label={`Định mức ${c.name}`}
                        className="input-field tabular"
                        style={{ width: "150px", textAlign: "right" }}
                        value={(bCatDrafts[c.name] ?? 0) > 0 ? formatNumber(bCatDrafts[c.name] ?? 0) : ""}
                        placeholder="0₫"
                        onChange={(e) =>
                          setBCatDrafts((prev) => ({
                            ...prev,
                            [c.name]: parseVndInput(e.target.value),
                          }))
                        }
                      />
                      <SpecularButton
                        disabled={busy}
                        onClick={() => void handleSaveCategoryBudget(c.name)}
                      >
                        Lưu
                      </SpecularButton>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : null}

          {tab === "categories" ? (
            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              <LiquidSegmented
                ariaLabel="Nhóm hạng mục"
                value={catType}
                onChange={(next) => {
                  setCatType(next);
                  setEditingCatId(null);
                  setCatName("");
                }}
                options={[
                  { value: "monthly", label: "Hạng mục Hàng tháng" },
                  { value: "setup", label: "Hạng mục Mở chi nhánh" },
                ]}
              />

              <form onSubmit={handleSaveCategory} style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                <input
                  type="color"
                  aria-label="Màu hạng mục"
                  value={catHex}
                  onChange={(e) => setCatHex(e.target.value)}
                  className="color-picker-swatch"
                  style={{ width: "34px", height: "32px" }}
                />
                <input
                  type="text"
                  className="input-field"
                  style={{ flex: 1 }}
                  placeholder="Tên hạng mục mới..."
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                />
                {editingCatId ? (
                  <SpecularButton
                    onClick={() => {
                      setEditingCatId(null);
                      setCatName("");
                    }}
                  >
                    Hủy
                  </SpecularButton>
                ) : null}
                <SpecularButton variant="primary" type="submit" disabled={busy}>
                  <Plus size={14} />
                  <span>{editingCatId ? "Cập nhật" : "Thêm"}</span>
                </SpecularButton>
              </form>

              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                {scopedCategories.map((c) => (
                  <div key={c.id} className="settings-list-row">
                    <span style={{ display: "flex", alignItems: "center", gap: "9px", flex: 1 }}>
                      <span
                        className="color-dot"
                        style={{ width: "12px", height: "12px", backgroundColor: c.colorHex }}
                      />
                      <span style={{ fontSize: "13px", fontWeight: 500 }}>{c.name}</span>
                    </span>
                    <button
                      type="button"
                      className="btn-icon"
                      aria-label={`Sửa hạng mục ${c.name}`}
                      onClick={() => {
                        setEditingCatId(c.id);
                        setCatName(c.name);
                        setCatHex(c.colorHex);
                      }}
                    >
                      <Edit3 size={13} />
                    </button>
                    <button
                      type="button"
                      className="btn-icon"
                      aria-label={`Xóa hạng mục ${c.name}`}
                      onClick={() => void handleDeleteCategory(c.id, c.name)}
                    >
                      <Trash2 size={13} style={{ color: "var(--red)" }} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {tab === "payers" ? (
            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              <form
                onSubmit={handleSavePayer}
                style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}
              >
                <input
                  type="text"
                  className="input-field"
                  style={{ flex: 1, minWidth: "180px" }}
                  placeholder="Tên người chi hoặc quỹ (VD: Hưng, Mai, Quỹ shop)..."
                  value={payerName}
                  onChange={(e) => setPayerName(e.target.value)}
                />
                <label style={{ display: "inline-flex", alignItems: "center", gap: "6px", fontSize: "12.5px" }}>
                  <input
                    type="checkbox"
                    checked={payerIsFund}
                    onChange={(e) => setPayerIsFund(e.target.checked)}
                  />
                  <span>Là quỹ shop (không cần hoàn ứng)</span>
                </label>
                {editingPayerId ? (
                  <SpecularButton
                    onClick={() => {
                      setEditingPayerId(null);
                      setPayerName("");
                      setPayerIsFund(false);
                    }}
                  >
                    Hủy
                  </SpecularButton>
                ) : null}
                <SpecularButton variant="primary" type="submit" disabled={busy}>
                  <Plus size={14} />
                  <span>{editingPayerId ? "Cập nhật" : "Thêm"}</span>
                </SpecularButton>
              </form>

              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                {options.payers.map((p) => (
                  <div key={p.id} className="settings-list-row">
                    <span style={{ display: "flex", alignItems: "center", gap: "8px", flex: 1 }}>
                      <span style={{ fontSize: "13px", fontWeight: 500 }}>{p.name}</span>
                      {p.isFund ? (
                        <span className="badge badge-slate">Quỹ shop</span>
                      ) : (
                        <span className="badge badge-amber">Cá nhân / Ứng tiền</span>
                      )}
                    </span>
                    <button
                      type="button"
                      className="btn-icon"
                      aria-label={`Sửa người chi ${p.name}`}
                      onClick={() => {
                        setEditingPayerId(p.id);
                        setPayerName(p.name);
                        setPayerIsFund(p.isFund);
                      }}
                    >
                      <Edit3 size={13} />
                    </button>
                    <button
                      type="button"
                      className="btn-icon"
                      aria-label={`Xóa người chi ${p.name}`}
                      onClick={() => void handleDeletePayer(p.id, p.name)}
                    >
                      <Trash2 size={13} style={{ color: "var(--red)" }} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {tab === "branches" ? (
            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              <form onSubmit={handleSaveBranch} style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                <input
                  type="text"
                  className="input-field"
                  style={{ flex: 1 }}
                  placeholder="Tên chi nhánh mới (VD: Đà Nẵng, TP.HCM, Online)..."
                  value={branchName}
                  onChange={(e) => setBranchName(e.target.value)}
                />
                {editingBranchId ? (
                  <SpecularButton
                    onClick={() => {
                      setEditingBranchId(null);
                      setBranchName("");
                    }}
                  >
                    Hủy
                  </SpecularButton>
                ) : null}
                <SpecularButton variant="primary" type="submit" disabled={busy}>
                  <Plus size={14} />
                  <span>{editingBranchId ? "Đổi tên" : "Thêm chi nhánh"}</span>
                </SpecularButton>
              </form>

              <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                {options.branches.map((b) => (
                  <div key={b.id} className="settings-list-row">
                    <span style={{ flex: 1, fontSize: "13.5px", fontWeight: 600 }}>{b.name}</span>
                    <span className={b.setupCompleted ? "badge badge-green" : "badge badge-amber"}>
                      {b.setupCompleted ? "Đã ổn định" : "Đang setup"}
                    </span>
                    <SpecularButton
                      style={{ height: "26px", padding: "0 9px", fontSize: "11.5px" }}
                      disabled={busy}
                      onClick={async () => {
                        setError(null);
                        setBusy(true);
                        try {
                          await api.setBranchSetupCompleted(b.id, !b.setupCompleted);
                          await onChanged();
                          onToast(
                            !b.setupCompleted
                              ? `Đã chốt hoàn tất mở chi nhánh ${b.name}`
                              : `Đã mở lại mục setup cho ${b.name}`,
                          );
                        } catch (err) {
                          setError(String(err));
                        } finally {
                          setBusy(false);
                        }
                      }}
                    >
                      {b.setupCompleted ? "Mở lại setup" : "Chốt mở CN"}
                    </SpecularButton>
                    <button
                      type="button"
                      className="btn-icon"
                      aria-label={`Đổi tên chi nhánh ${b.name}`}
                      onClick={() => {
                        setEditingBranchId(b.id);
                        setBranchName(b.name);
                      }}
                    >
                      <Edit3 size={13} />
                    </button>
                    <button
                      type="button"
                      className="btn-icon"
                      aria-label={`Xóa chi nhánh ${b.name}`}
                      onClick={() => void handleDeleteBranch(b.id, b.name)}
                    >
                      <Trash2 size={13} style={{ color: "var(--red)" }} />
                    </button>
                  </div>
                ))}
              </div>

              {options.budgets.length > 0 ? (
                <div style={{ fontSize: "11.5px", color: "var(--text-tertiary)" }}>
                  Đang có {options.budgets.length} định mức ngân sách đang cấu hình (gồm{" "}
                  {options.budgets
                    .filter((b) => b.category === "")
                    .map((b) => `${b.branch}: ${formatVnd(b.budgetAmount)}`)
                    .slice(0, 3)
                    .join(" · ")}
                  ).
                </div>
              ) : null}
            </div>
          ) : null}
    </div>
  );

  if (embedded) return bodyContent;

  return (
    <div className="backdrop-center">
      <button
        type="button"
        className="backdrop-scrim"
        aria-label="Đóng thiết lập chi phí"
        onClick={onClose}
      />
      <div
        className="glass-modal modal-card modal-card-lg"
        role="dialog"
        aria-modal="true"
        aria-label="Thiết lập chi phí: Ngân sách, Hạng mục, Người chi, Chi nhánh"
      >
        <div className="modal-header">
          <div>
            <h2 style={{ margin: 0, fontSize: "17px", display: "flex", alignItems: "center", gap: "8px" }}>
              <Settings2 size={17} />
              <span>Thiết lập Chi phí</span>
            </h2>
            <span style={{ fontSize: "12px", color: "var(--text-tertiary)" }}>
              Ngân sách dự toán, danh sách hạng mục màu RGB, người chi &amp; chi nhánh
            </span>
          </div>
          <button
            type="button"
            className="btn-icon"
            aria-label="Đóng thiết lập chi phí"
            onClick={onClose}
          >
            <X size={17} />
          </button>
        </div>

        {bodyContent}

        <div className="modal-footer">
          <SpecularButton onClick={onClose}>Đóng</SpecularButton>
        </div>
      </div>
    </div>
  );
}
