import React from "react";

export default function Skeleton({ width = "100%", height = 12, style = {} }: { width?: string | number; height?: number; style?: React.CSSProperties }) {
  return (
    <div
      aria-hidden
      style={{
        width,
        height,
        background: "linear-gradient(90deg,#f0f2f5, #e6e9ef, #f0f2f5)",
        borderRadius: 8,
        ...style,
      }}
    />
  );
}
