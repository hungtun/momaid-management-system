import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { SavedModelDto } from "../types";
import { formatVndCompact } from "../utils/format";

interface ModelComboboxProps {
  id: string;
  value: string;
  savedModels: SavedModelDto[];
  onChangeText: (nextText: string) => void;
  onSelectModel: (sm: SavedModelDto) => void;
  ariaLabel: string;
  placeholder?: string;
  required?: boolean;
}

export function ModelCombobox({
  id,
  value,
  savedModels,
  onChangeText,
  onSelectModel,
  ariaLabel,
  placeholder = "VD: MMS",
  required,
}: ModelComboboxProps) {
  const listboxId = useId();
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [open, setOpen] = useState(false);
  const [filterActive, setFilterActive] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(0);

  const filtered = useMemo(() => {
    const sorted = [...savedModels].sort(
      (a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.id - a.id,
    );
    if (!filterActive) return sorted;
    const q = value.trim().toLowerCase();
    if (!q) return sorted;
    return sorted.filter(
      (m) =>
        m.code.toLowerCase().includes(q) ||
        m.displayName.toLowerCase().includes(q),
    );
  }, [savedModels, filterActive, value]);

  useEffect(() => {
    if (!open) return;
    const onDocMouseDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocMouseDown);
    return () => document.removeEventListener("mousedown", onDocMouseDown);
  }, [open]);

  const pickModel = (sm: SavedModelDto) => {
    onSelectModel(sm);
    setOpen(false);
    setFilterActive(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp") && savedModels.length > 0) {
      e.preventDefault();
      setFilterActive(false);
      setHighlightIdx(0);
      setOpen(true);
      return;
    }
    if (!open) return;
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      if (filtered.length > 0) {
        setHighlightIdx((i) => (i + 1) % filtered.length);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (filtered.length > 0) {
        setHighlightIdx((i) => (i - 1 + filtered.length) % filtered.length);
      }
    } else if (e.key === "Enter" && filtered[highlightIdx]) {
      e.preventDefault();
      pickModel(filtered[highlightIdx]);
    }
  };

  return (
    <div ref={wrapRef} className="combobox-wrap">
      <div className="combobox-input-box">
        <input
          ref={inputRef}
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open && filtered.length > 0}
          aria-controls={listboxId}
          aria-autocomplete="list"
          className="color-combo-text"
          aria-label={ariaLabel}
          placeholder={placeholder}
          value={value}
          onChange={(e) => {
            onChangeText(e.target.value.toUpperCase());
            if (savedModels.length > 0) {
              setFilterActive(true);
              setHighlightIdx(0);
              setOpen(true);
            }
          }}
          onKeyDown={handleKeyDown}
          required={required}
        />
        {savedModels.length > 0 ? (
          <button
            type="button"
            className="combobox-toggle-btn"
            aria-label="Mở danh sách mẫu đã lưu"
            aria-expanded={open}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setFilterActive(false);
              setHighlightIdx(0);
              setOpen((prev) => !prev);
              inputRef.current?.focus();
            }}
          >
            <ChevronDown size={14} />
          </button>
        ) : null}
      </div>

      {open && filtered.length > 0 ? (
        <div id={listboxId} role="listbox" aria-label="Thư viện mẫu đã lưu" className="combobox-popover">
          {filtered.map((sm, i) => {
            const active = value.trim().toUpperCase() === sm.code.toUpperCase();
            return (
              <button
                key={sm.id}
                type="button"
                role="option"
                aria-selected={active}
                className="combobox-option"
                data-active={active}
                data-highlighted={i === highlightIdx}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pickModel(sm)}
              >
                <span style={{ display: "flex", alignItems: "center", gap: "6px", minWidth: 0 }}>
                  <strong className="truncate">{sm.code}</strong>
                  {sm.displayName ? (
                    <span className="truncate" style={{ color: "var(--text-tertiary)", fontSize: "11.5px" }}>
                      {sm.displayName}
                    </span>
                  ) : null}
                </span>
                {sm.defaultUnitPrice > 0 ? (
                  <span className="tabular" style={{ fontSize: "11px", color: "var(--text-tertiary)", flexShrink: 0 }}>
                    {formatVndCompact(sm.defaultUnitPrice)}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
