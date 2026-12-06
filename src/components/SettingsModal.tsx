import {
  Bell,
  BellRing,
  Cloud,
  CloudOff,
  Layers,
  Palette,
  Settings2,
  Store,
  Tag,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { api } from "../api";
import { ExpenseSettingsModal, type SettingsTab as ExpenseSettingsTab } from "../modules/expenses/ExpenseSettingsModal";
import { LibraryModal } from "../modules/factory-orders/LibraryModal";
import type { BackendMode } from "../services/supabaseClient";
import type { CatalogOptionsDto, ExpenseOptionsDto, ExpenseType } from "../types";
import type { DueNotificationPrefs } from "../utils/dueNotifications";
import { CloudSyncModal } from "./CloudSyncModal";
import { LiquidSegmented, SpecularButton } from "./LiquidPrimitives";

export type AppSettingsTab =
  | "colors"
  | "models"
  | "branches"
  | "categories"
  | "payers"
  | "budgets"
  | "cloud"
  | "notifications";

interface SettingsModalProps {
  open: boolean;
  activeTab: AppSettingsTab;
  onTabChange: (tab: AppSettingsTab) => void;
  onClose: () => void;
  catalogOptions: CatalogOptionsDto;
  expenseOptions: ExpenseOptionsDto;
  expenseDefaults: {
    type: ExpenseType;
    branch: string;
    month: string;
  };
  cloudUserEmail: string | null;
  backendMode: BackendMode;
  onAuthOrModeChanged: () => Promise<void>;
  dueNotifPrefs: DueNotificationPrefs;
  onDueNotifPrefsChange: (next: DueNotificationPrefs) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}

const TAB_META: Record<AppSettingsTab, { title: string; subtitle: string }> = {
  colors: {
    title: "Bảng màu sản phẩm",
    subtitle: "Lưu tên màu kèm mã màu RGB để tự điền nhanh khi đặt hàng",
  },
  models: {
    title: "Thư viện mẫu",
    subtitle: "Quản lý mã mẫu và đơn giá mặc định chưa VAT",
  },
  branches: {
    title: "Chi nhánh cửa hàng",
    subtitle: "Thêm, đổi tên hoặc quản lý các chi nhánh tách bạch chi phí",
  },
  categories: {
    title: "Hạng mục chi phí",
    subtitle: "Phân nhóm chi phí mở chi nhánh & vận hành hàng tháng theo màu",
  },
  payers: {
    title: "Người chi & Hoàn ứng",
    subtitle: "Quỹ shop và danh sách cá nhân ứng tiền cần quyết toán",
  },
  budgets: {
    title: "Ngân sách dự toán",
    subtitle: "Định mức tổng và hạn mức từng hạng mục cho từng chi nhánh",
  },
  cloud: {
    title: "Đồng bộ Cloud (Supabase)",
    subtitle: "Kết nối Realtime giữa nhiều máy Mac & chuyển dữ liệu Offline lên Cloud",
  },
  notifications: {
    title: "Nhắc hẹn trả hàng",
    subtitle: "Thông báo trong app & trung tâm thông báo macOS khi sắp đến hoặc trễ hẹn",
  },
};

export function SettingsModal({
  open,
  activeTab,
  onTabChange,
  onClose,
  catalogOptions,
  expenseOptions,
  expenseDefaults,
  cloudUserEmail,
  backendMode,
  onAuthOrModeChanged,
  dueNotifPrefs,
  onDueNotifPrefsChange,
  onRefresh,
  onToast,
}: SettingsModalProps) {
  if (!open) return null;

  const meta = TAB_META[activeTab];
  const isOnlineCloud = Boolean(cloudUserEmail && backendMode === "cloud");
  const isExpenseTab =
    activeTab === "branches" ||
    activeTab === "categories" ||
    activeTab === "payers" ||
    activeTab === "budgets";

  const handleTestNotification = async () => {
    try {
      await api.sendNativeNotification(
        "Momaid · Thử thông báo hẹn trả",
        "Đây là thông báo mẫu khi đơn đặt hàng từ xưởng đến ngày hẹn trả.",
      );
      onToast("Đã gửi thông báo thử (kiểm tra góc phải màn hình macOS)");
    } catch (err) {
      onToast(`Không gửi được thông báo macOS: ${String(err)}`);
    }
  };

  return (
    <div className="backdrop-center">
      <button
        type="button"
        className="backdrop-scrim"
        aria-label="Đóng Thiết lập"
        onClick={onClose}
      />
      <div
        className="glass-modal modal-card settings-hub-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Thiết lập hệ thống Momaid"
      >
        <div className="settings-hub-layout">
          {/* Left Navigation Pane */}
          <nav className="settings-hub-nav" aria-label="Danh mục thiết lập">
            <div style={{ display: "flex", alignItems: "center", gap: "8px", padding: "4px 6px 10px" }}>
              <Settings2 size={16} style={{ color: "var(--accent)" }} />
              <strong style={{ fontSize: "14px", letterSpacing: "-0.01em" }}>Thiết lập</strong>
            </div>

            <div className="settings-hub-nav-group">
              <div className="nav-section-label">Đặt hàng</div>
              <button
                type="button"
                className="settings-hub-nav-item"
                aria-current={activeTab === "colors" ? "page" : undefined}
                onClick={() => onTabChange("colors")}
              >
                <span className="nav-item-left">
                  <Palette size={15} />
                  <span>Bảng màu</span>
                </span>
                <span className="nav-badge">{catalogOptions.savedColors.length}</span>
              </button>
              <button
                type="button"
                className="settings-hub-nav-item"
                aria-current={activeTab === "models" ? "page" : undefined}
                onClick={() => onTabChange("models")}
              >
                <span className="nav-item-left">
                  <Tag size={15} />
                  <span>Thư viện mẫu</span>
                </span>
                <span className="nav-badge">{catalogOptions.savedModels.length}</span>
              </button>
            </div>

            <div className="settings-hub-nav-group">
              <div className="nav-section-label">Chi phí</div>
              <button
                type="button"
                className="settings-hub-nav-item"
                aria-current={activeTab === "branches" ? "page" : undefined}
                onClick={() => onTabChange("branches")}
              >
                <span className="nav-item-left">
                  <Store size={15} />
                  <span>Chi nhánh</span>
                </span>
                <span className="nav-badge">{expenseOptions.branches.length}</span>
              </button>
              <button
                type="button"
                className="settings-hub-nav-item"
                aria-current={activeTab === "categories" ? "page" : undefined}
                onClick={() => onTabChange("categories")}
              >
                <span className="nav-item-left">
                  <Layers size={15} />
                  <span>Hạng mục</span>
                </span>
              </button>
              <button
                type="button"
                className="settings-hub-nav-item"
                aria-current={activeTab === "payers" ? "page" : undefined}
                onClick={() => onTabChange("payers")}
              >
                <span className="nav-item-left">
                  <Users size={15} />
                  <span>Người chi</span>
                </span>
              </button>
              <button
                type="button"
                className="settings-hub-nav-item"
                aria-current={activeTab === "budgets" ? "page" : undefined}
                onClick={() => onTabChange("budgets")}
              >
                <span className="nav-item-left">
                  <Wallet size={15} />
                  <span>Ngân sách</span>
                </span>
              </button>
            </div>

            <div className="settings-hub-nav-group">
              <div className="nav-section-label">Hệ thống</div>
              <button
                type="button"
                className="settings-hub-nav-item"
                aria-current={activeTab === "cloud" ? "page" : undefined}
                onClick={() => onTabChange("cloud")}
              >
                <span className="nav-item-left">
                  {isOnlineCloud ? (
                    <Cloud size={15} style={{ color: "var(--green)" }} />
                  ) : (
                    <CloudOff size={15} />
                  )}
                  <span>Đồng bộ Cloud</span>
                </span>
                <span
                  className="cloud-status-dot"
                  data-online={isOnlineCloud ? "true" : "false"}
                />
              </button>
              <button
                type="button"
                className="settings-hub-nav-item"
                aria-current={activeTab === "notifications" ? "page" : undefined}
                onClick={() => onTabChange("notifications")}
              >
                <span className="nav-item-left">
                  <Bell size={15} />
                  <span>Hẹn trả hàng</span>
                </span>
              </button>
            </div>
          </nav>

          {/* Right Content Pane */}
          <div className="settings-hub-content">
            <div className="modal-header">
              <div>
                <h2 style={{ margin: 0, fontSize: "17px" }}>{meta.title}</h2>
                <span style={{ fontSize: "12px", color: "var(--text-tertiary)" }}>
                  {meta.subtitle}
                </span>
              </div>
              <button
                type="button"
                className="btn-icon"
                aria-label="Đóng Thiết lập"
                onClick={onClose}
              >
                <X size={17} />
              </button>
            </div>

            <div className="modal-body">
              {activeTab === "colors" || activeTab === "models" ? (
                <LibraryModal
                  open={open}
                  embedded
                  initialTab={activeTab}
                  options={catalogOptions}
                  onClose={onClose}
                  onRefresh={onRefresh}
                  onToast={onToast}
                />
              ) : isExpenseTab ? (
                <ExpenseSettingsModal
                  open={open}
                  embedded
                  options={expenseOptions}
                  initialTab={activeTab as ExpenseSettingsTab}
                  defaultType={expenseDefaults.type}
                  defaultBranch={expenseDefaults.branch}
                  defaultMonth={expenseDefaults.month}
                  onClose={onClose}
                  onChanged={onRefresh}
                  onToast={onToast}
                />
              ) : activeTab === "cloud" ? (
                <CloudSyncModal
                  open={open}
                  embedded
                  userEmail={cloudUserEmail}
                  backendMode={backendMode}
                  onClose={onClose}
                  onAuthOrModeChanged={onAuthOrModeChanged}
                  onToast={onToast}
                />
              ) : (
                <div className="settings-embedded-body">
                  <div className="cloud-card">
                    <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", cursor: "pointer" }}>
                      <div>
                        <div style={{ fontSize: "13px", fontWeight: 600 }}>
                          Bật nhắc nhở hẹn trả hàng
                        </div>
                        <div style={{ fontSize: "12px", color: "var(--text-tertiary)" }}>
                          Tự động tổng hợp lô sắp đến hạn hoặc quá hẹn mỗi ngày khi mở app
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={dueNotifPrefs.enabled}
                        onChange={(e) =>
                          onDueNotifPrefsChange({
                            ...dueNotifPrefs,
                            enabled: e.target.checked,
                          })
                        }
                      />
                    </label>
                  </div>

                  <div className="cloud-card">
                    <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", cursor: "pointer" }}>
                      <div>
                        <div style={{ fontSize: "13px", fontWeight: 600 }}>
                          Gửi thông báo hệ thống macOS (kèm âm thanh)
                        </div>
                        <div style={{ fontSize: "12px", color: "var(--text-tertiary)" }}>
                          Hiện banner góc trên bên phải macOS mỗi ngày 1 lần cho các lô đến hạn
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        disabled={!dueNotifPrefs.enabled}
                        checked={dueNotifPrefs.nativeMacOs}
                        onChange={(e) =>
                          onDueNotifPrefsChange({
                            ...dueNotifPrefs,
                            nativeMacOs: e.target.checked,
                          })
                        }
                      />
                    </label>
                  </div>

                  <div className="cloud-card">
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "10px", flexWrap: "wrap" }}>
                      <div>
                        <div style={{ fontSize: "13px", fontWeight: 600 }}>
                          Nhắc trước ngày hẹn
                        </div>
                        <div style={{ fontSize: "12px", color: "var(--text-tertiary)" }}>
                          Các lô còn từ mức này trở xuống sẽ hiện ở chuông &amp; bộ lọc Đến hẹn
                        </div>
                      </div>
                      <LiquidSegmented<string>
                        ariaLabel="Số ngày nhắc trước hẹn trả"
                        value={String(dueNotifPrefs.remindBeforeDays)}
                        onChange={(val) =>
                          onDueNotifPrefsChange({
                            ...dueNotifPrefs,
                            remindBeforeDays: Number.parseInt(val, 10) as 0 | 1 | 2 | 3,
                          })
                        }
                        options={[
                          { value: "0", label: "Đúng ngày" },
                          { value: "1", label: "1 ngày" },
                          { value: "2", label: "2 ngày" },
                          { value: "3", label: "3 ngày" },
                        ]}
                      />
                    </div>
                  </div>

                  <div style={{ display: "flex", justifyContent: "flex-end" }}>
                    <SpecularButton onClick={() => void handleTestNotification()}>
                      <BellRing size={14} />
                      <span>Gửi thông báo thử</span>
                    </SpecularButton>
                  </div>
                </div>
              )}
            </div>

            <div className="modal-footer">
              <span style={{ fontSize: "12px", color: "var(--text-tertiary)" }}>
                Mọi thay đổi tự động đồng bộ theo nguồn dữ liệu đang chọn
              </span>
              <SpecularButton onClick={onClose}>Đóng</SpecularButton>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
