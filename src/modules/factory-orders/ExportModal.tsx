import { useState } from "react";
import { save as saveDialog } from "@tauri-apps/plugin-dialog";
import { Download, X } from "lucide-react";
import { api } from "../../api";
import { LiquidSegmented, SpecularButton } from "../../components/LiquidPrimitives";
import { todayIso } from "../../utils/format";

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  onExported: (savedPath: string) => void;
}

export function ExportModal({ open, onClose, onExported }: ExportModalProps) {
  const [format, setFormat] = useState<"xlsx" | "orders_csv" | "receiving_csv">("xlsx");
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleExport = async () => {
    setError(null);
    const today = todayIso();
    const defaultName =
      format === "xlsx"
        ? `Momaid_Dat_Nhap_${today}.xlsx`
        : format === "orders_csv"
          ? `Momaid_Dat_Hang_${today}.csv`
          : `Momaid_Nhap_Hang_${today}.csv`;

    const ext = format === "xlsx" ? ["xlsx"] : ["csv"];
    try {
      const outputPath = await saveDialog({
        defaultPath: defaultName,
        filters: [
          {
            name: format === "xlsx" ? "Excel Workbook" : "CSV (UTF-8)",
            extensions: ext,
          },
        ],
      });
      if (!outputPath) return;

      setExporting(true);
      const saved = await api.exportData({ format, outputPath });
      onExported(saved);
      onClose();
    } catch (err) {
      setError(String(err));
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="backdrop-center">
      <button
        type="button"
        className="backdrop-scrim"
        aria-label="Đóng xuất dữ liệu"
        onClick={onClose}
      />
      <div
        className="glass-modal modal-card modal-card-sm"
        role="dialog"
        aria-modal="true"
        aria-label="Xuất dữ liệu ra file Excel hoặc CSV"
      >
        <div className="modal-header">
          <div>
            <h2 style={{ margin: 0, fontSize: "17px" }}>Xuất dữ liệu</h2>
            <span style={{ fontSize: "12px", color: "var(--text-tertiary)" }}>
              Xuất offline trực tiếp ra Excel (.xlsx) hoặc CSV chuẩn UTF-8
            </span>
          </div>
          <button type="button" className="btn-icon" aria-label="Đóng xuất dữ liệu" onClick={onClose}>
            <X size={17} />
          </button>
        </div>

        <div className="modal-body">
          {error ? <div className="error-banner">{error}</div> : null}

          <div className="field-group">
            <span className="field-label">Chọn định dạng xuất</span>
            <LiquidSegmented
              ariaLabel="Định dạng tệp xuất"
              value={format}
              onChange={setFormat}
              options={[
                { value: "xlsx", label: "Excel (.xlsx)" },
                { value: "orders_csv", label: "CSV Đặt hàng" },
                { value: "receiving_csv", label: "CSV Nhập hàng" },
              ]}
            />
          </div>

          <div
            style={{
              padding: "12px",
              borderRadius: "var(--radius-md)",
              border: "1px solid var(--border-hairline)",
              background: "var(--bg-input)",
              fontSize: "12.5px",
              color: "var(--text-secondary)",
            }}
          >
            {format === "xlsx"
              ? "Tệp Excel gồm 3 sheet đầy đủ: ĐẶT HÀNG (tô màu số thiếu), NHẬP HÀNG và TỔNG HỢP THEO MẪU."
              : format === "orders_csv"
                ? "Xuất bảng tổng hợp đặt hàng theo từng size kèm trạng thái và thanh toán (UTF-8 BOM mở chuẩn trên Excel)."
                : "Xuất toàn bộ nhật ký nhập hàng từ xưởng theo thời gian (UTF-8 BOM)."}
          </div>
        </div>

        <div className="modal-footer">
          <SpecularButton onClick={onClose}>Hủy</SpecularButton>
          <SpecularButton variant="primary" disabled={exporting} onClick={handleExport}>
            <Download size={14} />
            <span>{exporting ? "Đang xuất..." : "Chọn nơi lưu & Xuất"}</span>
          </SpecularButton>
        </div>
      </div>
    </div>
  );
}
