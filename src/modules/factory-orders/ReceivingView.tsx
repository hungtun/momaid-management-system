import { useEffect, useMemo, useRef, useState } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Edit3,
  Link2,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { api } from "../../api";
import type { ReceivingEntryDto } from "../../types";
import { SpecularButton } from "../../components/LiquidPrimitives";
import { LiquidSelect, type LiquidSelectOption } from "../../components/LiquidSelect";
import {
  colorSwatchHex,
  formatDateVn,
  formatNumber,
  formatTimeHmLocal,
} from "../../utils/format";

interface ReceivingViewProps {
  entries: ReceivingEntryDto[];
  onOpenNewReceive: () => void;
  onEditEntry: (entry: ReceivingEntryDto) => void;
  onRefresh: () => Promise<void>;
  onToast: (msg: string) => void;
}

interface ReceivingSessionGroup {
  key: string;
  dayCodeKey: string;
  receivedDate: string;
  orderCode: string;
  hasLinkedLot: boolean;
  createdAt: string;
  timeHm: string;
  sessionIndex: number;
  sameDayCodeCount: number;
  entries: ReceivingEntryDto[];
  totalQty: number;
  uniqueModelColors: number;
  sharedNote: string;
  maxId: number;
  minId: number;
}

type ReceivingDisplayRow =
  | { kind: "group"; key: string; group: ReceivingSessionGroup }
  | { kind: "entry"; key: string; entry: ReceivingEntryDto };

function sessionSecondKey(createdAt: string): string {
  if (!createdAt) return "";
  const d = new Date(createdAt);
  if (!Number.isNaN(d.getTime())) {
    return String(Math.floor(d.getTime() / 1000));
  }
  return createdAt.slice(0, 19);
}

