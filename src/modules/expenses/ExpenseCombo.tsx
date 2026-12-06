import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Check, ChevronDown } from "lucide-react";

export interface ExpenseComboItem {
  key: string;
  label: string;
  dotHex?: string;
  tag?: string;
}

interface ExpenseComboProps {
  id: string;
  value: string;
  items: ExpenseComboItem[];
  onChangeText: (nextText: string) => void;
  onSelectItem: (item: ExpenseComboItem) => void;
  ariaLabel: string;
  placeholder?: string;
  required?: boolean;
}

export function ExpenseCombo({
  id,
  value,
  items,
  onChangeText,
  onSelectItem,
  ariaLabel,
  placeholder,
  required,
}: ExpenseComboProps) {
  const listboxId = useId();
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [open, setOpen] = useState(false);
  const [filterActive, setFilterActive] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(0);

  const filtered = useMemo(() => {
    if (!filterActive) return items;
    const q = value.trim().toLowerCase();
    if (!q) return items;
    return items.filter((it) => it.label.toLowerCase().includes(q));
  }, [items, filterActive, value]);

  useEffect(() => {
    if (!open) return;
    const onDocMouseDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onWindowKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        inputRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onDocMouseDown);
    window.addEventListener("keydown", onWindowKeyDown, true);
    return () => {
      document.removeEventListener("mousedown", onDocMouseDown);
      window.removeEventListener("keydown", onWindowKeyDown, true);
    };
  }, [open]);

  const pick = (item: ExpenseComboItem) => {
    onSelectItem(item);
    setOpen(false);
    setFilterActive(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp") && items.length > 0) {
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
      pick(filtered[highlightIdx]);
    }
  };

  const activeHex = useMemo(() => {
    const q = value.trim().toLowerCase();
    return items.find((i) => i.label.toLowerCase() === q)?.dotHex;
  }, [items, value]);

  return (
    <div ref={wrapRef} className="combobox-wrap">
      <div className="combobox-input-box">
        {activeHex ? (
          <span
            className="color-dot"
            style={{ width: "10px", height: "10px", backgroundColor: activeHex, flexShrink: 0 }}
          />
        ) : null}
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
            onChangeText(e.target.value);
            if (items.length > 0) {
              setFilterActive(true);
              setHighlightIdx(0);
              setOpen(true);
            }
          }}
          onKeyDown={handleKeyDown}
          required={required}
        />
        {items.length > 0 ? (
          <button
            type="button"
            className="combobox-toggle-btn"
            aria-label={`Chọn ${ariaLabel}`}
            aria-expanded={open}
            tabIndex={-1}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setFilterActive(false);
              setHighlightIdx(0);
              setOpen((o) => !o);
              inputRef.current?.focus();
            }}
          >
            <ChevronDown size={14} />
          </button>
        ) : null}
      </div>

      {open && filtered.length > 0 ? (
        <div id={listboxId} role="listbox" className="combobox-popover">
          {filtered.map((item, idx) => {
            const active = value.trim().toLowerCase() === item.label.toLowerCase();
            return (
              <button
                key={item.key}
                type="button"
                role="option"
                aria-selected={active}
                data-active={active ? "true" : "false"}
                data-highlighted={idx === highlightIdx ? "true" : "false"}
                className="combobox-option"
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setHighlightIdx(idx)}
                onClick={() => pick(item)}
              >
                <span style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: 0 }}>
                  {item.dotHex ? (
                    <span
                      className="color-dot"
                      style={{
                        width: "10px",
                        height: "10px",
                        backgroundColor: item.dotHex,
                        flexShrink: 0,
                      }}
                    />
                  ) : null}
                  <span className="truncate">{item.label}</span>
                </span>
                <span style={{ display: "inline-flex", alignItems: "center", gap: "6px", flexShrink: 0 }}>
                  {item.tag ? (
                    <span style={{ fontSize: "11px", color: "var(--text-tertiary)" }}>
                      {item.tag}
                    </span>
                  ) : null}
                  {active ? <Check size={13} strokeWidth={2.4} /> : null}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
