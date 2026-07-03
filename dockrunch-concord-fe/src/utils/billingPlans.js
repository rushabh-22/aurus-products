export const MONTHS_PER_YEAR = 12;
const PREFERRED_PRICE_ENDINGS = [0, 5, 9];

export const toNumber = (value) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

export const parseDiscountPercent = (value, fallback = 0) => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(0, Math.min(100, parsed));
};

export const applyDiscount = (value, percent) => {
  const base = toNumber(value);
  const safeDiscount = parseDiscountPercent(percent, 0);
  const discountedValue = base * (1 - safeDiscount / 100);
  const roundedValue = Math.round(discountedValue);
  const tensBase = Math.floor(roundedValue / 10) * 10;
  const candidates = [
    ...PREFERRED_PRICE_ENDINGS.map((ending) => tensBase + ending),
    tensBase + 10,
  ].filter((candidate, index, collection) => candidate >= 0 && collection.indexOf(candidate) === index);

  return candidates.reduce((bestCandidate, candidate) => (
    Math.abs(candidate - roundedValue) < Math.abs(bestCandidate - roundedValue)
      ? candidate
      : bestCandidate
  ), candidates[0] ?? roundedValue);
};

export const toAnnualPrice = (monthlyValue, percent = 0) => (
  applyDiscount(toNumber(monthlyValue) * MONTHS_PER_YEAR, percent)
);

export const toMonthlyEquivalent = (value, cycle = "monthly") => {
  const normalizedValue = toNumber(value);
  if (cycle !== "annual") return Math.round(normalizedValue);
  return Math.round(normalizedValue / MONTHS_PER_YEAR);
};

export const normalizePlanName = (value = "") => (
  String(value || "").trim().replace(/\s+plan$/i, "").toLowerCase()
);

export const normalizeManagePlanConfig = (incoming = {}, fallback = {
  headerTitle: "",
  headerSubtitle: "",
  cycleDiscounts: {
    monthly: { percent: 0, label: "" },
    annual: { percent: 0, label: "" },
  },
}) => {
  const source = incoming?.managePlan
    || incoming?.manage_plan
    || incoming?.managePlanConfig
    || incoming?.manage_plan_config
    || incoming
    || {};
  const discountSource = source.cycleDiscounts || source.cycle_discounts || source.discounts || {};
  const normalizeDiscount = (raw = {}, fallbackDiscount = { percent: 0, label: "" }) => ({
    percent: parseDiscountPercent(
      raw.percent ?? raw.percentage ?? raw.value ?? raw.discount ?? raw.discount_percentage,
      toNumber(fallbackDiscount.percent)
    ),
    label: typeof raw.label === "string" && raw.label.trim()
      ? raw.label.trim()
      : fallbackDiscount.label || "",
  });

  return {
    ...fallback,
    headerTitle: typeof source.headerTitle === "string" && source.headerTitle.trim()
      ? source.headerTitle.trim()
      : typeof source.header_title === "string" && source.header_title.trim()
        ? source.header_title.trim()
        : fallback.headerTitle,
    headerSubtitle: typeof source.headerSubtitle === "string" && source.headerSubtitle.trim()
      ? source.headerSubtitle.trim()
      : typeof source.header_subtitle === "string" && source.header_subtitle.trim()
        ? source.header_subtitle.trim()
        : fallback.headerSubtitle,
    cycleDiscounts: {
      monthly: normalizeDiscount(
        discountSource.monthly || discountSource.month,
        fallback.cycleDiscounts.monthly
      ),
      annual: normalizeDiscount(
        discountSource.annual || discountSource.yearly,
        fallback.cycleDiscounts.annual
      ),
    },
  };
};

export const parseDynamicPlanFeatures = (rawFeatures) => {
  if (!rawFeatures) return [];

  if (typeof rawFeatures === "string") {
    return rawFeatures
      .split("\n")
      .map((row) => row.trim())
      .filter(Boolean)
      .map((row) => {
        const [key, ...rest] = row.split(":");
        const keyLabel = (key || "").trim();
        const rawValue = rest.join(":").trim();
        if (!rawValue) {
          return { key: keyLabel, label: keyLabel, type: "included", value: true };
        }
        const valueNumber = Number(rawValue);
        const normalizedType = Number.isFinite(valueNumber) ? "count" : "text";
        const normalizedValue = normalizedType === "count" ? valueNumber : (rawValue || "N/A");
        return { key: keyLabel, type: normalizedType, value: normalizedValue };
      })
      .filter((entry) => entry.key);
  }

  if (!Array.isArray(rawFeatures)) return [];
  return rawFeatures
    .map((feature) => {
      if (!feature) return null;
      if (typeof feature === "string") {
        const row = feature.trim();
        if (!row) return null;
        const [key, ...rest] = row.split(":");
        const keyLabel = (key || "").trim();
        const rawValue = rest.join(":").trim();
        if (!rawValue) {
          return {
            key: keyLabel,
            label: keyLabel,
            type: "included",
            value: true,
          };
        }
        const valueNumber = Number(rawValue);
        const normalizedType = Number.isFinite(valueNumber) ? "count" : "text";
        const normalizedValue = normalizedType === "count" ? valueNumber : (rawValue || "N/A");
        if (!keyLabel) return null;
        return {
          key: keyLabel,
          type: normalizedType,
          value: normalizedValue,
        };
      }

      if (typeof feature === "object") return feature;
      return null;
    })
    .filter((item) => item && (item.key || item.label));
};

