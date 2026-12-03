import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";

export interface LiquidSelectOption<T extends string = string> {
  value: T;
  label: string;
  description?: string;
  disabled?: boolean;
}

interface LiquidSelectProps<T extends string = string> {
  id?: string;
  value: T;
  options: LiquidSelectOption<T>[];
  onChange: (value: T) => void;
  ariaLabel?: string;
  placeholder?: string;
  disabled?: boolean;
  align?: "left" | "right";
  fullWidth?: boolean;
  className?: string;
}

interface PopoverCoords {
  side: "bottom" | "top";
  top?: number;
  bottom?: number;
  left?: number;
  right?: number;
  minWidth: number;
  maxWidth: number;
  maxHeight: number;
  transformOrigin: string;
}

/**
 * Custom Apple Liquid Glass select dropdown rendered via a viewport-aware portal
 * so it matches the Mơmaid light/dark theme and never clips inside modals or toolbars.
 */
export function LiquidSelect<T extends string = string>({
  id,
  value,
  options,
  onChange,
  ariaLabel,
  placeholder,
  disabled = false,
  align = "left",
  fullWidth = false,
  className,
}: LiquidSelectProps<T>) {
  const listboxId = useId();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const [open, setOpen] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState<number>(-1);
  const [coords, setCoords] = useState<PopoverCoords | null>(null);

  const selectedIndex = useMemo(
    () => options.findIndex((opt) => opt.value === value),
    [options, value],
  );
  const selectedOption = selectedIndex >= 0 ? options[selectedIndex] : undefined;

  const findFirstEnabled = useCallback(() => {
    return options.findIndex((opt) => !opt.disabled);
  }, [options]);

  const findLastEnabled = useCallback(() => {
    for (let i = options.length - 1; i >= 0; i -= 1) {
      if (!options[i].disabled) return i;
    }
    return -1;
  }, [options]);

  const findStepEnabled = useCallback(
    (from: number, delta: 1 | -1) => {
      if (options.length === 0) return -1;
      for (let step = 1; step <= options.length; step += 1) {
        const idx = (from + delta * step + options.length) % options.length;
        if (!options[idx].disabled) return idx;
      }
      return -1;
    },
    [options],
  );

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    const side: "bottom" | "top" =
      spaceBelow < 180 && spaceAbove > spaceBelow ? "top" : "bottom";
    const maxHeight = Math.min(
      264,
      Math.max(120, (side === "bottom" ? spaceBelow : spaceAbove) - 8),
    );
    const maxWidth = Math.min(380, window.innerWidth - 16);
    const minWidth = Math.min(Math.max(rect.width, 168), maxWidth);

    const next: PopoverCoords = {
      side,
      minWidth,
      maxWidth,
      maxHeight,
      transformOrigin: `${side === "bottom" ? "top" : "bottom"} ${align}`,
    };

    if (side === "bottom") {
      next.top = rect.bottom + 5;
    } else {
      next.bottom = window.innerHeight - rect.top + 5;
    }

    if (align === "right") {
      next.right = Math.max(8, window.innerWidth - rect.right);
    } else {
      next.left = Math.max(8, Math.min(rect.left, window.innerWidth - minWidth - 8));
    }

    setCoords(next);
  }, [align]);

  const openMenu = useCallback(() => {
    if (disabled || options.length === 0) return;
    const initialIdx =
      selectedIndex >= 0 && !options[selectedIndex].disabled
        ? selectedIndex
        : findFirstEnabled();
    setHighlightIdx(initialIdx);
    updatePosition();
    setOpen(true);
  }, [disabled, options, selectedIndex, findFirstEnabled, updatePosition]);

  const closeMenu = useCallback((restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  }, []);

  const commitOption = useCallback(
    (opt: LiquidSelectOption<T>) => {
      if (opt.disabled) return;
      onChange(opt.value);
      closeMenu(true);
    },
    [onChange, closeMenu],
  );

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition, options.length]);

  useEffect(() => {
    if (!open || highlightIdx < 0) return;
    optionRefs.current[highlightIdx]?.scrollIntoView({ block: "nearest" });
  }, [open, highlightIdx]);

  useEffect(() => {
    if (!open) return;

    const handleDocMouseDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (triggerRef.current?.contains(target) || popoverRef.current?.contains(target)) {
        return;
      }
      closeMenu(false);
    };

    const handleScroll = (e: Event) => {
      const target = e.target as Node | null;
      if (target && popoverRef.current?.contains(target)) {
        return;
      }
      closeMenu(false);
    };

    const handleResize = () => {
      closeMenu(false);
    };

    const handleWindowKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closeMenu(true);
        return;
      }
      if (e.key === "Tab") {
        closeMenu(false);
        return;
      }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setHighlightIdx((prev) => {
          const base = prev >= 0 ? prev : -1;
          return findStepEnabled(base, 1);
        });
        return;
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setHighlightIdx((prev) => {
          const base = prev >= 0 ? prev : 0;
          return findStepEnabled(base, -1);
        });
        return;
      }
      if (e.key === "Home") {
        e.preventDefault();
        setHighlightIdx(findFirstEnabled());
        return;
      }
      if (e.key === "End") {
        e.preventDefault();
        setHighlightIdx(findLastEnabled());
        return;
      }
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        e.stopPropagation();
        if (highlightIdx >= 0 && options[highlightIdx] && !options[highlightIdx].disabled) {
          commitOption(options[highlightIdx]);
        }
      }
    };

    document.addEventListener("mousedown", handleDocMouseDown);
    window.addEventListener("scroll", handleScroll, true);
    window.addEventListener("resize", handleResize);
    window.addEventListener("keydown", handleWindowKeyDown, true);

    return () => {
      document.removeEventListener("mousedown", handleDocMouseDown);
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("keydown", handleWindowKeyDown, true);
    };
  }, [
    open,
    highlightIdx,
    options,
    closeMenu,
    commitOption,
    findStepEnabled,
    findFirstEnabled,
    findLastEnabled,
  ]);

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (open || disabled) return;
    if (
      e.key === "ArrowDown" ||
      e.key === "ArrowUp" ||
      e.key === "Enter" ||
      e.key === " "
    ) {
      e.preventDefault();
      openMenu();
    }
  };

  const activeOptionId =
    open && highlightIdx >= 0 && options[highlightIdx]
      ? `${listboxId}-opt-${highlightIdx}`
      : undefined;

  const triggerClass = [
    "liquid-select-trigger",
    fullWidth ? "liquid-select-trigger--full" : "",
    className ?? "",
  ]
    .filter(Boolean)
    .join(" ");

  const popoverStyle: CSSProperties | undefined = coords
    ? {
        top: coords.top,
        bottom: coords.bottom,
        left: coords.left,
        right: coords.right,
        minWidth: `${coords.minWidth}px`,
        maxWidth: `${coords.maxWidth}px`,
        maxHeight: `${coords.maxHeight}px`,
        transformOrigin: coords.transformOrigin,
      }
    : undefined;

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-label={ariaLabel}
        aria-activedescendant={activeOptionId}
        disabled={disabled}
        data-open={open ? "true" : "false"}
        className={triggerClass}
        onClick={() => (open ? closeMenu(false) : openMenu())}
        onKeyDown={handleTriggerKeyDown}
      >
        <span
          className="liquid-select-label"
          data-placeholder={!selectedOption ? "true" : "false"}
        >
          {selectedOption?.label ?? placeholder ?? ""}
        </span>
        <ChevronDown size={14} className="liquid-select-chevron" aria-hidden="true" />
      </button>

      {open && coords
        ? createPortal(
            <div
              ref={popoverRef}
              id={listboxId}
              role="listbox"
              aria-label={ariaLabel}
              className="liquid-select-popover"
              data-side={coords.side}
              style={popoverStyle}
            >
              {options.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isHighlighted = idx === highlightIdx;
                return (
                  <button
                    key={`${opt.value}-${idx}`}
                    ref={(el) => {
                      optionRefs.current[idx] = el;
                    }}
                    type="button"
                    role="option"
                    id={`${listboxId}-opt-${idx}`}
                    aria-selected={isSelected}
                    disabled={opt.disabled}
                    data-active={isSelected ? "true" : "false"}
                    data-highlighted={isHighlighted ? "true" : "false"}
                    className="liquid-select-option"
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseEnter={() => {
                      if (!opt.disabled) setHighlightIdx(idx);
                    }}
                    onClick={() => commitOption(opt)}
                  >
                    <span className="liquid-select-option-main">
                      <span className="liquid-select-option-label">{opt.label}</span>
                      {opt.description ? (
                        <span className="liquid-select-option-desc">
                          {opt.description}
                        </span>
                      ) : null}
                    </span>
                    <span className="liquid-select-check" aria-hidden="true">
                      {isSelected ? <Check size={14} strokeWidth={2.4} /> : null}
                    </span>
                  </button>
                );
              })}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
