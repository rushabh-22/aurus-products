type KpiProps = {
  label: string;
  value: number;
  tone: string;
};

export function Kpi({ label, value, tone }: KpiProps) {
  return (
    <div className={`kpi ${tone}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
