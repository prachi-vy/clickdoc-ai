import type { Doctor } from "../../lib/api";

interface Props {
  doctor: Doctor;
  matchPercentage?: number;
  selected: boolean;
  onSelect: () => void;
  onQuickBook?: () => void;
}

export default function DoctorRecommendationCard({
  doctor,
  matchPercentage,
  selected,
  onSelect,
  onQuickBook,
}: Props) {
  const pct =
    typeof matchPercentage === "number" && !isNaN(matchPercentage)
      ? Math.max(0, Math.min(100, matchPercentage))
      : 65;
  const pctColor =
    pct >= 85 ? "#059669" : pct >= 70 ? "#0284c7" : pct >= 50 ? "#d97706" : "#6b7280";

  return (
    <div
      className={`doctor-card ${selected ? "selected" : ""}`}
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 6,
        textAlign: "left",
        padding: 14,
      }}
      onClick={onSelect}
      role="button"
      tabIndex={0}
    >
      <div
        style={{
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "space-between",
          gap: 10,
        }}
      >
        <div>
          <strong style={{ fontSize: 16 }}>{doctor.name}</strong>
          <div className="muted" style={{ fontSize: 13, marginTop: 2 }}>
            {doctor.specialization} · {doctor.city}
          </div>
          <div className="muted" style={{ fontSize: 12, marginTop: 2 }}>
            {doctor.experience_years} years experience · ★ {doctor.rating}
          </div>
        </div>
        <span
          title="Specialty match"
          style={{
            background: `${pctColor}14`,
            color: pctColor,
            border: `1px solid ${pctColor}55`,
            padding: "3px 8px",
            borderRadius: 999,
            fontSize: 11,
            fontWeight: 700,
            whiteSpace: "nowrap",
          }}
        >
          {pct}% match
        </span>
      </div>
      <div
        style={{
          height: 4,
          background: "#e5e7eb",
          borderRadius: 2,
          overflow: "hidden",
          marginTop: 2,
        }}
        aria-hidden
      >
        <div style={{ width: `${pct}%`, height: "100%", background: pctColor }} />
      </div>
      {onQuickBook && (
        <button
          type="button"
          className="btn"
          style={{
            marginTop: 8,
            padding: "8px 12px",
            fontSize: 13,
          }}
          onClick={(e) => {
            e.stopPropagation();
            onQuickBook();
          }}
        >
          Book now
        </button>
      )}
    </div>
  );
}
