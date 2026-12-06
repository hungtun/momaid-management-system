import { useEffect, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Cloud,
  CloudOff,
  Copy,
  HardDrive,
  LogOut,
  UploadCloud,
  X,
} from "lucide-react";
import { localApi } from "../services/localApi";
import { migrateLocalSqliteToSupabase, supabaseApi } from "../services/supabaseApi";
import {
  clearSupabaseConfig,
  decodeTeamConfigCode,
  encodeTeamConfigCode,
  getSupabaseConfig,
  saveSupabaseConfig,
  setBackendMode,
  signInCloud,
  signOutCloud,
  type BackendMode,
  type SupabaseConfig,
} from "../services/supabaseClient";
import { LiquidSegmented, SpecularButton } from "./LiquidPrimitives";

interface CloudSyncModalProps {
  open: boolean;
  embedded?: boolean;
  userEmail: string | null;
  backendMode: BackendMode;
  onClose: () => void;
  onAuthOrModeChanged: () => Promise<void>;
  onToast: (msg: string) => void;
}

type SetupTab = "manual" | "code";

interface SyncCounts {
  localLots: number;
  localExpenses: number;
  cloudLots: number;
  cloudExpenses: number;
}

function extractHost(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

export function CloudSyncModal({
  open,
  embedded = false,
  userEmail,
  backendMode,
  onClose,
  onAuthOrModeChanged,
  onToast,
}: CloudSyncModalProps) {
  const [config, setConfig] = useState<SupabaseConfig | null>(() => getSupabaseConfig());
  const [setupTab, setSetupTab] = useState<SetupTab>("manual");
  const [urlInput, setUrlInput] = useState("");
  const [keyInput, setKeyInput] = useState("");
  const [teamCodeInput, setTeamCodeInput] = useState("");
  const [showGuide, setShowGuide] = useState(false);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [copiedCode, setCopiedCode] = useState(false);
  const [counts, setCounts] = useState<SyncCounts | null>(null);
  const [loadingCounts, setLoadingCounts] = useState(false);
  const [migrating, setMigrating] = useState(false);
  const [migrationStatus, setMigrationStatus] = useState("");
  const [confirmDuplicate, setConfirmDuplicate] = useState(false);

  useEffect(() => {
    if (!open) return;
    const latest = getSupabaseConfig();
    setConfig(latest);
    setError(null);
    setPassword("");
    setCopiedCode(false);
    setConfirmDuplicate(false);
    setMigrationStatus("");
    if (latest) {
      setUrlInput(latest.url);
      setKeyInput(latest.anonKey);
    }
  }, [open, userEmail]);

  useEffect(() => {
    if (!open || !config || !userEmail) {
      setCounts(null);
      return;
    }
    let cancelled = false;
    setLoadingCounts(true);
    Promise.all([
      localApi.listOrderLots(),
      localApi.listExpenses(),
      supabaseApi.listOrderLots(),
      supabaseApi.listExpenses(),
    ])
      .then(([lLots, lExp, cLots, cExp]) => {
        if (!cancelled) {
          setCounts({
            localLots: lLots.length,
            localExpenses: lExp.length,
            cloudLots: cLots.length,
            cloudExpenses: cExp.length,
          });
        }
      })
      .catch(() => {
        if (!cancelled) setCounts(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingCounts(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, config, userEmail]);

  if (!open) return null;

  const isLocked = busy || migrating;

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const saved =
        setupTab === "code"
          ? (() => {
              const decoded = decodeTeamConfigCode(teamCodeInput);
              return saveSupabaseConfig(decoded.url, decoded.anonKey);
            })()
          : saveSupabaseConfig(urlInput, keyInput);
      setConfig(saved);
      setTeamCodeInput("");
      onToast("Đã lưu kết nối Supabase — hãy đăng nhập tài khoản của bạn");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleResetProject = async () => {
    if (isLocked) return;
    setError(null);
    setBusy(true);
    try {
      await signOutCloud();
      clearSupabaseConfig();
      setConfig(null);
      setUrlInput("");
      setKeyInput("");
      setTeamCodeInput("");
      await onAuthOrModeChanged();
      onToast("Đã gỡ cấu hình dự án Supabase");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLocked) return;
    setError(null);
    if (!email.trim() || !password) {
      setError("Vui lòng nhập đầy đủ Email và Mật khẩu");
      return;
    }
    setBusy(true);
    try {
      await signInCloud(email, password);
      setPassword("");
      await onAuthOrModeChanged();
      onToast("Đã đăng nhập & bật đồng bộ Supabase Cloud");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleModeChange = async (next: BackendMode) => {
    if (isLocked || next === backendMode) return;
    setError(null);
    setBusy(true);
    try {
      setBackendMode(next);
      await onAuthOrModeChanged();
      onToast(
        next === "cloud"
          ? "Đã chuyển sang chế độ Cloud (Supabase Realtime)"
          : "Đã chuyển tạm sang dữ liệu Offline trên máy",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCopyTeamCode = async () => {
    if (!config) return;
    try {
      const code = encodeTeamConfigCode(config);
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      onToast("Đã sao chép mã cấu hình nhóm — gửi cho 2 máy còn lại dán vào app");
      window.setTimeout(() => setCopiedCode(false), 2500);
    } catch (err) {
      setError(`Không sao chép được vào clipboard: ${String(err)}`);
    }
  };

  const handleMigrateLocalToCloud = async () => {
    if (isLocked) return;
    setError(null);
    const cloudHasData =
      counts !== null && (counts.cloudLots > 0 || counts.cloudExpenses > 0);
    if (cloudHasData && !confirmDuplicate) {
      setConfirmDuplicate(true);
      return;
    }
    setConfirmDuplicate(false);
    setMigrating(true);
    setMigrationStatus("Đang chuẩn bị dữ liệu từ máy...");
    try {
      const result = await migrateLocalSqliteToSupabase((msg) => {
        setMigrationStatus(msg);
      });
      setBackendMode("cloud");
      await onAuthOrModeChanged();
      const [lLots, lExp, cLots, cExp] = await Promise.all([
        localApi.listOrderLots(),
        localApi.listExpenses(),
        supabaseApi.listOrderLots(),
        supabaseApi.listExpenses(),
      ]);
      setCounts({
        localLots: lLots.length,
        localExpenses: lExp.length,
        cloudLots: cLots.length,
        cloudExpenses: cExp.length,
      });
      setMigrationStatus("");
      onToast(
        `Đã đẩy lên Cloud: ${result.lotsMigrated} lô, ${result.receivingMigrated} phiếu nhập, ${result.expensesMigrated} khoản chi, ${result.receiptsUploaded} ảnh hóa đơn`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setMigrationStatus("");
    } finally {
      setMigrating(false);
    }
  };

  const handleSignOut = async () => {
    if (isLocked) return;
    setError(null);
    setBusy(true);
    try {
      await signOutCloud();
      await onAuthOrModeChanged();
      onToast("Đã đăng xuất Cloud — ứng dụng chuyển về chế độ Offline");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const localTotal = counts ? counts.localLots + counts.localExpenses : 0;
  const isOnlineCloud = Boolean(config && userEmail && backendMode === "cloud");

  const bodyContent = (
    <div className={embedded ? "settings-embedded-body" : "modal-body"}>
      {error ? <div className="error-banner">{error}</div> : null}

          {/* STATE 1: Not Configured */}
          {!config ? (
            <form onSubmit={handleSaveConfig} style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              <LiquidSegmented<SetupTab>
                ariaLabel="Cách nhập cấu hình Supabase"
                value={setupTab}
                onChange={(v) => {
                  setSetupTab(v);
                  setError(null);
                }}
                options={[
                  { value: "manual", label: "Nhập URL & Key" },
                  { value: "code", label: "Dán mã nhóm" },
                ]}
              />

              {setupTab === "manual" ? (
                <>
                  <div className="field-group">
                    <label className="field-label" htmlFor="sb-project-url">
                      Project URL
                    </label>
                    <input
                      id="sb-project-url"
                      className="input-field"
                      type="url"
                      placeholder="https://xxxxxxxxxxxx.supabase.co"
                      value={urlInput}
                      onChange={(e) => setUrlInput(e.target.value)}
                      required
                    />
                  </div>
                  <div className="field-group">
                    <label className="field-label" htmlFor="sb-anon-key">
                      Anon / Publishable Key
                    </label>
                    <textarea
                      id="sb-anon-key"
                      className="textarea-field"
                      rows={3}
                      placeholder="eyJhbGciOi... hoặc sb_publishable_..."
                      value={keyInput}
                      onChange={(e) => setKeyInput(e.target.value)}
                      required
                    />
                  </div>
                </>
              ) : (
                <div className="field-group">
                  <label className="field-label" htmlFor="sb-team-code">
                    Mã cấu hình nhóm (từ máy đã kết nối)
                  </label>
                  <textarea
                    id="sb-team-code"
                    className="textarea-field"
                    rows={3}
                    placeholder="MOMAID-SYNC:eyJ1Ijoi..."
                    value={teamCodeInput}
                    onChange={(e) => setTeamCodeInput(e.target.value)}
                    required
                  />
                </div>
              )}

              <div className="cloud-card">
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
                  <span style={{ fontSize: "12.5px", fontWeight: 600 }}>
                    Chưa có dự án Supabase? (3 phút thiết lập)
                  </span>
                  <button
                    type="button"
                    className="btn-ghost"
                    style={{ height: "26px", padding: "0 8px", fontSize: "12px" }}
                    onClick={() => setShowGuide((v) => !v)}
                  >
                    <span>{showGuide ? "Thu gọn" : "Xem nhanh"}</span>
                    {showGuide ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                  </button>
                </div>
                {showGuide ? (
                  <ol className="cloud-steps-list">
                    <li>Tạo dự án miễn phí trên supabase.com (chọn Region Singapore).</li>
                    <li>Mở SQL Editor, dán toàn bộ file <code>supabase/schema.sql</code> rồi bấm Run.</li>
                    <li>Vào Authentication → Users: tạo 3 tài khoản (Email + Mật khẩu) và tắt Allow new users to sign up.</li>
                    <li>Vào Project Settings → API, copy Project URL &amp; anon key dán vào đây. (Xem chi tiết trong <code>supabase/SETUP_GUIDE.md</code>).</li>
                  </ol>
                ) : null}
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px", paddingTop: "2px" }}>
                {!embedded ? <SpecularButton onClick={onClose}>Để sau</SpecularButton> : null}
                <SpecularButton type="submit" variant="primary">
                  Lưu kết nối
                </SpecularButton>
              </div>
            </form>
          ) : !userEmail ? (
            /* STATE 2: Configured, not signed in */
            <form onSubmit={handleSignIn} style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              <div className="cloud-card">
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px" }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: "11.5px", color: "var(--text-tertiary)" }}>
                      Dự án đã kết nối
                    </div>
                    <div className="truncate" style={{ fontSize: "13px", fontWeight: 600 }}>
                      {extractHost(config.url)}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn-ghost"
                    disabled={isLocked}
                    onClick={() => void handleResetProject()}
                  >
                    Đổi dự án
                  </button>
                </div>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="sb-login-email">
                  Email tài khoản
                </label>
                <input
                  id="sb-login-email"
                  className="input-field"
                  type="email"
                  autoComplete="username"
                  placeholder="ten@momaid.vn"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={isLocked}
                  required
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="sb-login-pass">
                  Mật khẩu
                </label>
                <input
                  id="sb-login-pass"
                  className="input-field"
                  type="password"
                  autoComplete="current-password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={isLocked}
                  required
                />
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px", paddingTop: "2px" }}>
                {!embedded ? (
                  <SpecularButton disabled={isLocked} onClick={onClose}>
                    Đóng
                  </SpecularButton>
                ) : null}
                <SpecularButton type="submit" variant="primary" disabled={isLocked}>
                  {busy ? "Đang đăng nhập..." : "Đăng nhập & Đồng bộ"}
                </SpecularButton>
              </div>
            </form>
          ) : (
            /* STATE 3: Signed in */
            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              <div className="cloud-card">
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "9px", minWidth: 0 }}>
                    <span className="cloud-status-dot" data-online={isOnlineCloud ? "true" : "false"} />
                    <div style={{ minWidth: 0 }}>
                      <div className="truncate" style={{ fontSize: "13.5px", fontWeight: 600 }}>
                        {userEmail}
                      </div>
                      <div className="truncate" style={{ fontSize: "11.5px", color: "var(--text-tertiary)" }}>
                        {extractHost(config.url)}
                      </div>
                    </div>
                  </div>
                  <span className={isOnlineCloud ? "badge badge-green" : "badge badge-slate"}>
                    {isOnlineCloud ? "Realtime" : "Offline"}
                  </span>
                </div>

                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px", flexWrap: "wrap" }}>
                  <span style={{ fontSize: "12px", color: "var(--text-secondary)" }}>
                    Nguồn dữ liệu đang dùng:
                  </span>
                  <LiquidSegmented<BackendMode>
                    ariaLabel="Chọn nguồn dữ liệu"
                    value={backendMode}
                    onChange={(next) => void handleModeChange(next)}
                    options={[
                      { value: "cloud", label: "Cloud (Supabase)" },
                      { value: "local", label: "Offline (SQLite)" },
                    ]}
                  />
                </div>
              </div>

              {/* Team Config Share */}
              <div className="cloud-card">
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px" }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: "13px", fontWeight: 600 }}>
                      Chia sẻ cho 2 máy còn lại
                    </div>
                    <div style={{ fontSize: "12px", color: "var(--text-tertiary)" }}>
                      Chỉ chứa URL &amp; khóa công khai — mỗi máy vẫn đăng nhập bằng tài khoản riêng.
                    </div>
                  </div>
                  <SpecularButton
                    disabled={isLocked}
                    style={{ flexShrink: 0 }}
                    onClick={() => void handleCopyTeamCode()}
                  >
                    {copiedCode ? <Check size={14} /> : <Copy size={14} />}
                    <span>{copiedCode ? "Đã chép" : "Chép mã nhóm"}</span>
                  </SpecularButton>
                </div>
              </div>

              {/* Local -> Cloud Migration */}
              <div className="cloud-card">
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "10px" }}>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "6px", fontSize: "13px", fontWeight: 600 }}>
                      <HardDrive size={14} style={{ color: "var(--text-secondary)" }} />
                      <span>Đẩy dữ liệu Offline trên máy lên Cloud</span>
                    </div>
                    <div className="tabular" style={{ fontSize: "12px", color: "var(--text-tertiary)", marginTop: "3px" }}>
                      {loadingCounts
                        ? "Đang kiểm tra số liệu..."
                        : counts
                          ? `Máy này: ${counts.localLots} lô, ${counts.localExpenses} khoản chi · Cloud: ${counts.cloudLots} lô, ${counts.cloudExpenses} khoản chi`
                          : "Sao chép toàn bộ đơn xưởng, chi phí & ảnh hóa đơn từ SQLite lên Supabase."}
                    </div>
                  </div>
                </div>

                {migrationStatus ? (
                  <div style={{ fontSize: "12.5px", color: "var(--accent-text)", fontWeight: 500 }}>
                    {migrationStatus}
                  </div>
                ) : null}

                {confirmDuplicate && counts ? (
                  <div
                    style={{
                      fontSize: "12px",
                      color: "var(--amber)",
                      background: "var(--amber-bg)",
                      padding: "8px 10px",
                      borderRadius: "var(--radius-sm)",
                    }}
                  >
                    Cloud hiện đã có {counts.cloudLots} lô &amp; {counts.cloudExpenses} khoản chi. Đẩy lại có thể tạo bản trùng — bấm thêm lần nữa nếu bạn chắc chắn muốn đẩy.
                  </div>
                ) : null}

                <div style={{ display: "flex", justifyContent: "flex-end", gap: "8px" }}>
                  {confirmDuplicate ? (
                    <button
                      type="button"
                      className="btn-ghost"
                      disabled={isLocked}
                      onClick={() => setConfirmDuplicate(false)}
                    >
                      Huỷ
                    </button>
                  ) : null}
                  <SpecularButton
                    variant={confirmDuplicate ? "primary" : "glass"}
                    disabled={isLocked || (counts !== null && localTotal === 0)}
                    onClick={() => void handleMigrateLocalToCloud()}
                  >
                    <UploadCloud size={14} />
                    <span>
                      {migrating
                        ? "Đang đẩy dữ liệu..."
                        : confirmDuplicate
                          ? "Xác nhận đẩy lên Cloud"
                          : counts !== null && localTotal === 0
                            ? "Máy không có dữ liệu Offline"
                            : "Đẩy dữ liệu Offline lên Supabase"}
                    </span>
                  </SpecularButton>
                </div>
              </div>
              {embedded ? (
                <div className="cloud-embedded-actions">
                  <SpecularButton
                    variant="danger-ghost"
                    disabled={isLocked}
                    onClick={() => void handleSignOut()}
                  >
                    <LogOut size={14} />
                    <span>Đăng xuất</span>
                  </SpecularButton>
                  <button
                    type="button"
                    className="btn-ghost"
                    disabled={isLocked}
                    onClick={() => void handleResetProject()}
                  >
                    Đổi dự án
                  </button>
                </div>
              ) : null}
            </div>
          )}
    </div>
  );

  if (embedded) return bodyContent;

  return (
    <div className="backdrop-center">
      <button
        type="button"
        className="backdrop-scrim"
        aria-label="Đóng hộp thoại đồng bộ Cloud"
        onClick={() => {
          if (!isLocked) onClose();
        }}
      />
      <div
        className="glass-modal modal-card modal-card-sm"
        role="dialog"
        aria-modal="true"
        aria-label="Đồng bộ Cloud Supabase"
      >
        <div className="modal-header">
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            {isOnlineCloud ? (
              <Cloud size={20} style={{ color: "var(--green)" }} />
            ) : (
              <CloudOff size={20} style={{ color: "var(--text-tertiary)" }} />
            )}
            <div>
              <h2 style={{ margin: 0, fontSize: "17px" }}>Đồng bộ Cloud (Supabase)</h2>
              <span style={{ fontSize: "12px", color: "var(--text-tertiary)" }}>
                Chia sẻ dữ liệu đặt xưởng, chi phí &amp; hóa đơn giữa nhiều máy
              </span>
            </div>
          </div>
          <button
            type="button"
            className="btn-icon"
            aria-label="Đóng"
            disabled={isLocked}
            onClick={onClose}
          >
            <X size={17} />
          </button>
        </div>

        {bodyContent}

        {config && userEmail ? (
          <div className="modal-footer">
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <SpecularButton
                variant="danger-ghost"
                disabled={isLocked}
                onClick={() => void handleSignOut()}
              >
                <LogOut size={14} />
                <span>Đăng xuất</span>
              </SpecularButton>
              <button
                type="button"
                className="btn-ghost"
                disabled={isLocked}
                onClick={() => void handleResetProject()}
              >
                Đổi dự án
              </button>
            </div>
            <SpecularButton disabled={isLocked} onClick={onClose}>
              Đóng
            </SpecularButton>
          </div>
        ) : null}
      </div>
    </div>
  );
}
