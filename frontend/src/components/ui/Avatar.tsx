import React from "react";

export default function Avatar({ name, size = 40 }: { name?: string; size?: number }) {
  const initials = (name || "?")
    .split(" ")
    .map((s) => s[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  return (
    <div
      aria-hidden
      style={{
        width: size,
        height: size,
        borderRadius: "50%",
        background: "linear-gradient(135deg,var(--brand-500),var(--accent-500))",
        color: "white",
        display: "inline-grid",
        placeItems: "center",
        fontWeight: 700,
      }}
    >
      {initials}
    </div>
  );
}
