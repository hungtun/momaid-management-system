import { useState } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { FileUp, Trash2, X } from "lucide-react";
import { api } from "../../api";
import type { ImportPreviewDto } from "../../types";
import { LiquidSegmented, SpecularButton } from "../../components/LiquidPrimitives";
import { formatNumber } from "../../utils/format";

interface ImportCsvModalProps {
  open: boolean;
  onClose: () => void;
  onImported: () => Promise<void>;
  onToast: (msg: string) => void;
}

export function ImportCsvModal({
  open,
  onClose,
  onImported,
  onToast,
}: ImportCsvModalProps) {
  const [ordersPath, setOrdersPath] = useState<string | null>(null);
  const [receivingPath, setReceivingPath] = useState<string | null>(null);
  const [mode, setMode] = useState<"replace" | "merge">("replace");
  const [preview, setPreview] = useState<ImportPreviewDto | null>(null);
  const [loading, setLoading] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const refreshPreview = async (nextOrders: string | null, nextReceiving: string | null) => {
    if (!nextOrders && !nextReceiving) {
      setPreview(null);
      return;
    }
    setError(null);
    try {
      const p = await api.previewCsvFiles(nextOrders, nextReceiving);
      setPreview(p);
    } catch (err) {
      setError(String(err));
    }
  };

  const pickFile = async (which: "orders" | "receiving") => {
    try {
      const selected = await openDialog({
        multiple: false,
        filters: [{ name: "CSV", extensions: ["csv"] }],
      });
      if (typeof selected === "string") {
        if (which === "orders") {
          setOrdersPath(selected);
          await refreshPreview(selected, receivingPath);
        } else {
          setReceivingPath(selected);
          await refreshPreview(ordersPath, selected);
        }
      }
    } catch (err) {
      setError(`Không thể mở hộp thoại chọn tệp: ${String(err)}`);
    }
  };

  const handleImport = async () => {
    if (!ordersPath && !receivingPath) {
      setError("Vui lòng chọn ít nhất một tệp CSV.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await api.importCsvFiles(ordersPath, receivingPath, mode === "replace");
      await onImported();
      onToast(
        `Đã nhập ${res.orderLotsImported} lô đặt và ${res.receivingEntriesImported} phiếu nhập`,
      );
      onClose();
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  };

  const handleClearAll = async () => {
    setLoading(true);
    setError(null);
    try {
      await api.clearAllData();
      await onImported();
      setConfirmClear(false);
      onToast("Đã xóa toàn bộ dữ liệu trong cơ sở dữ liệu");
      onClose();
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="backdrop-center">
      <button
        type="button"
        className="backdrop-scrim"
        aria-label="Đóng nhập CSV"
        onClick={onClose}
      />
      <div
        className="glass-modal modal-card modal-card-sm"
        role="dialog"
        aria-modal="true"
        aria-label="Nhập dữ liệu từ tệp CSV"
      >
        <div className="modal-header">
          <div>
            <h2 style={{ margin: 0, fontSize: "17px" }}>Nhập dữ liệu từ CSV</h2>
            <span style={{ fontSize: "12px", color: "var(--text-tertiary)" }}>
              Tương thích định dạng Google Sheets ĐẶT HÀNG & NHẬP HÀNG
            </span>
          </div>
          <button type="button" className="btn-icon" aria-label="Đóng nhập CSV" onClick={onClose}>
            <X size={17} />
          </button>
        </div>

        <div className="modal-body">
          {error ? <div className="error-banner">{error}</div> : null}

          <div className="field-group">
            <span className="field-label">1. Tệp CSV ĐẶT HÀNG</span>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <SpecularButton onClick={() => pickFile("orders")}>
                <FileUp size={14} />
                <span>Chọn file Đặt hàng</span>
              </SpecularButton>
              <span className="truncate" style={{ fontSize: "12.5px", color: "var(--text-secondary)" }}>
                {ordersPath ? ordersPath.split("/").pop() : "Chưa chọn"}
              </span>
            </div>
          </div>

          <div className="field-group">
            <span className="field-label">2. Tệp CSV NHẬP HÀNG</span>
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <SpecularButton onClick={() => pickFile("receiving")}>
                <FileUp size={14} />
                <span>Chọn file Nhập hàng</span>
              </SpecularButton>
              <span className="truncate" style={{ fontSize: "12.5px", color: "var(--text-secondary)" }}>
                {receivingPath ? receivingPath.split("/").pop() : "Chưa chọn"}
              </span>
            </div>
          </div>

          <div className="field-group">
            <span className="field-label">Chế độ nạp dữ liệu</span>
            <LiquidSegmented
              ariaLabel="Chế độ nạp CSV"
              value={mode}
              onChange={setMode}
              options={[
                { value: "replace", label: "Thay thế toàn bộ dữ liệu" },
                { value: "merge", label: "Gộp thêm vào dữ liệu cũ" },
              ]}
            />
          </div>

          {preview ? (
            <div
              style={{
                padding: "12px",
                borderRadius: "var(--radius-md)",
                border: "1px solid var(--border-hairline)",
                background: "var(--bg-input)",
                display: "flex",
                flexDirection: "column",
                gap: "6px",
                fontSize: "12.5px",
              }}
            >
              <strong>Xem trước trước khi nạp:</strong>
              <div className="tabular">
                • Lô đặt hàng: <strong>{formatNumber(preview.orderLotsCount)}</strong> lô (
                {formatNumber(preview.orderRowsParsed)} dòng)
              </div>
              <div className="tabular">
                • Phiếu nhập hàng: <strong>{formatNumber(preview.receivingRowsParsed)}</strong> dòng
              </div>
              {preview.duplicateSizeWarnings > 0 || preview.unlinkedReceiptWarnings > 0 ? (
                <div style={{ color: "var(--amber)" }}>
                  • Phát hiện {preview.duplicateSizeWarnings} trùng size,{" "}
                  {preview.unlinkedReceiptWarnings} phiếu trống mã đặt (sẽ đưa vào mục Đối soát).
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="modal-footer">
          {confirmClear ? (
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <span style={{ fontSize: "12px", color: "var(--red)", fontWeight: 600 }}>
                Xóa sạch DB?
              </span>
              <SpecularButton
                variant="danger-ghost"
                disabled={loading}
                onClick={handleClearAll}
              >
                Xác nhận xóa
              </SpecularButton>
              <SpecularButton onClick={() => setConfirmClear(false)}>
                Thôi
              </SpecularButton>
            </div>
          ) : (
            <SpecularButton
              variant="danger-ghost"
              disabled={loading}
              onClick={() => setConfirmClear(true)}
            >
              <Trash2 size={13} />
              <span>Xóa toàn bộ dữ liệu</span>
            </SpecularButton>
          )}

          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <SpecularButton onClick={onClose}>Hủy</SpecularButton>
            <SpecularButton
              variant="primary"
              disabled={loading || (!ordersPath && !receivingPath)}
              onClick={handleImport}
            >
              {loading ? "Đang nhập..." : "Bắt đầu nhập CSV"}
            </SpecularButton>
          </div>
        </div>
      </div >
    </div>
  );
}
