import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownCircle,
  Cloud,
  CloudOff,
  Download,
  FileUp,
  FolderOpen,
  Monitor,
  Moon,
  Plus,
  RefreshCw,
  Store,
  Sun,
  X,
} from "lucide-react";
import { api } from "./api";
import logoUrl from "./assets/logo.png";
import { CloudSyncModal } from "./components/CloudSyncModal";
import { SpecularButton } from "./components/LiquidPrimitives";
import { UpdateModal } from "./components/UpdateModal";
import {
  getBackendMode,
  getSupabaseClient,
  isCloudActive,
  setCloudSessionActive,
  subscribeRealtimeTables,
  type BackendMode,
} from "./services/supabaseClient";
import { ALL_VIEWS, FACTORY_ORDER_VIEWS, type ViewId } from "./modules/registry";
import { ExpenseInspectorDrawer } from "./modules/expenses/ExpenseInspectorDrawer";
import { ExpenseModal } from "./modules/expenses/ExpenseModal";
import { ExpenseSettingsModal, type SettingsTab } from "./modules/expenses/ExpenseSettingsModal";
import { ExpensesView } from "./modules/expenses/ExpensesView";
import { RecurringExpensesModal } from "./modules/expenses/RecurringExpensesModal";
import { CreateOrderModal } from "./modules/factory-orders/CreateOrderModal";
import { EditLotModal } from "./modules/factory-orders/EditLotModal";
import { EditReceiptModal } from "./modules/factory-orders/EditReceiptModal";
import { ExportModal } from "./modules/factory-orders/ExportModal";
import { ImportCsvModal } from "./modules/factory-orders/ImportCsvModal";
import { LibraryModal } from "./modules/factory-orders/LibraryModal";
import { LotInspectorDrawer } from "./modules/factory-orders/LotInspectorDrawer";
import { OrdersView } from "./modules/factory-orders/OrdersView";
import { ReceiveStockModal } from "./modules/factory-orders/ReceiveStockModal";
import { ReceivingView } from "./modules/factory-orders/ReceivingView";
import type {
  CatalogOptionsDto,
  DashboardStatsDto,
  ExpenseBranchDto,
  ExpenseDto,
  ExpenseOptionsDto,
  ExpenseType,
  OrderLotDto,
  ReceivingEntryDto,
  UpdateInfoDto,
} from "./types";
import { currentMonthIso } from "./utils/format";

type ThemePref = "system" | "light" | "dark";

interface ToastMsg {
  id: number;
  text: string;
  actionPath?: string;
}

const EMPTY_STATS: DashboardStatsDto = {
  totalLots: 0,
  uniqueOrderCodes: 0,
  totalOrdered: 0,
  totalReceived: 0,
  totalRemaining: 0,
  shortageLots: 0,
  completedLots: 0,
  unpaidLots: 0,
  totalOrderAmount: 0,
  totalPaidAmount: 0,
  totalUnpaidAmount: 0,
  unlinkedReceipts: 0,
  openAnomalies: 0,
  sizeImbalanceLots: 0,
};

