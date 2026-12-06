import { useEffect, useState } from "react";
import { save as saveDialog } from "@tauri-apps/plugin-dialog";
import { Download, X } from "lucide-react";
import { api } from "../../api";
import { LiquidSegmented, SpecularButton } from "../../components/LiquidPrimitives";
import { todayIso } from "../../utils/format";

interface ExportModalProps {
  open: boolean;
  defaultDomain?: "factory" | "expenses";
  filteredExpenseIds?: number[];
  expenseScopeLabel?: string;
  totalExpensesCount?: number;
  onClose: () => void;
  onExported: (savedPath: string) => void;
}

export function ExportModal({
  open,
  defaultDomain = "factory",
  filteredExpenseIds = [],
  expenseScopeLabel = "",
  totalExpensesCount = 0,
  onClose,
  onExported,
}: ExportModalProps) {
  const [domain, setDomain] = useState<"factory" | "expenses">(defaultDomain);
  const [format, setFormat] = useState<"xlsx" | "orders_csv" | "receiving_csv">("xlsx");
  const [expFormat, setExpFormat] = useState<"xlsx" | "csv">("xlsx");
  const [expScope, setExpScope] = useState<"filtered" | "all">("filtered");
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setDomain(defaultDomain);
    setExpScope(filteredExpenseIds.length > 0 ? "filtered" : "all");
    setError(null);
  }, [open, defaultDomain, filteredExpenseIds.length]);

  if (!open) return null;

  const handleExport = async () => {
    setError(null);
    const today = todayIso();

    if (domain === "expenses") {
      const defaultName =
        expFormat === "xlsx"
          ? `Momaid_Chi_Phi_${today}.xlsx`
          : `Momaid_Chi_Phi_${today}.csv`;
      const ext = expFormat === "xlsx" ? ["xlsx"] : ["csv"];
      try {
        const outputPath = await saveDialog({
          defaultPath: defaultName,
          filters: [
            {
              name: expFormat === "xlsx" ? "Excel Workbook" : "CSV (UTF-8)",
              extensions: ext,
            },
          ],
        });
        if (!outputPath) return;
        setExporting(true);
        const saved = await api.exportExpensesData({
          format: expFormat,
          outputPath,
          expenseIds: expScope === "filtered" ? filteredExpenseIds : undefined,
          scopeLabel: expScope === "filtered" ? expenseScopeLabel : "Toàn bộ khoản chi Momaid",
        });
        onExported(saved);
        onClose();
      } catch (err) {
        setError(String(err));
      } finally {
        setExporting(false);
      }
      return;
    }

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
            <span className="field-label">Dữ liệu cần xuất</span>
            <LiquidSegmented
              ariaLabel="Chọn nhóm dữ liệu xuất"
              value={domain}
              onChange={setDomain}
              options={[
                { value: "factory", label: "Đặt & Nhập xưởng" },
                { value: "expenses", label: "Chi phí" },
              ]}
            />
          </div>

          {domain === "factory" ? (
            <>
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
            </>
          ) : (
            <>
              <div className="field-group">
                <span className="field-label">Phạm vi xuất</span>
                <LiquidSegmented
                  ariaLabel="Phạm vi xuất chi phí"
                  value={expScope}
                  onChange={setExpScope}
                  options={[
                    {
                      value: "filtered",
                      label: `Đang lọc (${filteredExpenseIds.length} khoản)`,
                    },
                    {
                      value: "all",
                      label: `Toàn bộ (${totalExpensesCount} khoản)`,
                    },
                  ]}
                />
              </div>

              <div className="field-group">
                <span className="field-label">Chọn định dạng xuất</span>
                <LiquidSegmented
                  ariaLabel="Định dạng tệp xuất chi phí"
                  value={expFormat}
                  onChange={setExpFormat}
                  options={[
                    { value: "xlsx", label: "Excel 3 sheet (.xlsx)" },
                    { value: "csv", label: "CSV (UTF-8)" },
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
                {expScope === "filtered" && expenseScopeLabel ? (
                  <div style={{ fontWeight: 600, marginBottom: "4px", color: "var(--text-primary)" }}>
                    Phạm vi: {expenseScopeLabel}
                  </div>
                ) : null}
                {expFormat === "xlsx"
                  ? "Tệp Excel gồm 3 sheet: CHI TIẾT CHI PHÍ, TỔNG HỢP THEO HẠNG MỤC và NGƯỜI CHI & HOÀN ỨNG."
                  : "Xuất danh sách khoản chi kèm kỳ tháng, hạng mục, người chi và trạng thái hoàn ứng (UTF-8 BOM)."}
              </div>
            </>
          )}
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
