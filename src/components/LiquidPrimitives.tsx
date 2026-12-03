import React from "react";

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  count?: number;
}

interface LiquidSegmentedProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: SegmentedOption<T>[];
  ariaLabel: string;
}

export function LiquidSegmented<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
}: LiquidSegmentedProps<T>) {
  return (
    <div className="liquid-segmented" role="group" aria-label={ariaLabel}>
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            className="liquid-segmented-btn"
            aria-pressed={active}
            onClick={() => onChange(opt.value)}
          >
            <span>{opt.label}</span>
            {opt.count !== undefined ? (
              <span className="tabular" style={{ opacity: 0.72, fontSize: "11px" }}>
                {opt.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

interface SpecularButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "glass" | "danger-ghost";
}

export function SpecularButton({
  variant = "glass",
  className = "",
  onPointerMove,
  children,
  ...rest
}: SpecularButtonProps) {
  const handleMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (variant === "primary") {
      const rect = e.currentTarget.getBoundingClientRect();
      e.currentTarget.style.setProperty("--mx", `${e.clientX - rect.left}px`);
      e.currentTarget.style.setProperty("--my", `${e.clientY - rect.top}px`);
    }
    onPointerMove?.(e);
  };

  const baseClass =
    variant === "primary"
      ? "btn-primary"
      : variant === "danger-ghost"
        ? "btn-danger-ghost"
        : "btn-glass";

  return (
    <button
      type="button"
      className={`${baseClass} ${className}`.trim()}
      onPointerMove={handleMove}
      {...rest}
    >
      {children}
    </button>
  );
}