export function App() {
  const [activeView, setActiveView] = useState<ViewId>("orders");
  const [theme, setTheme] = useState<ThemePref>(() => {
    const saved = localStorage.getItem("momaid-theme");
    return saved === "light" || saved === "dark" ? saved : "system";
  });

  const [lots, setLots] = useState<OrderLotDto[]>([]);
  const [receiving, setReceiving] = useState<ReceivingEntryDto[]>([]);
  const [stats, setStats] = useState<DashboardStatsDto>(EMPTY_STATS);
  const [options, setOptions] = useState<CatalogOptionsDto>({
    modelCodes: [],
    colors: [],
    colorSwatches: {},
    savedColors: [],
    savedModels: [],
    orderCodes: [],
  });

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [orderSearch, setOrderSearch] = useState("");
  const [modelFilter, setModelFilter] = useState("all");
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const [inspectedLotId, setInspectedLotId] = useState<number | null>(null);
  const [createOrderOpen, setCreateOrderOpen] = useState(false);
  const [receiveTargetLot, setReceiveTargetLot] = useState<OrderLotDto | null>(null);
  const [receiveModalOpen, setReceiveModalOpen] = useState(false);
  const [editingLot, setEditingLot] = useState<OrderLotDto | null>(null);
  const [editingReceipt, setEditingReceipt] = useState<ReceivingEntryDto | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);

  // Expenses module state
  const [expenses, setExpenses] = useState<ExpenseDto[]>([]);
  const [expenseOptions, setExpenseOptions] = useState<ExpenseOptionsDto>({
    branches: [],
    categories: [],
    payers: [],
    budgets: [],
    recurringTemplates: [],
    months: [],
  });
  const expensesSearchRef = useRef<HTMLInputElement | null>(null);
  const [activeBranchId, setActiveBranchId] = useState<number | null>(null);
  const [branchModeMap, setBranchModeMap] = useState<Record<number, ExpenseType>>({});
  const [inspectedExpenseId, setInspectedExpenseId] = useState<number | null>(null);
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<ExpenseDto | null>(null);
  const [expenseModalDefaults, setExpenseModalDefaults] = useState<{
    type: ExpenseType;
    branch: string;
    month: string;
  }>({ type: "monthly", branch: "Nha Trang", month: currentMonthIso() });
  const [recurringOpen, setRecurringOpen] = useState(false);
  const [recurringDefaults, setRecurringDefaults] = useState<{ branch: string; month: string }>({
    branch: "Nha Trang",
    month: currentMonthIso(),
  });
  const [expenseSettingsOpen, setExpenseSettingsOpen] = useState(false);
  const [expenseSettingsConfig, setExpenseSettingsConfig] = useState<{
    tab: SettingsTab;
    type: ExpenseType;
    branch: string;
    month: string;
  }>({
    tab: "budgets",
    type: "setup",
    branch: "Nha Trang",
    month: currentMonthIso(),
  });
  const [filteredExpenseSnapshot, setFilteredExpenseSnapshot] = useState<{
    ids: number[];
    label: string;
  }>({ ids: [], label: "" });

  const [appVersion, setAppVersion] = useState("0.3.0");
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateInfoDto | null>(null);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);

  const [cloudUserEmail, setCloudUserEmail] = useState<string | null>(null);
  const [backendMode, setBackendModeState] = useState<BackendMode>(() => getBackendMode());
  const [cloudModalOpen, setCloudModalOpen] = useState(false);
  const [authReady, setAuthReady] = useState(false);

  const [toasts, setToasts] = useState<ToastMsg[]>([]);

  const pushToast = useCallback((text: string, actionPath?: string) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev, { id, text, actionPath }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5000);
  }, []);

  useEffect(() => {
    if (theme === "system") {
      document.documentElement.removeAttribute("data-theme");
    } else {
      document.documentElement.setAttribute("data-theme", theme);
    }
    localStorage.setItem("momaid-theme", theme);
  }, [theme]);

  const refreshAll = useCallback(async () => {
    setLoadError(null);
    try {
      const [nextLots, nextStats, nextRec, nextOpts, nextExpenses, nextExpOpts] =
        await Promise.all([
          api.listOrderLots(),
          api.getDashboardStats(),
          api.listReceivingEntries(null, false),
          api.getCatalogOptions(),
          api.listExpenses(),
          api.getExpenseOptions(),
        ]);
      setLots(nextLots);
      setStats(nextStats);
      setReceiving(nextRec);
      setOptions(nextOpts);
      setExpenses(nextExpenses);
      setExpenseOptions(nextExpOpts);
    } catch (err) {
      const source = isCloudActive() ? "Supabase Cloud" : "SQLite";
      setLoadError(`Không thể tải dữ liệu từ ${source}: ${String(err)}`);
    } finally {
      setLoading(false);
    }
  }, []);

  const syncAuthState = useCallback(async () => {
    const client = getSupabaseClient();
    const mode = getBackendMode();
    setBackendModeState(mode);
    if (!client) {
      setCloudSessionActive(false);
      setCloudUserEmail(null);
      return;
    }
    try {
      const { data } = await client.auth.getSession();
      const email = data.session?.user?.email ?? null;
      setCloudSessionActive(Boolean(email));
      setCloudUserEmail(email);
    } catch {
      setCloudSessionActive(false);
      setCloudUserEmail(null);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const init = async () => {
      await syncAuthState();
      if (active) setAuthReady(true);
    };
    void init();
    return () => {
      active = false;
    };
  }, [syncAuthState]);

  useEffect(() => {
    if (!authReady) return;
    const client = getSupabaseClient();
    if (!client) return;
    const { data: sub } = client.auth.onAuthStateChange((_event, session) => {
      const email = session?.user?.email ?? null;
      setCloudSessionActive(Boolean(email));
      setCloudUserEmail(email);
      setBackendModeState(getBackendMode());
    });
    return () => {
      sub.subscription.unsubscribe();
    };
  }, [authReady, cloudUserEmail]);

  useEffect(() => {
    if (!authReady) return;
    void refreshAll();
  }, [authReady, refreshAll]);

  useEffect(() => {
    if (!authReady || !cloudUserEmail || backendMode !== "cloud") return;
    return subscribeRealtimeTables(() => {
      void refreshAll();
    });
  }, [authReady, cloudUserEmail, backendMode, refreshAll]);

  const runUpdateCheck = useCallback(
    async (manual: boolean) => {
      setCheckingUpdate(true);
      try {
        const res = await api.checkForUpdates();
        setAppVersion(res.currentVersion);
        if (res.status === "update_available" && res.info) {
          setUpdateInfo(res.info);
          if (manual) {
            setUpdateModalOpen(true);
          }
        } else if (res.status === "up_to_date") {
          setUpdateInfo(null);
          if (manual) {
            pushToast(`Bạn đang dùng phiên bản mới nhất (v${res.currentVersion})`);
          }
        } else if (manual) {
          pushToast(res.errorMessage || "Không kiểm tra được phiên bản mới (đang offline)");
        }
      } catch (err) {
        if (manual) {
          pushToast(`Lỗi kiểm tra cập nhật: ${String(err)}`);
        }
      } finally {
        setCheckingUpdate(false);
      }
    },
    [pushToast],
  );

  useEffect(() => {
    api
      .getAppVersion()
      .then((v) => setAppVersion(v))
      .catch(() => {});
    const timer = window.setTimeout(() => {
      void runUpdateCheck(false);
    }, 2500);
    return () => window.clearTimeout(timer);
  }, [runUpdateCheck]);

  const activeBranch = useMemo<ExpenseBranchDto | null>(() => {
    if (expenseOptions.branches.length === 0) return null;
    return (
      expenseOptions.branches.find((b) => b.id === activeBranchId) ??
      expenseOptions.branches[0]
    );
  }, [expenseOptions.branches, activeBranchId]);

  const activeExpenseMode = useMemo<ExpenseType>(() => {
    if (!activeBranch) return "monthly";
    if (activeBranch.setupCompleted) {
      return branchModeMap[activeBranch.id] ?? "monthly";
    }
    const explicit = branchModeMap[activeBranch.id];
    if (explicit) return explicit;
    const brExps = expenses.filter((e) => e.branch === activeBranch.name);
    const hasSetup = brExps.some((e) => e.expenseType === "setup");
    const hasMonthly = brExps.some((e) => e.expenseType === "monthly");
    if (hasSetup && !hasMonthly) return "setup";
    if (activeBranch.name.trim().toLowerCase() === "nha trang" && !hasMonthly) {
      return "setup";
    }
    return "monthly";
  }, [activeBranch, branchModeMap, expenses]);

  // Global Cmd+K / Cmd+N / Escape shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (activeView === "expenses") {
          window.setTimeout(() => expensesSearchRef.current?.focus(), 20);
        } else {
          setActiveView("orders");
          window.setTimeout(() => searchInputRef.current?.focus(), 20);
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "n") {
        const hasOverlay =
          libraryOpen ||
          createOrderOpen ||
          receiveModalOpen ||
          editingLot !== null ||
          editingReceipt !== null ||
          importOpen ||
          exportOpen ||
          updateModalOpen ||
          cloudModalOpen ||
          expenseModalOpen ||
          editingExpense !== null ||
          recurringOpen ||
          expenseSettingsOpen;
        if (!hasOverlay) {
          e.preventDefault();
          if (activeView === "expenses") {
            if (!activeBranch) return;
            if (activeExpenseMode === "setup" && activeBranch.setupCompleted) {
              pushToast("Hồ sơ mở chi nhánh đã chốt — bấm Mở lại setup để ghi thêm");
              return;
            }
            setEditingExpense(null);
            setExpenseModalDefaults({
              type: activeExpenseMode,
              branch: activeBranch.name,
              month: currentMonthIso(),
            });
            setExpenseModalOpen(true);
          } else {
            setCreateOrderOpen(true);
          }
        }
      } else if (e.key === "Escape") {
        if (libraryOpen) setLibraryOpen(false);
        else if (createOrderOpen) setCreateOrderOpen(false);
        else if (receiveModalOpen) setReceiveModalOpen(false);
        else if (editingLot) setEditingLot(null);
        else if (editingReceipt) setEditingReceipt(null);
        else if (importOpen) setImportOpen(false);
        else if (exportOpen) setExportOpen(false);
        else if (updateModalOpen) setUpdateModalOpen(false);
        else if (cloudModalOpen) setCloudModalOpen(false);
        else if (expenseModalOpen) setExpenseModalOpen(false);
        else if (editingExpense) setEditingExpense(null);
        else if (recurringOpen) setRecurringOpen(false);
        else if (expenseSettingsOpen) setExpenseSettingsOpen(false);
        else if (inspectedLotId !== null) setInspectedLotId(null);
        else if (inspectedExpenseId !== null) setInspectedExpenseId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    activeView,
    activeBranch,
    activeExpenseMode,
    pushToast,
    libraryOpen,
    createOrderOpen,
    receiveModalOpen,
    editingLot,
    editingReceipt,
    importOpen,
    exportOpen,
    updateModalOpen,
    cloudModalOpen,
    expenseModalOpen,
    editingExpense,
    recurringOpen,
    expenseSettingsOpen,
    inspectedLotId,
    inspectedExpenseId,
  ]);

  const inspectedLot = useMemo(
    () => lots.find((l) => l.id === inspectedLotId) ?? null,
    [lots, inspectedLotId],
  );

  const inspectedExpense = useMemo(
    () => expenses.find((e) => e.id === inspectedExpenseId) ?? null,
    [expenses, inspectedExpenseId],
  );

  const pendingByBranch = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of expenses) {
      if (e.reimbursementStatus === "pending") {
        map.set(e.branch, (map.get(e.branch) ?? 0) + 1);
      }
    }
    return map;
  }, [expenses]);

  const handleToggleSetupCompleted = useCallback(
    async (branch: ExpenseBranchDto, completed: boolean) => {
      try {
        await api.setBranchSetupCompleted(branch.id, completed);
        setBranchModeMap((prev) => ({
          ...prev,
          [branch.id]: completed ? "monthly" : "setup",
        }));
        await refreshAll();
        pushToast(
          completed
            ? `Đã chốt hoàn tất mở chi nhánh ${branch.name} — chuyển về Hàng tháng`
            : `Đã mở lại mục setup cho ${branch.name}`,
        );
      } catch (err) {
        pushToast(`Lỗi cập nhật chi nhánh: ${String(err)}`);
      }
    },
    [refreshAll, pushToast],
  );

  const handleDuplicateExpense = useCallback(
    async (exp: ExpenseDto) => {
      try {
        const newId = await api.duplicateExpense(exp.id);
        await refreshAll();
        setInspectedExpenseId(newId);
        pushToast(`Đã nhân bản khoản chi: ${exp.title}`);
      } catch (err) {
        pushToast(`Lỗi nhân bản: ${String(err)}`);
      }
    },
    [refreshAll, pushToast],
  );

  const handleFilterSnapshotChange = useCallback((ids: number[], label: string) => {
    setFilteredExpenseSnapshot({ ids, label });
  }, []);

  const activeViewMeta =
    ALL_VIEWS.find((v) => v.id === activeView) ?? ALL_VIEWS[0];

  const cycleTheme = () => {
    setTheme((prev) =>
      prev === "system" ? "light" : prev === "light" ? "dark" : "system",
    );
  };

  return (
    <div className="app-shell">
      {/* Frosted macOS Sidebar */}
      <aside className="sidebar" aria-label="Điều hướng chính">
        <div>
          <div className="sidebar-drag" data-tauri-drag-region />
          <div className="brand-header" style={{ justifyContent: "flex-start", gap: "10px" }}>
            <img
              src={logoUrl}
              alt="Logo Momaid"
              width={32}
              height={32}
              style={{ borderRadius: "8px", objectFit: "cover", flexShrink: 0 }}
            />
            <div>
              <div className="brand-title">Momaid</div>
              <div className="brand-sub">
                {cloudUserEmail && backendMode === "cloud"
                  ? "Đồng bộ Cloud Realtime"
                  : "Quản lý Shop Offline"}
              </div>
            </div>
          </div>

          <div className="nav-section-label">Đặt & Nhập Xưởng</div>
          <nav className="nav-list">
            {FACTORY_ORDER_VIEWS.map((view) => {
              const Icon = view.icon;
              const current = activeView === view.id;
              const badge =
                view.id === "receiving" && stats.unlinkedReceipts > 0
                  ? stats.unlinkedReceipts
                  : null;

              return (
                <button
                  key={view.id}
                  type="button"
                  className="nav-item"
                  aria-current={current ? "page" : undefined}
                  onClick={() => setActiveView(view.id)}
                >
                  <span className="nav-item-left">
                    <Icon size={16} strokeWidth={1.85} />
                    <span>{view.label}</span>
                  </span>
                  {badge !== null ? <span className="nav-badge">{badge}</span> : null}
                </button>
              );
            })}
          </nav>

          <div className="nav-section-row" style={{ marginTop: "14px" }}>
            <span className="nav-section-label" style={{ padding: 0 }}>
              Chi phí chi nhánh
            </span>
            <button
              type="button"
              className="nav-section-add-btn"
              title="Thêm / Quản lý chi nhánh"
              aria-label="Thêm hoặc quản lý chi nhánh"
              onClick={() => {
                setExpenseSettingsConfig({
                  tab: "branches",
                  type: activeExpenseMode,
                  branch: activeBranch?.name ?? "Nha Trang",
                  month: currentMonthIso(),
                });
                setExpenseSettingsOpen(true);
              }}
            >
              <Plus size={13} />
            </button>
          </div>
          <nav className="nav-list">
            {expenseOptions.branches.map((br) => {
              const current = activeView === "expenses" && activeBranch?.id === br.id;
              const pendingCount = pendingByBranch.get(br.name) ?? 0;

              return (
                <button
                  key={br.id}
                  type="button"
                  className="nav-item"
                  aria-current={current ? "page" : undefined}
                  onClick={() => {
                    setActiveBranchId(br.id);
                    setActiveView("expenses");
                    setInspectedExpenseId(null);
                  }}
                >
                  <span className="nav-item-left">
                    <Store size={16} strokeWidth={1.85} />
                    <span>{br.name}</span>
                  </span>
                  {pendingCount > 0 ? <span className="nav-badge">{pendingCount}</span> : null}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="sidebar-footer">
          <button
            type="button"
            className="cloud-status-btn"
            aria-label="Mở cài đặt đồng bộ Cloud Supabase"
            onClick={() => setCloudModalOpen(true)}
          >
            <span
              className="cloud-status-dot"
              data-online={cloudUserEmail && backendMode === "cloud" ? "true" : "false"}
            />
            {cloudUserEmail && backendMode === "cloud" ? (
              <Cloud size={13} style={{ flexShrink: 0, color: "var(--green)" }} />
            ) : (
              <CloudOff size={13} style={{ flexShrink: 0, color: "var(--text-tertiary)" }} />
            )}
            <span className="truncate" style={{ flex: 1, textAlign: "left" }}>
              {cloudUserEmail && backendMode === "cloud"
                ? `Cloud · ${cloudUserEmail.split("@")[0]}`
                : cloudUserEmail
                  ? "Offline · Đã đăng nhập"
                  : "Offline · Kết nối Cloud"}
            </span>
          </button>
          <div className="sidebar-actions">
            <SpecularButton onClick={() => setImportOpen(true)}>
              <FileUp size={14} />
              <span>Nhập CSV</span>
            </SpecularButton>
          </div>
          {updateInfo?.hasUpdate ? (
            <SpecularButton
              variant="primary"
              style={{ width: "100%", height: "30px", fontSize: "12.5px" }}
              onClick={() => setUpdateModalOpen(true)}
            >
              <ArrowDownCircle size={14} />
              <span>Cập nhật v{updateInfo.latestVersion}</span>
            </SpecularButton>
          ) : null}
          <div className="theme-row">
            <span className="tabular" style={{ fontSize: "12px", color: "var(--text-tertiary)" }}>
              v{appVersion} ·{" "}
              {theme === "system" ? "Hệ thống" : theme === "light" ? "Sáng" : "Tối"}
            </span>
            <div style={{ display: "flex", alignItems: "center", gap: "2px" }}>
              <button
                type="button"
                className="btn-icon"
                aria-label="Kiểm tra phiên bản mới"
                title="Kiểm tra cập nhật"
                disabled={checkingUpdate}
                onClick={() => void runUpdateCheck(true)}
              >
                <RefreshCw size={14} />
              </button>
              <button
                type="button"
                className="btn-icon"
                aria-label="Đổi chế độ giao diện sáng hoặc tối"
                onClick={cycleTheme}
              >
                {theme === "system" ? (
                  <Monitor size={15} />
                ) : theme === "light" ? (
                  <Sun size={15} />
                ) : (
                  <Moon size={15} />
                )}
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Workspace */}
      <main className="main-pane">
        <header className="main-header" data-tauri-drag-region>
          <div data-tauri-drag-region>
            <h1 className="page-title">
              {activeView === "expenses" && activeBranch
                ? `Chi phí · ${activeBranch.name}`
                : activeViewMeta.label}
            </h1>
            <p className="page-subtitle">
              {activeView === "expenses" && activeBranch
                ? activeExpenseMode === "monthly"
                  ? "Chi phí vận hành định kỳ hàng tháng & quyết toán hoàn ứng"
                  : activeBranch.setupCompleted
                    ? "Hồ sơ đầu tư mở chi nhánh (đã chốt lưu trữ)"
                    : "Chi phí đầu tư & setup mở chi nhánh (tách biệt chi phí hàng tháng)"
                : activeViewMeta.subtitle}
            </p>
          </div>
          <div className="main-header-actions">
            <SpecularButton onClick={() => setExportOpen(true)}>
              <Download size={14} />
              <span>Xuất Excel / CSV</span>
            </SpecularButton>
          </div>
        </header>

        <div className="workspace-body">
          {loadError ? (
            <div className="error-banner">
              <span>{loadError}</span>
              <SpecularButton onClick={refreshAll}>Thử lại</SpecularButton>
            </div>
          ) : loading ? (
            <div style={{ display: "flex", flexDirection: "column", flex: 1, gap: "12px", minHeight: 0 }} aria-label="Đang tải dữ liệu">
              <div className="glass-panel kpi-strip">
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <div key={n} className="kpi-cell" style={{ gap: "8px" }}>
                    <div className="skeleton-line" style={{ width: "58%" }} />
                    <div className="skeleton-line" style={{ width: "44%", height: "20px" }} />
                  </div>
                ))}
              </div>
              <div className="glass-panel data-surface" style={{ padding: "16px", gap: "12px" }}>
                {[1, 2, 3, 4, 5].map((r) => (
                  <div key={r} style={{ display: "flex", gap: "12px", alignItems: "center" }}>
                    <div className="skeleton-line" style={{ width: "68px", height: "16px" }} />
                    <div className="skeleton-line" style={{ width: "86px", height: "14px" }} />
                    <div className="skeleton-line" style={{ width: "140px", height: "14px" }} />
                    <div className="skeleton-line" style={{ flex: 1, height: "18px" }} />
                    <div className="skeleton-line" style={{ width: "96px", height: "16px" }} />
                  </div>
                ))}
              </div>
            </div>
          ) : activeView === "orders" ? (
            <OrdersView
              lots={lots}
              stats={stats}
              selectedLotId={inspectedLotId}
              search={orderSearch}
              onSearchChange={setOrderSearch}
              modelFilter={modelFilter}
              onModelFilterChange={setModelFilter}
              searchInputRef={searchInputRef}
              onSelectLot={(lot) => setInspectedLotId(lot.id)}
              onQuickReceive={(lot) => {
                setReceiveTargetLot(lot);
                setReceiveModalOpen(true);
              }}
              onOpenCreateOrder={() => setCreateOrderOpen(true)}
              onOpenImportCsv={() => setImportOpen(true)}
              onOpenLibrary={() => setLibraryOpen(true)}
            />
          ) : activeView === "receiving" ? (
            <ReceivingView
              entries={receiving}
              onOpenNewReceive={() => {
                setReceiveTargetLot(null);
                setReceiveModalOpen(true);
              }}
              onEditEntry={(entry) => setEditingReceipt(entry)}
              onRefresh={refreshAll}
              onToast={pushToast}
            />
          ) : activeBranch ? (
            <ExpensesView
              branch={activeBranch}
              mode={activeExpenseMode}
              onModeChange={(next) =>
                setBranchModeMap((prev) => ({ ...prev, [activeBranch.id]: next }))
              }
              onToggleSetupCompleted={handleToggleSetupCompleted}
              expenses={expenses}
              options={expenseOptions}
              selectedExpenseId={inspectedExpenseId}
              searchInputRef={expensesSearchRef}
              onSelectExpense={(exp) => setInspectedExpenseId(exp.id)}
              onOpenCreate={(defaults) => {
                setExpenseModalDefaults(defaults);
                setEditingExpense(null);
                setExpenseModalOpen(true);
              }}
              onEditExpense={(exp) => {
                setEditingExpense(exp);
                setExpenseModalOpen(false);
              }}
              onDuplicateExpense={handleDuplicateExpense}
              onOpenRecurring={(defaults) => {
                setRecurringDefaults(defaults);
                setRecurringOpen(true);
              }}
              onOpenSettings={(defaults) => {
                setExpenseSettingsConfig({
                  tab: defaults.tab ?? "budgets",
                  type: defaults.type,
                  branch: defaults.branch,
                  month: defaults.month,
                });
                setExpenseSettingsOpen(true);
              }}
              onFilterSnapshotChange={handleFilterSnapshotChange}
              onRefresh={refreshAll}
              onToast={pushToast}
            />
          ) : (
            <div className="glass-panel empty-state">
              <p style={{ margin: 0, fontWeight: 600 }}>Chưa có chi nhánh nào</p>
              <SpecularButton
                variant="primary"
                onClick={() => {
                  setExpenseSettingsConfig({
                    tab: "branches",
                    type: "monthly",
                    branch: "Nha Trang",
                    month: currentMonthIso(),
                  });
                  setExpenseSettingsOpen(true);
                }}
              >
                + Thêm chi nhánh
              </SpecularButton>
            </div>
          )}
        </div>
      </main>

      {/* Lot Inspector Drawer */}
      <LotInspectorDrawer
        lot={inspectedLot}
        onClose={() => setInspectedLotId(null)}
        onOpenReceive={(lot) => {
          setReceiveTargetLot(lot);
          setReceiveModalOpen(true);
        }}
        onOpenEdit={(lot) => setEditingLot(lot)}
        onEditReceipt={(entry) => setEditingReceipt(entry)}
        onRefresh={refreshAll}
        onToast={pushToast}
      />

      {/* Modals */}
      <CreateOrderModal
        open={createOrderOpen}
        options={options}
        onClose={() => setCreateOrderOpen(false)}
        onSaved={refreshAll}
        onToast={pushToast}
      />

      <ReceiveStockModal
        open={receiveModalOpen}
        targetLot={receiveTargetLot}
        allLots={lots}
        options={options}
        onClose={() => setReceiveModalOpen(false)}
        onSaved={refreshAll}
        onToast={pushToast}
      />

      <EditLotModal
        lot={editingLot}
        options={options}
        onClose={() => setEditingLot(null)}
        onSaved={refreshAll}
        onToast={pushToast}
      />

      <EditReceiptModal
        entry={editingReceipt}
        allLots={lots}
        onClose={() => setEditingReceipt(null)}
        onSaved={refreshAll}
        onToast={pushToast}
      />

      <ImportCsvModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={refreshAll}
        onToast={pushToast}
      />

      <ExportModal
        open={exportOpen}
        defaultDomain={activeView === "expenses" ? "expenses" : "factory"}
        filteredExpenseIds={filteredExpenseSnapshot.ids}
        expenseScopeLabel={filteredExpenseSnapshot.label}
        totalExpensesCount={expenses.length}
        onClose={() => setExportOpen(false)}
        onExported={(savedPath) =>
          pushToast(`Đã xuất file: ${savedPath.split("/").pop()}`, savedPath)
        }
      />

      {/* Expenses Drawer & Modals */}
      <ExpenseInspectorDrawer
        expense={inspectedExpense}
        onClose={() => setInspectedExpenseId(null)}
        onEdit={(exp) => {
          setEditingExpense(exp);
          setExpenseModalOpen(false);
        }}
        onDuplicate={handleDuplicateExpense}
        onRefresh={refreshAll}
        onToast={pushToast}
      />

      <ExpenseModal
        open={expenseModalOpen}
        editingExpense={editingExpense}
        options={expenseOptions}
        defaultType={expenseModalDefaults.type}
        defaultBranch={expenseModalDefaults.branch}
        defaultMonth={expenseModalDefaults.month}
        onClose={() => {
          setExpenseModalOpen(false);
          setEditingExpense(null);
        }}
        onSaved={refreshAll}
        onToast={pushToast}
      />

      <RecurringExpensesModal
        open={recurringOpen}
        branch={recurringDefaults.branch || activeBranch?.name || "Nha Trang"}
        options={expenseOptions}
        expenses={expenses}
        defaultMonth={recurringDefaults.month}
        onClose={() => setRecurringOpen(false)}
        onChanged={refreshAll}
        onToast={pushToast}
      />

      <ExpenseSettingsModal
        open={expenseSettingsOpen}
        options={expenseOptions}
        initialTab={expenseSettingsConfig.tab}
        defaultType={expenseSettingsConfig.type}
        defaultBranch={expenseSettingsConfig.branch}
        defaultMonth={expenseSettingsConfig.month}
        onClose={() => setExpenseSettingsOpen(false)}
        onChanged={refreshAll}
        onToast={pushToast}
      />

      <LibraryModal
        open={libraryOpen}
        options={options}
        onClose={() => setLibraryOpen(false)}
        onRefresh={refreshAll}
        onToast={pushToast}
      />

      <UpdateModal
        open={updateModalOpen}
        info={updateInfo}
        onClose={() => setUpdateModalOpen(false)}
      />

      <CloudSyncModal
        open={cloudModalOpen}
        userEmail={cloudUserEmail}
        backendMode={backendMode}
        onClose={() => setCloudModalOpen(false)}
        onAuthOrModeChanged={async () => {
          await syncAuthState();
          setInspectedLotId(null);
          setInspectedExpenseId(null);
          setLoading(true);
          await refreshAll();
        }}
        onToast={pushToast}
      />

      {/* Toast Notifications */}
      <div className="toast-container" role="status" aria-live="polite">
        {toasts.map((t) => (
            <div key={t.id} className="glass-modal toast-item">
              <span style={{ flex: 1, fontSize: "13px" }}>{t.text}</span>
              {t.actionPath ? (
                <SpecularButton
                  style={{ height: "26px", fontSize: "12px", padding: "0 10px" }}
                  onClick={() => api.revealInFinder(t.actionPath!)}
                >
                  <FolderOpen size={13} />
                  <span>Mở Finder</span>
                </SpecularButton>
              ) : null}
              <button
                type="button"
                className="btn-icon"
                aria-label="Đóng thông báo"
                onClick={() => setToasts((p) => p.filter((x) => x.id !== t.id))}
              >
                <X size={14} />
              </button>
            </div>
          ))}
      </div>
    </div>
  );
}

export default App;
