import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownCircle,
  Download,
  FileUp,
  FolderOpen,
  Monitor,
  Moon,
  Palette,
  RefreshCw,
  Sun,
  X,
} from "lucide-react";
import { api } from "./api";
import logoUrl from "./assets/logo.png";
import { SpecularButton } from "./components/LiquidPrimitives";
import { UpdateModal } from "./components/UpdateModal";
import { FACTORY_ORDER_VIEWS, type ViewId } from "./modules/registry";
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
  OrderLotDto,
  ReceivingEntryDto,
  UpdateInfoDto,
} from "./types";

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

  const [appVersion, setAppVersion] = useState("0.1.9");
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateInfoDto | null>(null);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);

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
      const [nextLots, nextStats, nextRec, nextOpts] = await Promise.all([
        api.listOrderLots(),
        api.getDashboardStats(),
        api.listReceivingEntries(null, false),
        api.getCatalogOptions(),
      ]);
      setLots(nextLots);
      setStats(nextStats);
      setReceiving(nextRec);
      setOptions(nextOpts);
    } catch (err) {
      setLoadError(`Không thể tải dữ liệu từ SQLite: ${String(err)}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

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

  // Global Cmd+K / Cmd+N / Escape shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setActiveView("orders");
        window.setTimeout(() => searchInputRef.current?.focus(), 20);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "n") {
        const hasOverlay =
          libraryOpen ||
          createOrderOpen ||
          receiveModalOpen ||
          editingLot !== null ||
          editingReceipt !== null ||
          importOpen ||
          exportOpen ||
          updateModalOpen;
        if (!hasOverlay) {
          e.preventDefault();
          setCreateOrderOpen(true);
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
        else if (inspectedLotId !== null) setInspectedLotId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    libraryOpen,
    createOrderOpen,
    receiveModalOpen,
    editingLot,
    editingReceipt,
    importOpen,
    exportOpen,
    updateModalOpen,
    inspectedLotId,
  ]);

  const inspectedLot = useMemo(
    () => lots.find((l) => l.id === inspectedLotId) ?? null,
    [lots, inspectedLotId],
  );

  const activeViewMeta =
    FACTORY_ORDER_VIEWS.find((v) => v.id === activeView) ?? FACTORY_ORDER_VIEWS[0];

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
              <div className="brand-sub">Quản lý Shop Offline</div>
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
        </div>

        <div className="sidebar-footer">
          <div className="sidebar-actions">
            <SpecularButton onClick={() => setLibraryOpen(true)}>
              <Palette size={14} />
              <span>Mẫu &amp; Màu</span>
            </SpecularButton>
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
            <h1 className="page-title">{activeViewMeta.label}</h1>
            <p className="page-subtitle">{activeViewMeta.subtitle}</p>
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
            />
          ) : (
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
        onClose={() => setExportOpen(false)}
        onExported={(savedPath) =>
          pushToast(`Đã xuất file: ${savedPath.split("/").pop()}`, savedPath)
        }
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
