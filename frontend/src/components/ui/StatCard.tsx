import React from "react";

export default function StatCard({ title, value, icon }: { title: string; value: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <div className="card" style={{ display: "flex", alignItems: "center", gap: 12 }}>
      <div style={{ width: 56, height: 56, borderRadius: 12, background: "#f0f7fb", display: "grid", placeItems: "center" }}>{icon}</div>
      <div>
        <div style={{ fontSize: 14, color: "var(--color-muted)", fontWeight: 700 }}>{title}</div>
        <div style={{ fontSize: 20, fontWeight: 800 }}>{value}</div>
      </div>
    </div>
  );
}
