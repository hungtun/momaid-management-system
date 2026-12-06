import { useEffect, useState } from "react";
import { Check, Palette, Plus, Settings2, Tag, Trash2, X } from "lucide-react";
import { api } from "../../api";
import type { CatalogOptionsDto } from "../../types";
import { LiquidSegmented, SpecularButton } from "../../components/LiquidPrimitives";
import { formatNumber, formatVnd, parseVndInput } from "../../utils/format";

interface LibraryModalProps {
  open: boolean;
  options: CatalogOptionsDto;
  initialTab?: LibraryTab;
  embedded?: boolean;
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}

export type LibraryTab = "colors" | "models";

export function LibraryModal({
  open,
  options,
  initialTab = "colors",
  embedded = false,
  onClose,
  onRefresh,
  onToast,
}: LibraryModalProps) {
  const [tab, setTab] = useState<LibraryTab>(initialTab);

  useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

  const [editingColorId, setEditingColorId] = useState<number | null>(null);
  const [colorName, setColorName] = useState("");
  const [colorHex, setColorHex] = useState("#5c6234");
  const [savingColor, setSavingColor] = useState(false);

  const [editingModelId, setEditingModelId] = useState<number | null>(null);
  const [modelCode, setModelCode] = useState("");
  const [modelDisplayName, setModelDisplayName] = useState("");
  const [modelDefaultPrice, setModelDefaultPrice] = useState(0);
  const [modelNotes, setModelNotes] = useState("");
  const [savingModel, setSavingModel] = useState(false);

  if (!open) return null;

  const handleSaveColor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!colorName.trim()) return;
    setSavingColor(true);
    try {
      await api.upsertSavedColor({
        id: editingColorId,
        name: colorName.trim(),
        hex: colorHex,
      });
      setEditingColorId(null);
      setColorName("");
      await onRefresh();
      onToast("Đã lưu màu vào bảng màu");
    } catch (err) {
      onToast(`Lỗi lưu màu: ${String(err)}`);
    } finally {
      setSavingColor(false);
    }
  };

  const handleDeleteColor = async (id: number, name: string) => {
    try {
      await api.deleteSavedColor(id);
      if (editingColorId === id) {
        setEditingColorId(null);
        setColorName("");
      }
      await onRefresh();
      onToast(`Đã xóa màu ${name}`);
    } catch (err) {
      onToast(`Lỗi xóa màu: ${String(err)}`);
    }
  };

  const handleSaveModel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modelCode.trim()) return;
    setSavingModel(true);
    try {
      await api.upsertSavedModel({
        id: editingModelId,
        code: modelCode.trim().toUpperCase(),
        displayName: modelDisplayName.trim(),
        defaultUnitPrice: modelDefaultPrice,
        notes: modelNotes.trim(),
      });
      setEditingModelId(null);
      setModelCode("");
      setModelDisplayName("");
      setModelDefaultPrice(0);
      setModelNotes("");
      await onRefresh();
      onToast("Đã lưu mẫu vào thư viện");
    } catch (err) {
      onToast(`Lỗi lưu mẫu: ${String(err)}`);
    } finally {
      setSavingModel(false);
    }
  };

  const handleDeleteModel = async (id: number, code: string) => {
    try {
      await api.deleteSavedModel(id);
      if (editingModelId === id) {
        setEditingModelId(null);
        setModelCode("");
        setModelDisplayName("");
        setModelDefaultPrice(0);
        setModelNotes("");
      }
      await onRefresh();
      onToast(`Đã xóa mẫu ${code}`);
    } catch (err) {
      onToast(`Lỗi xóa mẫu: ${String(err)}`);
    }
  };

  const bodyContent = (
    <div className={embedded ? "settings-embedded-body" : "modal-body"}>
      {tab === "colors" ? (
            <>
              <form
                onSubmit={handleSaveColor}
                style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}
              >
                <Palette size={16} aria-hidden="true" style={{ color: "var(--accent)", flexShrink: 0 }} />
                <input
                  type="color"
                  className="color-picker-swatch"
                  aria-label="Chọn màu RGB để lưu"
                  value={colorHex}
                  onChange={(e) => setColorHex(e.target.value.toLowerCase())}
                />
                <input
                  type="text"
                  className="input-field"
                  style={{ flex: 1, minWidth: "160px" }}
                  placeholder="Tên màu (VD: Xanh bơ, Đỏ rượu)..."
                  aria-label="Tên màu muốn lưu"
                  value={colorName}
                  onChange={(e) => setColorName(e.target.value)}
                  required
                />
                <SpecularButton type="submit" variant="primary" disabled={savingColor}>
                  {editingColorId !== null ? <Check size={14} /> : <Plus size={14} />}
                  <span>{editingColorId !== null ? "Cập nhật" : "Lưu màu"}</span>
                </SpecularButton>
                {editingColorId !== null ? (
                  <SpecularButton
                    onClick={() => {
                      setEditingColorId(null);
                      setColorName("");
                    }}
                  >
                    Hủy
                  </SpecularButton>
                ) : null}
              </form>

              {options.savedColors.length === 0 ? (
                <div className="empty-state" style={{ padding: "28px 16px" }}>
                  <p style={{ margin: 0, fontSize: "13px" }}>
                    Chưa có màu nào trong bảng màu. Thêm ở trên hoặc tạo đơn mới app sẽ tự lưu.
                  </p>
                </div>
              ) : (
                <div className="library-item-grid">
                  {options.savedColors.map((sc) => (
                    <div key={sc.id} className="library-item-card">
                      <button
                        type="button"
                        className="library-item-select"
                        onClick={() => {
                          setEditingColorId(sc.id);
                          setColorName(sc.name);
                          setColorHex(sc.hex);
                        }}
                      >
                        <span className="color-dot" style={{ backgroundColor: sc.hex }} />
                        <span className="truncate">
                          <strong style={{ fontSize: "13px" }}>{sc.name}</strong>
                        </span>
                        <span
                          className="tabular"
                          style={{ fontSize: "11px", color: "var(--text-tertiary)", marginLeft: "auto" }}
                        >
                          {sc.hex.toUpperCase()}
                        </span>
                      </button>
                      <button
                        type="button"
                        className="btn-icon"
                        aria-label={`Xóa màu ${sc.name}`}
                        style={{ color: "var(--red)", width: "26px", height: "26px" }}
                        onClick={() => handleDeleteColor(sc.id, sc.name)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          ) : (
            <>
              <form
                onSubmit={handleSaveModel}
                style={{ display: "flex", flexDirection: "column", gap: "8px" }}
              >
                <div className="form-grid-3">
                  <div className="field-group">
                    <label className="field-label" htmlFor="lib-model-code">
                      Mã mẫu
                    </label>
                    <input
                      id="lib-model-code"
                      type="text"
                      className="input-field"
                      placeholder="VD: MMS"
                      value={modelCode}
                      onChange={(e) => setModelCode(e.target.value.toUpperCase())}
                      required
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label" htmlFor="lib-model-name">
                      Tên / mô tả
                    </label>
                    <input
                      id="lib-model-name"
                      type="text"
                      className="input-field"
                      placeholder="VD: Áo kiểu cổ nơ"
                      value={modelDisplayName}
                      onChange={(e) => setModelDisplayName(e.target.value)}
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label" htmlFor="lib-model-price">
                      Đơn giá chưa VAT (₫)
                    </label>
                    <input
                      id="lib-model-price"
                      type="text"
                      inputMode="numeric"
                      className="input-field tabular"
                      placeholder="0"
                      value={modelDefaultPrice > 0 ? formatNumber(modelDefaultPrice) : ""}
                      onChange={(e) => setModelDefaultPrice(parseVndInput(e.target.value))}
                    />
                  </div>
                </div>
                <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                  <Tag size={15} aria-hidden="true" style={{ color: "var(--accent)", flexShrink: 0 }} />
                  <input
                    type="text"
                    className="input-field"
                    style={{ flex: 1 }}
                    placeholder="Ghi chú chất vải / lưu ý may (tùy chọn)..."
                    aria-label="Ghi chú mẫu"
                    value={modelNotes}
                    onChange={(e) => setModelNotes(e.target.value)}
                  />
                  <SpecularButton type="submit" variant="primary" disabled={savingModel}>
                    {editingModelId !== null ? <Check size={14} /> : <Plus size={14} />}
                    <span>{editingModelId !== null ? "Cập nhật" : "Lưu mẫu"}</span>
                  </SpecularButton>
                  {editingModelId !== null ? (
                    <SpecularButton
                      onClick={() => {
                        setEditingModelId(null);
                        setModelCode("");
                        setModelDisplayName("");
                        setModelDefaultPrice(0);
                        setModelNotes("");
                      }}
                    >
                      Hủy
                    </SpecularButton>
                  ) : null}
                </div>
              </form>

              {options.savedModels.length === 0 ? (
                <div className="empty-state" style={{ padding: "28px 16px" }}>
                  <p style={{ margin: 0, fontSize: "13px" }}>
                    Chưa có mẫu nào được lưu. Thêm ở trên hoặc tạo đơn hàng mới để tự ghi nhớ.
                  </p>
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  {options.savedModels.map((sm) => (
                    <div key={sm.id} className="library-item-card">
                      <button
                        type="button"
                        className="library-item-select"
                        style={{ flexDirection: "column", alignItems: "flex-start", gap: "2px" }}
                        onClick={() => {
                          setEditingModelId(sm.id);
                          setModelCode(sm.code);
                          setModelDisplayName(sm.displayName);
                          setModelDefaultPrice(sm.defaultUnitPrice);
                          setModelNotes(sm.notes);
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                          <span className="code-tag">{sm.code}</span>
                          {sm.displayName ? (
                            <strong style={{ fontSize: "13px" }}>{sm.displayName}</strong>
                          ) : null}
                          {sm.defaultUnitPrice > 0 ? (
                            <span
                              className="tabular"
                              style={{ fontSize: "12px", color: "var(--accent)", fontWeight: 600 }}
                            >
                              {formatVnd(sm.defaultUnitPrice)}/c (chưa VAT)
                            </span>
                          ) : null}
                        </div>
                        {sm.notes ? (
                          <span style={{ fontSize: "11.5px", color: "var(--text-tertiary)" }}>
                            {sm.notes}
                          </span>
                        ) : null}
                      </button>
                      <button
                        type="button"
                        className="btn-icon"
                        aria-label={`Xóa mẫu ${sm.code}`}
                        style={{ color: "var(--red)", width: "26px", height: "26px" }}
                        onClick={() => handleDeleteModel(sm.id, sm.code)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
    </div>
  );

  if (embedded) return bodyContent;

  return (
    <div className="backdrop-center">
      <button
        type="button"
        className="backdrop-scrim"
        aria-label="Đóng thư viện Mẫu & Màu"
        onClick={onClose}
      />
      <div
        className="glass-modal modal-card"
        role="dialog"
        aria-modal="true"
        aria-label="Thiết lập Đặt hàng: Mẫu & Bảng màu"
      >
        <div className="modal-header">
          <div>
            <h2 style={{ margin: 0, fontSize: "17px", display: "flex", alignItems: "center", gap: "8px" }}>
              <Settings2 size={17} />
              <span>Thiết lập Đặt hàng</span>
            </h2>
            <span style={{ fontSize: "12px", color: "var(--text-tertiary)" }}>
              Quản lý bảng màu RGB &amp; danh sách mẫu sản phẩm
            </span>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <LiquidSegmented
              ariaLabel="Chọn mục thư viện"
              value={tab}
              onChange={setTab}
              options={[
                { value: "colors", label: "Bảng màu", count: options.savedColors.length },
                { value: "models", label: "Thư viện mẫu", count: options.savedModels.length },
              ]}
            />
            <button
              type="button"
              className="btn-icon"
              aria-label="Đóng hộp thoại thư viện"
              onClick={onClose}
            >
              <X size={17} />
            </button>
          </div>
        </div>

        {bodyContent}

        <div className="modal-footer">
          <span style={{ fontSize: "12px", color: "var(--text-tertiary)" }}>
            Bấm vào 1 mục bất kỳ để sửa nhanh
          </span>
          <SpecularButton onClick={onClose}>Đóng</SpecularButton>
        </div>
      </div>
    </div>
  );
}
