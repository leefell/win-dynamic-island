import type { ButtonHTMLAttributes, ReactNode } from "react";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  children: ReactNode;
  emphasis?: boolean;
  glassClassName?: string;
};

export function GlassButton({
  children,
  className = "",
  emphasis = false,
  glassClassName = "",
  ...props
}: Props) {
  return (
    <span
      className={`glass-button liquid-glass ${glassClassName} ${emphasis ? "glass-emphasis" : ""}`}
    >
      <span className="liquid-glass__content">
        <button {...props} className={className}>
          {children}
        </button>
      </span>
    </span>
  );
}
