import type { ReactNode } from "react";

type StatusPillProps = {
  tone: string;
  children: ReactNode;
};

export function StatusPill({ tone, children }: StatusPillProps) {
  return <span className={`status-pill ${tone}`}>{children}</span>;
}