export const formatDynamicFeature = (feature = {}) => {
  const rawLabel = String(feature.label || feature.key || "").trim();
  const label = feature.key === "max_loan_applications" ? "Credits / Month" : rawLabel;
  if (!label) return null;

  if (feature.type === "count") {
    return `${label}: ${toNumber(feature.value)}`;
  }

  if (feature.type === "boolean") {
    return `${label}: ${feature.value ? "Included" : "Not included"}`;
  }

  if (feature.type === "text") {
    const textValue = String(feature.value ?? "").trim();
    return `${label}: ${textValue || "N/A"}`;
  }

  if (feature.type === "included") {
    return label;
  }

  const fallbackValue = String(feature.value ?? "").trim();
  return fallbackValue ? `${label}: ${fallbackValue}` : label;
};

const formatFeatureValue = (feature = {}) => {
  const rawLabel = String(feature.label || feature.key || "").trim();
  const label = feature.key === "max_loan_applications" ? "Credits / Month" : rawLabel;
  if (!label) return null;

  if (feature.type === "boolean") {
    return `${label}: ${feature.value ? "Included" : "Not included"}`;
  }

  if (feature.type === "count") {
    return `${label}: ${Number(feature.value || 0)}`;
  }

  if (feature.type === "included") {
    return label;
  }

  const textValue = String(feature.value || "").trim();
  return textValue ? `${label}: ${textValue}` : label;
};

export const normalizePlanFeatures = (plan = {}) => {
  if (Array.isArray(plan.features) && plan.features.length > 0) {
    return plan.features.filter(Boolean);
  }

  if (Array.isArray(plan.plan_features) && plan.plan_features.length > 0) {
    return plan.plan_features.map(formatFeatureValue).filter(Boolean);
  }

  return [
    `${Number(plan.max_users || 0)} user seats`,
    `${Number(plan.max_loan_applications || 0)} credits / month`,
    `${Number(plan.max_storage_gb || 0)} GB storage`,
    `${Number(plan.api_calls_per_month || 0)} API calls / month`,
  ];
};

export const mapBackendPlanToUI = (plan = {}) => {
  const monthlyBase = toNumber(plan.monthly_price ?? plan.base_price);
  const monthlyDiscountPercent = parseDiscountPercent(
    plan.monthly_discount_percent ?? plan.monthlyDiscount ?? plan.monthly_discount,
    NaN
  );
  const annualDiscountPercent = parseDiscountPercent(
    plan.annual_discount_percent ??
      plan.annualDiscount ??
      plan.annual_discount ??
      plan.yearly_discount_percent ??
      plan.yearlyDiscount ??
      plan.yearly_discount,
    NaN
  );
  const maxUsers = toNumber(plan.max_users);
  const dynamicFeatures = parseDynamicPlanFeatures(plan.plan_features)
    .map(formatDynamicFeature)
    .filter(Boolean);

  return {
    id: plan.id,
    name: plan.name || "Unnamed Plan",
    description: plan.description || "",
    basePrice: monthlyBase,
    monthlyPrice: Number.isFinite(monthlyDiscountPercent) ? applyDiscount(monthlyBase, monthlyDiscountPercent) : monthlyBase,
    annualPrice: Number.isFinite(annualDiscountPercent) ? toAnnualPrice(monthlyBase, annualDiscountPercent) : toAnnualPrice(monthlyBase, 0),
    monthlyDiscountPercent,
    annualDiscountPercent,
    includedSeats: maxUsers,
    features: dynamicFeatures.length > 0 ? dynamicFeatures : normalizePlanFeatures(plan),
    billingCycle: plan.billing_cycle || "monthly",
    is_active: !!plan.is_active,
    is_featured: !!plan.is_featured,
    max_users: plan.max_users,
    max_loan_applications: plan.max_loan_applications,
    max_storage_gb: plan.max_storage_gb,
    api_calls_per_month: plan.api_calls_per_month,
  };
};

export const getPlanDiscountByCycle = (plan = {}, cycle, managePlanConfig) => {
  const fallbackDiscount = parseDiscountPercent(managePlanConfig?.cycleDiscounts?.[cycle]?.percent, 0);
  const monthlyDiscount = Number.isFinite(plan.monthlyDiscountPercent) ? plan.monthlyDiscountPercent : NaN;
  const annualDiscount = Number.isFinite(plan.annualDiscountPercent) ? plan.annualDiscountPercent : NaN;

  if (cycle === "annual") {
    return annualDiscount > 0 ? annualDiscount : fallbackDiscount;
  }

  return monthlyDiscount > 0 ? monthlyDiscount : fallbackDiscount;
};

export const getPlanPriceByCycle = (plan = {}, cycle, managePlanConfig) => {
  const basePrice = toNumber(plan.basePrice || plan.monthlyPrice || plan.monthly_price || plan.base_price);
  const cycleDiscount = getPlanDiscountByCycle(plan, cycle, managePlanConfig);

  if (cycle === "annual") {
    return toAnnualPrice(basePrice, cycleDiscount);
  }

  return applyDiscount(basePrice, cycleDiscount);
};
