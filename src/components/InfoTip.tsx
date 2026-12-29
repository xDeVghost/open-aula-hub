import React from "react";
import { HelpCircle } from "lucide-react";

interface InfoTipProps {
  text: string;
}

export const InfoTip: React.FC<InfoTipProps> = ({ text }) => {
  return (
    <span className="group relative inline-flex items-center align-middle ml-1.5 cursor-help">
      <HelpCircle className="w-3.5 h-3.5 text-[var(--text-muted)] group-hover:text-[var(--accent)] transition-colors" />
      <span
        className="pointer-events-none opacity-0 group-hover:opacity-100 transition-opacity duration-150
                   absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-64 px-3 py-2 rounded-lg
                   bg-[var(--bg-surface-2)] border border-[var(--border-strong)] shadow-xl
                   text-xs font-normal leading-relaxed text-[var(--text-primary)] z-50 text-left whitespace-normal"
      >
        {text}
      </span>
    </span>
  );
};