export function ReceivingView({
  entries,
  onOpenNewReceive,
  onEditEntry,
  onRefresh,
  onToast,
}: ReceivingViewProps) {
  const [search, setSearch] = useState("");
  const [modelFilter, setModelFilter] = useState("all");
  const [unlinkedOnly, setUnlinkedOnly] = useState(false);
  const [collapsedKeys, setCollapsedKeys] = useState<Set<string>>(() => new Set());
  const scrollRef = useRef<HTMLDivElement | null>(null);

  const uniqueModels = useMemo(() => {
    const s = new Set<string>();
    for (const e of entries) s.add(e.modelCode);
    return Array.from(s).sort();
  }, [entries]);

  const modelOptions = useMemo<LiquidSelectOption[]>(
    () => [
      { value: "all", label: "Mọi mẫu" },
      ...uniqueModels.map((m) => ({ value: m, label: `Mẫu ${m}` })),
    ],
    [uniqueModels],
  );

  const unlinkedCount = useMemo(
    () => entries.filter((e) => e.lotId === null).length,
    [entries],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((e) => {
      if (unlinkedOnly && e.lotId !== null) return false;
      if (modelFilter !== "all" && e.modelCode !== modelFilter) return false;
      if (!q) return true;
      return (
        e.orderCode.toLowerCase().includes(q) ||
        e.modelCode.toLowerCase().includes(q) ||
        e.color.toLowerCase().includes(q) ||
        e.size.toLowerCase().includes(q) ||
        e.notes.toLowerCase().includes(q) ||
        formatDateVn(e.receivedDate).toLowerCase().includes(q)
      );
    });
  }, [entries, search, modelFilter, unlinkedOnly]);

  // Group strictly per receiving session ("mỗi lần nhập"): receivedDate + orderCode + batch timestamp
  const groups = useMemo<ReceivingSessionGroup[]>(() => {
    const map = new Map<string, ReceivingSessionGroup>();
    for (const e of filtered) {
      const dateKey = e.receivedDate.trim() || "__no_date__";
      const codeKey = e.orderCode.trim().toLowerCase() || "__unlinked__";
      const dayCodeKey = `${dateKey}::${codeKey}`;
      const tsSec = sessionSecondKey(e.createdAt);
      const batchKey = `${dayCodeKey}::${tsSec || e.id}`;

      const cur = map.get(batchKey);
      if (cur) {
        cur.entries.push(e);
        cur.totalQty += e.qtyReceived;
        if (e.lotId !== null) cur.hasLinkedLot = true;
        if (e.id > cur.maxId) cur.maxId = e.id;
        if (e.id < cur.minId) cur.minId = e.id;
        if (e.createdAt && (!cur.createdAt || e.createdAt < cur.createdAt)) {
          cur.createdAt = e.createdAt;
          cur.timeHm = formatTimeHmLocal(e.createdAt);
        }
      } else {
        map.set(batchKey, {
          key: batchKey,
          dayCodeKey,
          receivedDate: e.receivedDate,
          orderCode: e.orderCode.trim(),
          hasLinkedLot: e.lotId !== null,
          createdAt: e.createdAt,
          timeHm: formatTimeHmLocal(e.createdAt),
          sessionIndex: 1,
          sameDayCodeCount: 1,
          entries: [e],
          totalQty: e.qtyReceived,
          uniqueModelColors: 0,
          sharedNote: "",
          maxId: e.id,
          minId: e.id,
        });
      }
    }

    // Count multiple sessions on the same (receivedDate, orderCode) and number them chronologically
    const byDayCode = new Map<string, ReceivingSessionGroup[]>();
    for (const g of map.values()) {
      const modelColorSet = new Set(
        g.entries.map((x) => `${x.modelCode.toUpperCase()}::${x.color.trim().toLowerCase()}`),
      );
      g.uniqueModelColors = modelColorSet.size;
      const distinctNotes = Array.from(
        new Set(g.entries.map((x) => x.notes.trim()).filter(Boolean)),
      );
      g.sharedNote = distinctNotes.length === 1 ? distinctNotes[0] : "";

      const list = byDayCode.get(g.dayCodeKey);
      if (list) list.push(g);
      else byDayCode.set(g.dayCodeKey, [g]);
    }

    for (const list of byDayCode.values()) {
      if (list.length > 1) {
        list.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.minId - b.minId);
        list.forEach((g, idx) => {
          g.sessionIndex = idx + 1;
          g.sameDayCodeCount = list.length;
        });
      }
    }

    const out = Array.from(map.values());
    out.sort((a, b) => b.receivedDate.localeCompare(a.receivedDate) || b.maxId - a.maxId);
    return out;
  }, [filtered]);

  const allCollapsed = groups.length > 0 && groups.every((g) => collapsedKeys.has(g.key));

  const toggleGroup = (key: string) => {
    setCollapsedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleCollapseAll = () => {
    if (allCollapsed) setCollapsedKeys(new Set());
    else setCollapsedKeys(new Set(groups.map((g) => g.key)));
  };

  const displayRows = useMemo<ReceivingDisplayRow[]>(() => {
    const out: ReceivingDisplayRow[] = [];
    for (const g of groups) {
      out.push({ kind: "group", key: `grp:${g.key}`, group: g });
      if (!collapsedKeys.has(g.key)) {
        for (const entry of g.entries) {
          out.push({ kind: "entry", key: `ent:${entry.id}`, entry });
        }
      }
    }
    return out;
  }, [groups, collapsedKeys]);

  const rowVirtualizer = useVirtualizer({
    count: displayRows.length,
    getScrollElement: () => scrollRef.current,
    getItemKey: (idx) => displayRows[idx].key,
    estimateSize: (idx) => (displayRows[idx]?.kind === "group" ? 44 : 46),
    overscan: 12,
  });

  useEffect(() => {
    rowVirtualizer.measure();
  }, [displayRows, rowVirtualizer]);

  const handleDelete = async (entry: ReceivingEntryDto) => {
    try {
      await api.deleteReceivingEntry(entry.id);
      await onRefresh();
      onToast(`Đã xóa phiếu nhập ${entry.modelCode} ${entry.color} (${entry.size})`);
    } catch (err) {
      onToast(`Lỗi xóa: ${String(err)}`);
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, minHeight: 0, gap: "12px" }}>
      <div className="glass-toolbar toolbar">
        <div className="toolbar-left">
          <div className="input-search-wrap">
            <Search size={14} className="input-search-icon" />
            <input
              type="text"
              className="input-field input-search"
              placeholder="Tìm mã đặt, mẫu, màu, ngày nhập..."
              aria-label="Tìm kiếm phiếu nhập hàng"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search ? (
              <button
                type="button"
                className="btn-icon"
                aria-label="Xóa tìm kiếm phiếu nhập"
                style={{ position: "absolute", right: "4px", width: "24px", height: "24px" }}
                onClick={() => setSearch("")}
              >
                <X size={13} />
              </button>
            ) : null}
          </div>

          <LiquidSelect
            ariaLabel="Lọc mẫu nhập hàng"
            value={modelFilter}
            onChange={setModelFilter}
            options={modelOptions}
          />

          <button
            type="button"
            className="btn-glass"
            aria-pressed={unlinkedOnly}
            style={{
              background: unlinkedOnly ? "var(--amber-bg)" : undefined,
              color: unlinkedOnly ? "var(--amber)" : undefined,
            }}
            onClick={() => setUnlinkedOnly((v) => !v)}
          >
            <Link2 size={14} />
            <span>Chưa gắn mã đặt ({unlinkedCount})</span>
          </button>
        </div>

        <div className="toolbar-right">
          {groups.length > 0 ? (
            <button
              type="button"
              className="btn-ghost toolbar-reset-btn"
              onClick={toggleCollapseAll}
            >
              {allCollapsed ? <ChevronsUpDown size={13} /> : <ChevronsDownUp size={13} />}
              <span>{allCollapsed ? "Mở tất cả" : "Thu gọn"}</span>
            </button>
          ) : null}
          <span className="tabular" style={{ fontSize: "12.5px", color: "var(--text-tertiary)" }}>
            {formatNumber(groups.length)} lần nhập · {formatNumber(filtered.length)} dòng
          </span>
          <SpecularButton variant="primary" onClick={onOpenNewReceive}>
            <Plus size={15} strokeWidth={2.2} />
            <span>Ghi phiếu nhập</span>
          </SpecularButton>
        </div>
      </div>

      <div className="glass-panel data-surface">
        {filtered.length === 0 ? (
          <div className="empty-state">
            <p style={{ margin: 0, fontWeight: 600, color: "var(--text-primary)" }}>
              Không có phiếu nhập nào khớp bộ lọc
            </p>
            <SpecularButton
              onClick={() => {
                setSearch("");
                setModelFilter("all");
                setUnlinkedOnly(false);
              }}
            >
              Xem tất cả phiếu nhập
            </SpecularButton>
          </div>
        ) : (
          <div className="table-scroll-frame">
            <div className="table-header receiving-grid-cols">
              <span>Ngày nhập</span>
              <span>Mã đặt</span>
              <span>Mẫu &amp; Màu</span>
              <span>Size</span>
              <span>Số lượng</span>
              <span>Ghi chú</span>
              <span style={{ textAlign: "right" }}>Thao tác</span>
            </div>
            <div className="virtual-scroll" ref={scrollRef}>
              <div
                style={{
                  height: `${rowVirtualizer.getTotalSize()}px`,
                  width: "100%",
                  position: "relative",
                }}
              >
                {rowVirtualizer.getVirtualItems().map((vRow) => {
                  const row = displayRows[vRow.index];
                  if (!row) return null;

                  if (row.kind === "group") {
                    const g = row.group;
                    const collapsed = collapsedKeys.has(g.key);

                    return (
                      <div
                        key={row.key}
                        className="receiving-group-row"
                        style={{
                          position: "absolute",
                          top: 0,
                          left: 0,
                          width: "100%",
                          height: `${vRow.size}px`,
                          transform: `translateY(${vRow.start}px)`,
                        }}
                      >
                        <button
                          type="button"
                          className="receiving-group-btn"
                          aria-expanded={!collapsed}
                          onClick={() => toggleGroup(g.key)}
                        >
                          {/* 1. Ngày nhập */}
                          <span className="receiving-group-date-cell tabular" style={{ fontWeight: 600, fontSize: "12.5px" }}>
                            {collapsed ? (
                              <ChevronRight size={14} style={{ color: "var(--text-tertiary)", flexShrink: 0 }} />
                            ) : (
                              <ChevronDown size={14} style={{ color: "var(--text-tertiary)", flexShrink: 0 }} />
                            )}
                            {g.receivedDate ? (
                              formatDateVn(g.receivedDate)
                            ) : (
                              <span className="badge badge-amber">Trống ngày</span>
                            )}
                          </span>

                          {/* 2. Mã đặt */}
                          <span>
                            {g.hasLinkedLot && g.orderCode ? (
                              <span className="code-tag group-code-tag">{g.orderCode}</span>
                            ) : (
                              <span className="badge badge-amber">
                                {g.orderCode ? `${g.orderCode} ?` : "Chưa gắn"}
                              </span>
                            )}
                          </span>

                          {/* 3. Mẫu & Màu */}
                          <span className="truncate" style={{ fontSize: "12.5px" }}>
                            <strong>{g.uniqueModelColors} mẫu</strong>
                            <span style={{ color: "var(--text-tertiary)" }}>
                              {" "}
                              · {g.entries.length} dòng
                            </span>
                          </span>

                          {/* 4. Size / Lần nhập */}
                          <span>
                            {g.sameDayCodeCount > 1 ? (
                              <span
                                className="badge badge-slate tabular"
                                title={g.timeHm ? `Lúc ${g.timeHm}` : undefined}
                              >
                                Lần {g.sessionIndex}
                              </span>
                            ) : (
                              <span style={{ color: "var(--text-tertiary)" }}>—</span>
                            )}
                          </span>

                          {/* 5. Số lượng */}
                          <span
                            className="tabular truncate"
                            style={{ fontWeight: 700, fontSize: "13px", color: "var(--green)" }}
                          >
                            +{formatNumber(g.totalQty)}
                          </span>

                          {/* 6. Ghi chú */}
                          <span
                            className="truncate"
                            style={{ fontSize: "12px", color: "var(--text-tertiary)" }}
                            title={g.sharedNote || (g.timeHm ? `Lúc ${g.timeHm}` : undefined)}
                          >
                            {g.sharedNote || (g.sameDayCodeCount > 1 && g.timeHm ? `Lúc ${g.timeHm}` : "—")}
                          </span>

                          {/* 7. Thao tác */}
                          <span aria-hidden="true" />
                        </button>
                      </div>
                    );
                  }

                  const e = row.entry;
                  return (
                    <div
                      key={row.key}
                      className="virtual-row-static receiving-grid-cols receiving-row--grouped"
                      style={{
                        position: "absolute",
                        top: 0,
                        left: 0,
                        width: "100%",
                        height: `${vRow.size}px`,
                        transform: `translateY(${vRow.start}px)`,
                      }}
                    >
                      <span className="tabular truncate" style={{ paddingLeft: "20px", color: "var(--text-tertiary)", fontSize: "12px" }}>
                        {e.receivedDate ? (
                          formatDateVn(e.receivedDate)
                        ) : (
                          <span className="badge badge-amber">Trống ngày</span>
                        )}
                      </span>
                      <span>
                        {e.lotId !== null ? (
                          <span className="child-row-branch" style={{ paddingLeft: "4px" }}>
                            <span>↳</span>
                          </span>
                        ) : (
                          <span className="badge badge-amber">
                            {e.orderCode ? `${e.orderCode} ?` : "Chưa gắn"}
                          </span>
                        )}
                      </span>
                      <span className="model-cell">
                        <span
                          className="color-dot"
                          style={{ backgroundColor: colorSwatchHex(e.color, e.colorHex) }}
                        />
                        <span className="truncate">
                          <strong>{e.modelCode}</strong>{" "}
                          <span style={{ color: "var(--text-secondary)" }}>{e.color}</span>
                        </span>
                      </span>
                      <span>
                        <strong>{e.size}</strong>
                      </span>
                      <span className="tabular" style={{ fontWeight: 600, color: "var(--green)" }}>
                        +{formatNumber(e.qtyReceived)}
                      </span>
                      <span
                        className="truncate"
                        style={{ color: "var(--text-tertiary)" }}
                        title={e.notes}
                      >
                        {e.notes || "—"}
                      </span>
                      <span style={{ display: "flex", justifyContent: "flex-end", gap: "4px" }}>
                        <button
                          type="button"
                          className="btn-icon"
                          aria-label={`Sửa phiếu ${e.modelCode} ${e.color} ${e.size}`}
                          onClick={() => onEditEntry(e)}
                        >
                          <Edit3 size={14} />
                        </button>
                        <button
                          type="button"
                          className="btn-icon"
                          style={{ color: "var(--red)" }}
                          aria-label={`Xóa phiếu ${e.modelCode} ${e.color} ${e.size}`}
                          onClick={() => handleDelete(e)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
