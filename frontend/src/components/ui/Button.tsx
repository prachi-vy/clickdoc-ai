import React from "react";

interface Props extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "danger";
}

export default function Button({ variant = "primary", className = "", children, ...rest }: Props) {
  const base = "btn";
  const variantClass = variant === "secondary" ? "secondary" : variant === "danger" ? "danger" : "";
  return (
    <button className={[base, variantClass, className].filter(Boolean).join(" ")} {...rest}>
      {children}
    </button>
  );
}
