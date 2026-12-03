import { useCallback, useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { ArrowDownCircle, ExternalLink, RefreshCw, X } from "lucide-react";
import { api } from "../api";
import type { UpdateInfoDto, UpdateProgressEvent } from "../types";
import { SpecularButton } from "./LiquidPrimitives";

interface UpdateModalProps {
  open: boolean;
  info: UpdateInfoDto | null;
  onClose: () => void;
}

type Phase =
  | { kind: "idle" }
  | { kind: "downloading"; progress: UpdateProgressEvent | null }
  | { kind: "restarting" }
  | { kind: "installer_launched" }
  | { kind: "opened_manually" }
  | { kind: "error"; message: string };

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(0)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

export function UpdateModal({ open, info, onClose }: UpdateModalProps) {
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });

  useEffect(() => {
    if (open) setPhase({ kind: "idle" });
  }, [open, info?.latestVersion]);

  const busy =
    phase.kind === "downloading" ||
    phase.kind === "restarting" ||
    phase.kind === "installer_launched";

  const handleClose = useCallback(() => {
    if (!busy) onClose();
  }, [busy, onClose]);

  const handleInstall = useCallback(async () => {
    if (!info || busy) return;
    setPhase({ kind: "downloading", progress: null });
    let unlisten: (() => void) | null = null;
    try {
      unlisten = await listen<UpdateProgressEvent>("update-progress", (ev) => {
        setPhase({ kind: "downloading", progress: ev.payload });
      });
      const outcome = await api.installUpdate(
        info.downloadUrl,
        info.assetSizeBytes,
      );
      setPhase({ kind: outcome });
    } catch (err) {
      setPhase({
        kind: "error",
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      unlisten?.();
    }
  }, [info, busy]);

  if (!open || !info) return null;

  const progress = phase.kind === "downloading" ? phase.progress : null;
  const total = progress?.total ?? info.assetSizeBytes;
  const percent =
    progress && total && total > 0
      ? Math.min(100, Math.round((progress.downloaded / total) * 100))
      : null;

  return (
    <div className="backdrop-center">
      <button
        type="button"
        className="backdrop-scrim"
        aria-label="Đóng hộp thoại cập nhật"
        onClick={handleClose}
      />
      <div
        className="glass-modal modal-card modal-card-sm"
        role="dialog"
        aria-modal="true"
        aria-label={`Cập nhật phiên bản v${info.latestVersion}`}
      >
        <div className="modal-header">
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <ArrowDownCircle size={20} style={{ color: "var(--accent)" }} />
            <div>
              <h2 style={{ margin: 0, fontSize: "17px" }}>
                Có phiên bản mới v{info.latestVersion}
              </h2>
              <span
                className="tabular"
                style={{ fontSize: "12px", color: "var(--text-tertiary)" }}
              >
                v{info.currentVersion} → v{info.latestVersion}
                {info.assetSizeBytes ? ` · ${formatBytes(info.assetSizeBytes)}` : ""}
              </span>
            </div>
          </div>
          <button
            type="button"
            className="btn-icon"
            aria-label="Đóng cập nhật"
            disabled={busy}
            onClick={handleClose}
          >
            <X size={17} />
          </button>
        </div>

        <div className="modal-body">
          <div className="field-group">
            <span className="field-label">Thay đổi trong bản này</span>
            <div
              style={{
                padding: "10px 12px",
                borderRadius: "var(--radius-md)",
                border: "1px solid var(--border-hairline)",
                background: "var(--bg-input)",
                fontSize: "13px",
                whiteSpace: "pre-line",
                maxHeight: "150px",
                overflowY: "auto",
              }}
            >
              {info.releaseNotes.trim() ||
                "Cải thiện hiệu năng, sửa lỗi giao diện và nâng cao độ ổn định."}
            </div>
          </div>

          <div aria-live="polite" style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {phase.kind === "idle" ? (
              <p style={{ margin: 0, fontSize: "12.5px", color: "var(--text-secondary)" }}>
                Ứng dụng sẽ tự tải bản mới, thay thế trực tiếp và khởi động lại. Dữ liệu SQLite của bạn được giữ nguyên.
              </p>
            ) : null}

            {phase.kind === "downloading" ? (
              <>
                <div
                  className="tabular"
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: "12.5px",
                    fontWeight: 500,
                  }}
                >
                  <span>
                    {progress?.stage === "installing"
                      ? "Đang giải nén và thay thế ứng dụng..."
                      : "Đang tải bản cập nhật..."}
                  </span>
                  <span>
                    {progress && progress.downloaded > 0
                      ? total
                        ? `${formatBytes(progress.downloaded)} / ${formatBytes(total)} (${percent ?? 0}%)`
                        : formatBytes(progress.downloaded)
                      : "Đang kết nối..."}
                  </span>
                </div>
                <div className="progress-track">
                  <div
                    className="progress-fill"
                    style={{
                      width:
                        progress?.stage === "installing"
                          ? "100%"
                          : `${percent ?? 15}%`,
                    }}
                  />
                </div>
              </>
            ) : null}

            {phase.kind === "restarting" ? (
              <p style={{ margin: 0, fontSize: "13px", color: "var(--green)", fontWeight: 600 }}>
                Đã cài đặt xong! Momaid sẽ tự khởi động lại trong giây lát...
              </p>
            ) : null}

            {phase.kind === "opened_manually" ? (
              <p style={{ margin: 0, fontSize: "13px", color: "var(--text-secondary)" }}>
                Đã tải xong và mở bộ cài trong Finder. Nếu đang chạy bản thử nghiệm (dev), hãy kéo Momaid.app vào Applications để hoàn tất.
              </p>
            ) : null}

            {phase.kind === "installer_launched" ? (
              <p style={{ margin: 0, fontSize: "13px", color: "var(--green)", fontWeight: 600 }}>
                Đã mở trình cài đặt mới. Momaid sẽ thoát để hoàn tất cập nhật.
              </p>
            ) : null}

            {phase.kind === "error" ? (
              <div className="error-banner">{phase.message}</div>
            ) : null}
          </div>
        </div>

        <div className="modal-footer">
          <SpecularButton
            onClick={() => api.openExternalUrl(info.releasePageUrl)}
          >
            <ExternalLink size={14} />
            <span>Xem trên GitHub</span>
          </SpecularButton>

          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <SpecularButton disabled={busy} onClick={handleClose}>
              {phase.kind === "opened_manually" ? "Đóng" : "Để sau"}
            </SpecularButton>
            {phase.kind === "idle" || phase.kind === "error" ? (
              <SpecularButton variant="primary" onClick={handleInstall}>
                {phase.kind === "error" ? (
                  <>
                    <RefreshCw size={14} />
                    <span>Thử lại</span>
                  </>
                ) : (
                  <span>Cập nhật &amp; Khởi động lại</span>
                )}
              </SpecularButton>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
