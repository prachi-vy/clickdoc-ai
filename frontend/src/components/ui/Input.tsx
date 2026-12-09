import React from "react";

interface Props extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
}

export default function Input({ label, className = "", ...rest }: Props) {
  return (
    <div style={{ marginBottom: 12 }}>
      {label && (
        <label style={{ display: "block", marginBottom: 6, fontWeight: 700 }}>{label}</label>
      )}
      <input className={["form-control", className].filter(Boolean).join(" ")} {...rest} />
    </div>
  );
}
