import type { TriageTier } from "../../lib/api";

const TIER_STYLES: Record<
  TriageTier,
  { bg: string; fg: string; border: string; icon: string; label: string }
> = {
  Emergency: {
    bg: "#fee2e2",
    fg: "#991b1b",
    border: "#ef4444",
    icon: "🚨",
    label: "EMERGENCY",
  },
  Urgent: {
    bg: "#ffedd5",
    fg: "#9a3412",
    border: "#f97316",
    icon: "⚠️",
    label: "URGENT",
  },
  Routine: {
    bg: "#dbeafe",
    fg: "#1e40af",
    border: "#3b82f6",
    icon: "ℹ️",
    label: "ROUTINE",
  },
  "Follow-up": {
    bg: "#f3f4f6",
    fg: "#374151",
    border: "#6b7280",
    icon: "📋",
    label: "FOLLOW-UP",
  },
};

interface Props {
  tier?: TriageTier | null;
  size?: "sm" | "md";
}

export default function TriageBadge({ tier, size = "md" }: Props) {
  if (!tier || !TIER_STYLES[tier]) return null;
  const s = TIER_STYLES[tier];
  const padding = size === "sm" ? "4px 8px" : "6px 12px";
  const fontSize = size === "sm" ? "11px" : "13px";
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        padding,
        fontSize,
        fontWeight: 700,
        letterSpacing: "0.03em",
        color: s.fg,
        background: s.bg,
        border: `1px solid ${s.border}`,
        borderRadius: 999,
        textTransform: "uppercase",
        lineHeight: 1.1,
      }}
      role="status"
      aria-label={`Triage: ${tier}`}
    >
      <span aria-hidden>{s.icon}</span>
      {s.label}
    </span>
  );
}
