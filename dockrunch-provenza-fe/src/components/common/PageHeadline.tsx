import type { ReactNode } from "react";

type PageHeadlineProps = {
  eyebrow: string;
  title: string;
  subtitle: string;
  action?: ReactNode;
};

export function PageHeadline({ eyebrow, title, subtitle, action }: PageHeadlineProps) {
  return (
    <div className="page-headline">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
      {action}
    </div>
  );
}
