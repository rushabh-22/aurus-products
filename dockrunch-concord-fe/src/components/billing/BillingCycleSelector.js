import { SegmentedControl } from "@mantine/core";

import styles from "@/styles/subscription.module.css";
import { parseDiscountPercent } from "@/utils/billingPlans";

const buildCycleOptionLabel = (label, discountPercent, discountLabel = "") => {
  const percent = parseDiscountPercent(discountPercent, 0);
  if (discountLabel && typeof discountLabel === "string") {
    const cleaned = discountLabel.trim();
    const normalizedLabel = label.trim().toLowerCase();
    const normalizedCleaned = cleaned.toLowerCase();
    const redundantCycleLabel = [
      normalizedLabel,
      `${normalizedLabel} billing`,
      `${normalizedLabel} cycle`,
      `${normalizedLabel} plan`,
    ].includes(normalizedCleaned);
    const neutralLabel = ["no discount", "standard", "default"].includes(normalizedCleaned);

    if (cleaned && !redundantCycleLabel && !neutralLabel) return `${label} (${cleaned})`;
  }
  if (!percent) return label;
  return `${label} (${percent}% off)`;
};

const buildCycleOptionContent = (label, discountPercent, discountLabel = "") => {
  const percent = parseDiscountPercent(discountPercent, 0);
  const renderedLabel = buildCycleOptionLabel(label, discountPercent, discountLabel);
  const hasHighlight = percent > 0;
  const subtleLabel = renderedLabel
    .replace(label, "")
    .trim()
    .replace(/^\(/, "")
    .replace(/\)$/, "");

  return (
    <div className={styles.cycleOption}>
      <span className={styles.cycleOptionLabel}>{label}</span>
      {hasHighlight ? (
        <span className={styles.cycleDiscountBadge}>{percent}% off</span>
      ) : (
        <span className={styles.cycleOptionSubtle}>{subtleLabel || "Standard"}</span>
      )}
    </div>
  );
};

const BillingCycleSelector = ({
  value,
  onChange,
  managePlanConfig,
  disabled = false,
}) => {
  const monthlyDiscount = managePlanConfig?.cycleDiscounts?.monthly?.percent || 0;
  const annualDiscount = managePlanConfig?.cycleDiscounts?.annual?.percent || 0;
  const monthlyLabel = managePlanConfig?.cycleDiscounts?.monthly?.label || "";
  const annualLabel = managePlanConfig?.cycleDiscounts?.annual?.label || "";

  return (
    <SegmentedControl
      value={value}
      onChange={onChange}
      disabled={disabled}
      data={[
        {
          label: buildCycleOptionContent("Monthly", monthlyDiscount, monthlyLabel),
          value: "monthly",
        },
        {
          label: buildCycleOptionContent("Annual", annualDiscount, annualLabel),
          value: "annual",
        },
      ]}
    />
  );
};

export default BillingCycleSelector;
