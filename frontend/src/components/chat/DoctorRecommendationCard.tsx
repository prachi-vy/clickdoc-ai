import type { Doctor } from "../../lib/api";

interface Props {
  doctor: Doctor;
  matchPercentage?: number;
  selected: boolean;
  onSelect: () => void;
}

export default function DoctorRecommendationCard({
  doctor,
  matchPercentage,
  selected,
  onSelect,
}: Props) {
  const hasMatchPercentage =
    typeof matchPercentage === "number" && !isNaN(matchPercentage);
  const percentage = hasMatchPercentage
    ? Math.max(0, Math.min(100, matchPercentage))
    : 0;
  const percentageColor =
    percentage >= 85
      ? "#059669"
      : percentage >= 70
        ? "#0284c7"
        : percentage >= 50
          ? "#d97706"
          : "#6b7280";

  return (
    <button
      type="button"
      className={`doctor-card ${selected ? "selected" : ""}`}
      style={{
        width: "100%",
        font: "inherit",
        display: "flex",
        flexDirection: "column",
        gap: 6,
        textAlign: "left",
        padding: 14,
      }}
      onClick={onSelect}
      aria-pressed={selected}
    >
      <div className="doctor-card-details">
        <strong style={{ fontSize: 16 }}>{doctor.name}</strong>
        <span className="muted" style={{ fontSize: 13, marginTop: 2 }}>
          {doctor.specialization} · {doctor.city}
        </span>
        <span className="muted" style={{ fontSize: 12, marginTop: 2 }}>
          {doctor.experience_years} years experience · ★ {doctor.rating}
        </span>
        <span className="doctor-card-action">
          {selected ? "Doctor selected" : "Select to choose a time"}
        </span>
      </div>
      {hasMatchPercentage && (
        <span
          title="Specialty match"
          style={{
            background: `${percentageColor}14`,
            color: percentageColor,
            border: `1px solid ${percentageColor}55`,
            padding: "3px 8px",
            borderRadius: 999,
            fontSize: 11,
            fontWeight: 700,
            whiteSpace: "nowrap",
          }}
        >
          {percentage}% match
        </span>
      )}
    </button>
  );
}
