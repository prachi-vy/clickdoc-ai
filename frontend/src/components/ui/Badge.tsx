import React from "react";

export default function Badge({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={["badge", className].filter(Boolean).join(" ")}
      style={{ borderRadius: 999, padding: "6px 10px", fontWeight: 700 }}>
      {children}
    </span>
  );
}
