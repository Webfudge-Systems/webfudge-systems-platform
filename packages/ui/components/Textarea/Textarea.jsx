import React from "react";

export function Textarea({
  label,
  error,
  helperText,
  className = "",
  required = false,
  disabled = false,
  rows = 3,
  resize = "vertical",
  ...props
}) {
  const resizeClasses = {
    none: "resize-none",
    vertical: "resize-y",
    horizontal: "resize-x",
    both: "resize",
  };

  const baseClasses = `
    w-full px-3.5 py-2.5 text-sm text-ink placeholder-ink-3 bg-white
    border border-line rounded-ctl 
    focus:outline-none focus:ring-2 focus:ring-accent/25 focus:border-accent/60
    disabled:bg-canvas disabled:text-ink-3 disabled:cursor-not-allowed
    transition-colors duration-200
    ${resizeClasses[resize]}
    ${error ? "border-rose-ink/40 focus:ring-rose-ink/20 focus:border-rose-ink/50" : ""}
    ${className}
  `;

  return (
    <div className="w-full">
      {label && (
        <label className="block text-xs font-medium text-ink-2 mb-1.5">
          {label}
          {required && <span className="text-rose-ink ml-1">*</span>}
        </label>
      )}

      <textarea
        className={baseClasses}
        rows={rows}
        disabled={disabled}
        {...props}
      />

      {error && <p className="mt-1 text-xs text-rose-ink">{error}</p>}

      {helperText && !error && (
        <p className="mt-1 text-xs text-ink-3">{helperText}</p>
      )}
    </div>
  );
}

export default Textarea;
