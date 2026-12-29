import React from "react";

interface ToggleProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  labelOn?: string;
  labelOff?: string;
}

export const Toggle: React.FC<ToggleProps> = ({
  checked,
  onChange,
  disabled = false,
}) => {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border transition-colors duration-150 focus:outline-none disabled:opacity-45 disabled:cursor-not-allowed ${
        checked
          ? "bg-gradient-to-r from-[var(--accent)] to-[var(--accent-2)] border-transparent"
          : "bg-[var(--bg-surface-2)] border-[var(--border-strong)]"
      }`}
    >
      <span
        className={`pointer-events-none inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow transition-transform duration-150 mt-[2px] ${
          checked ? "translate-x-[21px]" : "translate-x-[2px]"
        }`}
      />
    </button>
  );
};
