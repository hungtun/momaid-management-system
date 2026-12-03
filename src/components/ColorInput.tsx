import { useEffect, useId, useMemo, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { SavedColorDto } from "../types";
import { colorSwatchHex, rgbStringFromHex } from "../utils/format";

interface ColorInputProps {
  id: string;
  value: string;
  colorHex: string;
  onChangeText: (nextText: string) => void;
  onChangeHex: (nextHex: string) => void;
  savedSwatches?: Record<string, string>;
  savedColors?: SavedColorDto[];
  onSelectSavedColor?: (sc: SavedColorDto) => void;
  placeholder?: string;
  textAriaLabel: string;
  pickerAriaLabel: string;
  required?: boolean;
}

export function ColorInput({
  id,
  value,
  colorHex,
  onChangeText,
  onChangeHex,
  savedSwatches,
  savedColors = [],
  onSelectSavedColor,
  placeholder = "VD: Đen, Xanh bơ...",
  textAriaLabel,
  pickerAriaLabel,
  required,
}: ColorInputProps) {
  const resolvedHex = colorSwatchHex(value, colorHex, savedSwatches);
  const rgbText = rgbStringFromHex(resolvedHex);
  const listboxId = useId();
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [open, setOpen] = useState(false);
  const [filterActive, setFilterActive] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(0);

  const filtered = useMemo(() => {
    const sorted = [...savedColors].sort(
      (a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.id - a.id,
    );
    if (!filterActive) return sorted;
    const q = value.trim().toLowerCase();
    if (!q) return sorted;
    return sorted.filter(
      (c) => c.name.toLowerCase().includes(q) || c.hex.toLowerCase().includes(q),
    );
  }, [savedColors, filterActive, value]);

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

  const pickColor = (sc: SavedColorDto) => {
    if (onSelectSavedColor) {
      onSelectSavedColor(sc);
    } else {
      onChangeText(sc.name);
      onChangeHex(sc.hex);
    }
    setOpen(false);
    setFilterActive(false);
  };

  const handleTextChange = (nextText: string) => {
    onChangeText(nextText);
    const key = nextText.trim().toLowerCase();
    const matchedSaved = savedSwatches?.[key];
    if (matchedSaved && !colorHex) {
      onChangeHex(matchedSaved);
    }
    if (savedColors.length > 0) {
      setFilterActive(true);
      setHighlightIdx(0);
      setOpen(true);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open && (e.key === "ArrowDown" || e.key === "ArrowUp") && savedColors.length > 0) {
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
      pickColor(filtered[highlightIdx]);
    }
  };

  return (
    <div ref={wrapRef} className="combobox-wrap">
      <div className="color-input-combo">
        <input
          type="color"
          className="color-picker-swatch"
          aria-label={pickerAriaLabel}
          title={`Chọn màu RGB (${resolvedHex.toUpperCase()} · ${rgbText})`}
          value={resolvedHex}
          onChange={(e) => onChangeHex(e.target.value.toLowerCase())}
        />
        <input
          ref={inputRef}
          id={id}
          type="text"
          role="combobox"
          aria-expanded={open && filtered.length > 0}
          aria-controls={listboxId}
          aria-autocomplete="list"
          className="color-combo-text"
          aria-label={textAriaLabel}
          placeholder={placeholder}
          value={value}
          onChange={(e) => handleTextChange(e.target.value)}
          onKeyDown={handleKeyDown}
          required={required}
        />
        {savedColors.length > 0 ? (
          <button
            type="button"
            className="combobox-toggle-btn"
            aria-label="Mở danh sách màu đã lưu"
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
        <div id={listboxId} role="listbox" aria-label="Bảng màu đã lưu" className="combobox-popover">
          {filtered.map((sc, i) => {
            const active = value.trim().toLowerCase() === sc.name.toLowerCase();
            return (
              <button
                key={sc.id}
                type="button"
                role="option"
                aria-selected={active}
                className="combobox-option"
                data-active={active}
                data-highlighted={i === highlightIdx}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pickColor(sc)}
              >
                <span style={{ display: "flex", alignItems: "center", gap: "8px", minWidth: 0 }}>
                  <span className="color-dot" style={{ backgroundColor: sc.hex }} />
                  <span className="truncate">{sc.name}</span>
                </span>
                <span className="tabular" style={{ fontSize: "11px", color: "var(--text-tertiary)" }}>
                  {sc.hex.toUpperCase()}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
