import { Flag } from "lucide-react";
import { RISK_LABEL, type RiskLevel } from "./format";

const CHIP: Record<RiskLevel, string> = {
  "very-low": "bg-gain/15 text-gain",
  low: "bg-gain/15 text-gain",
  medium: "bg-caution/15 text-caution",
  high: "bg-danger/10 text-danger",
  "very-high": "bg-danger/10 text-danger",
};

/** A filled race-flag chip with its label inside, so risk never depends on colour alone. */
export function RiskMark({ level }: { level?: RiskLevel | null }) {
  if (!level) return null;
  return (
    <span className={`cut-chip inline-flex shrink-0 items-center gap-1 px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${CHIP[level]}`}>
      <Flag className="size-3 fill-current" aria-hidden />
      {RISK_LABEL[level]}
    </span>
  );
}
