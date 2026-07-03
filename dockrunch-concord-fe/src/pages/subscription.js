import { useEffect, useMemo, useState } from "react";
import BillingCycleSelector from "@/components/billing/BillingCycleSelector";
import PlanSelectionGrid from "@/components/billing/PlanSelectionGrid";
import Layout from "@/components/layout/Layout";
import { useAuth } from "@/context/AuthContext";
import styles from "@/styles/subscription.module.css";
import { API, PricingAPI } from "@/utils/API";
import {
  formatDynamicFeature,
  getPlanDiscountByCycle,
  getPlanPriceByCycle,
  mapBackendPlanToUI,
  normalizeManagePlanConfig,
  normalizePlanName,
  toMonthlyEquivalent,
  toNumber,
} from "@/utils/billingPlans";
import { formatPacificDateOrDateOnly } from "@/utils/dates";
import { toast } from "react-toastify";
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Card,
  Divider,
  Grid,
  Group,
  Modal,
  NumberFormatter,
  Paper,
  Progress,
  SimpleGrid,
  Stack,
  Table,
  Tabs,
  Text,
  TextInput,
  Textarea,
  ThemeIcon,
  Title,
  Tooltip,
} from "@mantine/core";
import {
  AlertTriangle,
  Building2,
  CalendarClock,
  Check,
  CreditCard,
  Download,
  Eye,
  FileText,
  Mail,
  ReceiptText,
  Settings2,
  Sparkles,
  Wallet,
} from "lucide-react";

const PLAN_ENDPOINTS = [
  "/api/billing/plans/active/",
  "/pricing/api/plans/active/",
  "/pricing/plans/active/",
  "/api/plans/active/",
  "/plans/active/",
];
const SUBSCRIPTION_BILLING_ENDPOINTS = [
];
const MAX_TIMEOUT_MS = 2147483647;
const REFRESH_BUFFER_MS = 1000;
const LIVE_PRICING_REFRESH_MS = 15000;
const PRICING_PRODUCT_SLUG =
  String(process.env.NEXT_PUBLIC_PRODUCT_SLUG || "loan").trim().toLowerCase() === "concord"
    ? "loan"
    : String(process.env.NEXT_PUBLIC_PRODUCT_SLUG || "loan").trim().toLowerCase();

const FALLBACK_DATA = {
  metrics: {
    currentPlan: "Professional",
    monthlyCost: 3247,
    monthlyChange: 748,
    nextBilling: "Mar 15, 2026",
    licensedUsers: 28,
    userDelta: 3,
    usageStatus: "Over Limit",
    usageOverage: 247,
    paymentStatus: "Current",
  },
  plan: {
    name: "Professional Plan",
    upgradedOn: "Dec 15, 2025",
    billingCycle: "Monthly",
    period: "Feb 15, 2026 - Mar 15, 2026",
    autoRenewal: true,
    features: [
      "28 User Licenses",
      "Advanced AI Processing",
      "Priority Support (24/7)",
      "Custom Integrations",
      "Advanced Analytics & Reporting",
      "White-label Options",
    ],
    overageRates: [
      { label: "Additional Documents", value: "$1.00 each" },
      { label: "Extra Storage", value: "$5.00 per GB" },
      { label: "Additional API Calls", value: "$0.01 per 100" },
    ],
  },
  usage: {
    credits: {
      label: "Document Credits This Month",
      used: 5247,
      limit: 5000,
      usedDisplay: "5,247",
      limitDisplay: "5,000",
      extraText: "247 credits over limit",
      tone: "red",
    },
    storage: {
      label: "Storage Used",
      used: 8.7,
      limit: 10,
      usedDisplay: "8.70 GB",
      limitDisplay: "10 GB",
      extraText: "Near usage cap",
      tone: "blue",
    },
    api: {
      label: "API Calls",
      used: 47230,
      limit: 50000,
      usedDisplay: "47,230",
      limitDisplay: "50,000",
      extraText: "Healthy buffer remaining",
      tone: "green",
    },
  },
  billingSummary: [
    { label: "Base Plan", value: 3000 },
    { label: "Overage Charges", value: 247 },
    { label: "Tax", value: 0 },
    { label: "Total Due", value: 3247, total: true },
  ],
  billingAddress: {
    company: "The Tark Inc.",
    attention: "Finance Team",
    line1: "2250 Mission College Blvd",
    line2: "Suite 400",
    city: "Santa Clara",
    state: "CA",
    zip: "95054",
    country: "United States",
    email: "billing@thetark.com",
  },
  invoices: [
    {
      id: "INV-2026-001",
      period: "Feb 15 - Mar 15, 2026",
      issuedOn: "Mar 15, 2026",
      amount: 3247,
      status: "Paid",
      dueOn: "Mar 15, 2026",
    },
    {
      id: "INV-2026-000",
      period: "Jan 15 - Feb 15, 2026",
      issuedOn: "Feb 15, 2026",
      amount: 2999,
      status: "Paid",
      dueOn: "Feb 15, 2026",
    },
    {
      id: "INV-2025-012",
      period: "Dec 15, 2025 - Jan 15, 2026",
      issuedOn: "Jan 15, 2026",
      amount: 2999,
      status: "Paid",
      dueOn: "Jan 15, 2026",
    },
  ],
  paymentMethods: [
    {
      id: "pm_visa_4242",
      brand: "Visa",
      last4: "4242",
      expiry: "09/28",
      holder: "DoKrunch Client Admin",
      isPrimary: true,
      type: "credit",
      nickname: "Corporate Ops",
    },
    {
      id: "pm_mc_1638",
      brand: "Mastercard",
      last4: "1638",
      expiry: "02/27",
      holder: "Finance Team",
      isPrimary: false,
      type: "credit",
      nickname: "Backup Card",
    },
    {
      id: "pm_ach_9012",
      brand: "Bank Account",
      last4: "9012",
      expiry: "N/A",
      holder: "The Tark Inc.",
      isPrimary: false,
      type: "ach",
      nickname: "ACH Payroll",
    },
  ],
  lineItems: [
    { item: "Professional Plan", qty: 1, rate: 3000, amount: 3000 },
    { item: "Document Overage", qty: 247, rate: 1, amount: 247 },
  ],
  managePlan: {
    headerTitle: "",
    headerSubtitle: "",
    cycleDiscounts: {
      monthly: {
        percent: 0,
        label: "No discount",
      },
      annual: {
        percent: 20,
        label: "Save 20% on annual billing",
      },
    },
  },
  availablePlans: [
    {
      id: "starter",
      name: "Starter",
      description: "For small teams starting document automation",
      monthlyPrice: 1499,
      annualPrice: 14390.4,
      includedSeats: 12,
    },
    {
      id: "professional",
      name: "Professional",
      description: "Balanced plan for growing mortgage teams",
      monthlyPrice: 3000,
      annualPrice: 28800,
      includedSeats: 28,
    },
    {
      id: "enterprise",
      name: "Enterprise",
      description: "Full control with advanced governance and support",
      monthlyPrice: 4900,
      annualPrice: 47040,
      includedSeats: 45,
    },
  ],
};

const mergeData = (base, incoming) => {
  if (!incoming || typeof incoming !== "object") return base;
  const normalizedManagePlan = normalizeManagePlanConfig(
    incoming?.managePlan || incoming?.manage_plan || incoming?.managePlanConfig || incoming?.manage_plan_config,
    base.managePlan || FALLBACK_DATA.managePlan
  );

  return {
    ...base,
    ...incoming,
    metrics: { ...base.metrics, ...(incoming.metrics || {}) },
    plan: { ...base.plan, ...(incoming.plan || {}) },
    usage: { ...base.usage, ...(incoming.usage || {}) },
    billingAddress: { ...base.billingAddress, ...(incoming.billingAddress || {}) },
    billingSummary:
      Array.isArray(incoming.billingSummary) && incoming.billingSummary.length > 0
        ? incoming.billingSummary
        : base.billingSummary,
    invoices:
      Array.isArray(incoming.invoices) && incoming.invoices.length > 0
        ? incoming.invoices
        : base.invoices,
    paymentMethods:
      Array.isArray(incoming.paymentMethods) && incoming.paymentMethods.length > 0
        ? incoming.paymentMethods
        : base.paymentMethods,
    lineItems:
      Array.isArray(incoming.lineItems) && incoming.lineItems.length > 0
        ? incoming.lineItems
        : base.lineItems,
    availablePlans:
      Array.isArray(incoming.availablePlans) && incoming.availablePlans.length > 0
        ? incoming.availablePlans
        : base.availablePlans,
    managePlan: normalizedManagePlan,
  };
};

const normalizePlansResponse = (payload) => {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.results)) return payload.results;
  return [];
};

const getRefreshDelay = (nextChangeAt) => {
  if (!nextChangeAt) return null;
  const target = new Date(nextChangeAt).getTime();
  if (!Number.isFinite(target)) return null;
  return target - Date.now() + REFRESH_BUFFER_MS;
};

const buildPricingRequestParams = (cacheBuster) => ({
  _ts: cacheBuster,
  product_slug: PRICING_PRODUCT_SLUG,
});

const fetchBackendPlans = async (cacheBuster = Date.now()) => {
  for (const endpoint of PLAN_ENDPOINTS) {
    try {
      const res = await PricingAPI.get(endpoint, {
        params: buildPricingRequestParams(cacheBuster),
      });
      const plans = normalizePlansResponse(res?.data);
      if (Array.isArray(plans)) {
        return plans;
      }
    } catch (_error) {
      // Try next endpoint
    }
  }
  return [];
};

const fetchSubscriptionBilling = async (cacheBuster = Date.now()) => {
  for (const endpoint of SUBSCRIPTION_BILLING_ENDPOINTS) {
    try {
      const res = await API.get(endpoint, {
        params: buildPricingRequestParams(cacheBuster),
      });
      if (res?.data && typeof res.data === "object") {
        return res.data;
      }
    } catch (_error) {
      // Try next endpoint
    }
  }
  return null;
};

const currency = (value) => (
  <NumberFormatter value={Math.round(Number(value) || 0)} thousandSeparator prefix="$" decimalScale={0} />
);

const formatCurrencyText = (value) => (
  `$${Math.round(Number(value) || 0).toLocaleString("en-US")}`
);

const formatDateLabel = (value) => {
  return formatPacificDateOrDateOnly(value, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
};

const buildBillingPeriodLabel = (startDate, nextDate) => {
  const formattedStart = formatDateLabel(startDate);
  const formattedNext = formatDateLabel(nextDate);

  if (formattedStart && formattedNext) {
    return `${formattedStart} - ${formattedNext}`;
  }
  if (formattedStart) {
    return `Started on ${formattedStart}`;
  }
  return "Starts after verification";
};

const percent = (used, limit) => {
  const safeLimit = Number(limit) || 0;
  if (!safeLimit) return 0;
  const raw = (Number(used) / safeLimit) * 100;
  return Math.max(0, Math.min(100, Math.round(raw)));
};

const statusColor = (status) => {
  const normalized = String(status || "").toLowerCase();
  if (normalized.includes("paid") || normalized.includes("current")) return "green";
  if (normalized.includes("due") || normalized.includes("pending")) return "blue";
  return "gray";
};

const SubscriptionPage = () => {
  const { user, applyOnboardingPlan } = useAuth();
  const [data, setData] = useState(FALLBACK_DATA);
  const [loading, setLoading] = useState(true);
  const [backendPlansLoading, setBackendPlansLoading] = useState(true);
  const [backendPlans, setBackendPlans] = useState([]);
  const [activeTab, setActiveTab] = useState("subscription");
  const [managePlanOpen, setManagePlanOpen] = useState(false);
  const [planModalMode, setPlanModalMode] = useState("manage");
  const [selectedPlan, setSelectedPlan] = useState(FALLBACK_DATA.availablePlans[1]?.id || "professional");
  const [billingCycle, setBillingCycle] = useState("monthly");
  const [nextPricingChangeAt, setNextPricingChangeAt] = useState(null);
  const [pricingRefreshToken, setPricingRefreshToken] = useState(0);
  const [planSaving, setPlanSaving] = useState(false);
  const [planSaveError, setPlanSaveError] = useState("");
  const [customPlanRequest, setCustomPlanRequest] = useState({
    contactName: "",
    contactEmail: "",
    companyName: "",
    requirements: "",
  });

  useEffect(() => {
    if (typeof window === "undefined") return undefined;

    const refreshPricing = () => {
      setPricingRefreshToken((current) => current + 1);
    };
    const handleVisibilityChange = () => {
      if (!document.hidden) refreshPricing();
    };

    const intervalId = window.setInterval(refreshPricing, LIVE_PRICING_REFRESH_MS);
    window.addEventListener("focus", refreshPricing);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", refreshPricing);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      try {
        const billingData = await fetchSubscriptionBilling(Date.now());
        if (mounted && billingData) {
          setData((prev) => mergeData(prev, billingData));
          setNextPricingChangeAt(billingData?.nextChangeAt || null);
        } else if (mounted) {
          setNextPricingChangeAt(null);
        }
      } catch (error) {
        if (mounted) {
          setData((prev) => mergeData(FALLBACK_DATA, prev));
          setNextPricingChangeAt(null);
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };

    load();
    return () => {
      mounted = false;
    };
  }, [pricingRefreshToken]);

  useEffect(() => {
    const subscriptionContext = user?.subscription_context;
    if (!subscriptionContext) return;

    const snapshot = subscriptionContext.config_snapshot || {};
    const featureRows = Array.isArray(snapshot.featureRows)
      ? snapshot.featureRows
        .map((feature) => formatDynamicFeature(feature))
        .filter(Boolean)
      : [];
    const normalizedCycle = String(subscriptionContext.billing_cycle || "monthly");
    const titleCycle = normalizedCycle === "yearly"
      ? "Annual"
      : normalizedCycle.charAt(0).toUpperCase() + normalizedCycle.slice(1);
    const isBillingPendingVerification = subscriptionContext.billing_status === "pending_verification";
    const nextBillingLabel = isBillingPendingVerification
      ? "Starts after verification"
      : formatDateLabel(subscriptionContext.next_billing_date) || "Pending";
    const upgradedOnLabel = formatDateLabel(subscriptionContext.applied_at) || "Pending";
    const periodLabel = isBillingPendingVerification
      ? "Billing starts once verification is approved."
      : buildBillingPeriodLabel(
        subscriptionContext.billing_start_date,
        subscriptionContext.next_billing_date
      );
    const usageMetrics = subscriptionContext.usage_metrics || {};
    const usage = subscriptionContext.usage || null;

    setData((prev) => mergeData(prev, {
      metrics: {
        ...prev.metrics,
        currentPlan: subscriptionContext.plan_name,
        monthlyCost: toNumber(
          subscriptionContext.monthly_equivalent_price ?? subscriptionContext.base_price
        ) || prev.metrics.monthlyCost,
        licensedUsers: snapshot?.limits?.max_users || usageMetrics?.licensedUsers || prev.metrics.licensedUsers,
        nextBilling: nextBillingLabel,
        usageStatus: usageMetrics?.usageStatus || prev.metrics.usageStatus,
        usageOverage: usageMetrics?.usageOverage ?? 0,
        paymentStatus: isBillingPendingVerification ? "Pending Verification" : "Current",
      },
      plan: {
        ...prev.plan,
        name: `${subscriptionContext.plan_name} Plan`,
        billingCycle: titleCycle,
        upgradedOn: upgradedOnLabel,
        period: periodLabel,
        features: featureRows.length > 0 ? featureRows : prev.plan.features,
      },
      billingAddress: {
        ...prev.billingAddress,
        company: user?.company_name || prev.billingAddress.company,
        email: subscriptionContext.customer_email || user?.email || prev.billingAddress.email,
      },
      usage: usage || prev.usage,
    }));

    if (normalizedCycle === "yearly") {
      setBillingCycle("annual");
    } else if (normalizedCycle === "monthly") {
      setBillingCycle("monthly");
    }
  }, [user]);

  useEffect(() => {
    if (!user) return;

    setCustomPlanRequest((prev) => ({
      contactName: prev.contactName || `${user?.first_name || ""} ${user?.last_name || ""}`.trim(),
      contactEmail: prev.contactEmail || user?.email || "",
      companyName: prev.companyName || user?.company_name || "",
      requirements: prev.requirements,
    }));
  }, [user]);

  useEffect(() => {
    let mounted = true;
    const loadPlans = async () => {
      setBackendPlansLoading(true);
      try {
        const plans = await fetchBackendPlans(Date.now());
        if (!mounted) return;

        const normalizedPlans = Array.isArray(plans) ? plans.map(mapBackendPlanToUI) : [];
        setBackendPlans(normalizedPlans);

        if (normalizedPlans.length > 0) {
          setSelectedPlan((current) =>
            normalizedPlans.some((plan) => plan.id === current) ? current : normalizedPlans[0].id
          );
        }
      } catch (error) {
        if (!mounted) return;
        setBackendPlans([]);
      } finally {
        if (mounted) {
          setBackendPlansLoading(false);
        }
      }
    };

    loadPlans();
    return () => {
      mounted = false;
    };
  }, [pricingRefreshToken]);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const delay = getRefreshDelay(nextPricingChangeAt);
    if (delay == null) return undefined;

    let timeoutId = null;

    const schedule = () => {
      const remaining = getRefreshDelay(nextPricingChangeAt);
      if (remaining == null) return;
      if (remaining <= 0) {
        setPricingRefreshToken((current) => current + 1);
        return;
      }

      timeoutId = window.setTimeout(() => {
        schedule();
      }, Math.min(remaining, MAX_TIMEOUT_MS));
    };

    schedule();

    return () => {
      if (timeoutId) window.clearTimeout(timeoutId);
    };
  }, [nextPricingChangeAt]);

  const effectivePlans = useMemo(() => {
    if (Array.isArray(backendPlans) && backendPlans.length > 0) {
      return backendPlans;
    }
    return [];
  }, [backendPlans]);

  const availablePlanOptions = useMemo(
    () => (effectivePlans.length > 0 ? effectivePlans : FALLBACK_DATA.availablePlans),
    [effectivePlans]
  );

  const sortedAvailablePlans = useMemo(
    () => [...availablePlanOptions].sort(
      (a, b) => toNumber(a.basePrice || a.monthlyPrice || a.monthly_price)
        - toNumber(b.basePrice || b.monthlyPrice || b.monthly_price)
    ),
    [availablePlanOptions]
  );

  const usageList = useMemo(() => {
    const source = data?.usage || FALLBACK_DATA.usage;
    return Object.values(source).filter(Boolean);
  }, [data]);

  const managePlanConfig = useMemo(() => normalizeManagePlanConfig(data || {}), [data]);

  const paymentMethods = useMemo(
    () => (Array.isArray(data.paymentMethods) ? data.paymentMethods : FALLBACK_DATA.paymentMethods),
    [data.paymentMethods]
  );

  const primaryPaymentMethod = useMemo(
    () => paymentMethods.find((method) => method.isPrimary) || paymentMethods[0],
    [paymentMethods]
  );

  const currentPlanName = useMemo(
    () => normalizePlanName(data?.metrics?.currentPlan || data?.plan?.name),
    [data?.metrics?.currentPlan, data?.plan?.name]
  );

  const selectedPlanData = useMemo(
    () => availablePlanOptions.find((plan) => plan.id === selectedPlan) || availablePlanOptions[0],
    [availablePlanOptions, selectedPlan]
  );

  const currentPlanData = useMemo(() => {
    if (!currentPlanName || sortedAvailablePlans.length === 0) return null;
    return sortedAvailablePlans.find((plan) => normalizePlanName(plan.name) === currentPlanName) || null;
  }, [currentPlanName, sortedAvailablePlans]);
  const currentPlanFeatures = useMemo(() => {
    if (Array.isArray(currentPlanData?.features) && currentPlanData.features.length > 0) {
      return currentPlanData.features;
    }
    return Array.isArray(data.plan.features) ? data.plan.features : FALLBACK_DATA.plan.features;
  }, [currentPlanData?.features, data.plan.features]);

  const upgradeBaselinePlan = currentPlanData || selectedPlanData || null;

  const premiumPlanOptions = useMemo(() => {
    if (sortedAvailablePlans.length === 0) return [];
    if (!upgradeBaselinePlan) return sortedAvailablePlans.slice(1);

    const currentPlanPrice = toNumber(
      upgradeBaselinePlan.basePrice || upgradeBaselinePlan.monthlyPrice || upgradeBaselinePlan.monthly_price
    );

    const higherTierPlans = sortedAvailablePlans.filter((plan) => (
      plan.id !== upgradeBaselinePlan.id
      && toNumber(plan.basePrice || plan.monthlyPrice || plan.monthly_price) > currentPlanPrice
    ));

    return higherTierPlans;
  }, [upgradeBaselinePlan, sortedAvailablePlans]);

  const nextUpgradePlan = premiumPlanOptions?.[0] || null;
  const highestPublishedPlan = sortedAvailablePlans[sortedAvailablePlans.length - 1] || null;
  const canRequestCustomPlan = Boolean(
    upgradeBaselinePlan
    && highestPublishedPlan?.id
    && upgradeBaselinePlan.id === highestPublishedPlan.id
    && premiumPlanOptions.length === 0
  );
  const planActionLabel = canRequestCustomPlan ? "Request Custom Plan" : "Upgrade Plan";

  const visiblePlanOptions = useMemo(() => {
    if (planModalMode === "upgrade") {
      return Array.isArray(premiumPlanOptions) ? premiumPlanOptions : [];
    }
    if (planModalMode === "custom") {
      return [];
    }
    return availablePlanOptions;
  }, [planModalMode, premiumPlanOptions, availablePlanOptions]);

  const visiblePlanCardModels = useMemo(
    () => visiblePlanOptions.map((plan) => {
      const shownPrice = getPlanPriceByCycle(plan, billingCycle, managePlanConfig);
      const cycleDiscountPercent = getPlanDiscountByCycle(plan, billingCycle, managePlanConfig);
      const annualMonthlyEquivalent = billingCycle === "annual"
        ? toMonthlyEquivalent(shownPrice, "annual")
        : 0;

      return {
        id: plan.id,
        name: plan.name,
        description: plan.description,
        isFeatured: plan.is_featured,
        price: shownPrice,
        priceUnit: billingCycle === "annual" ? "yr" : "mo",
        priceHint: billingCycle === "annual" ? "Billed once per year" : "Billed every month",
        discountPercent: billingCycle === "annual" ? cycleDiscountPercent : 0,
        discountText: billingCycle === "annual" && cycleDiscountPercent > 0
          ? `Annual discount applied: ${cycleDiscountPercent}% off`
          : "",
        monthlyEquivalentText: billingCycle === "annual"
          ? `${formatCurrencyText(annualMonthlyEquivalent)} / mo billed annually`
          : "",
        includedSeatsLabel: `Includes ${plan.includedSeats} seats`,
        features: Array.isArray(plan.features) ? plan.features : [],
      };
    }),
    [billingCycle, managePlanConfig, visiblePlanOptions]
  );

  const projectedChargeTotal = useMemo(() => {
    if (!selectedPlanData) return 0;
    const base = getPlanPriceByCycle(selectedPlanData, billingCycle, managePlanConfig);
    return base;
  }, [selectedPlanData, billingCycle, managePlanConfig]);

  const projectedMonthlyEquivalent = useMemo(
    () => toMonthlyEquivalent(projectedChargeTotal, billingCycle),
    [projectedChargeTotal, billingCycle]
  );

  const selectedCycleLabel = billingCycle === "annual" ? "Annual" : "Monthly";
  const planModalTitle = planModalMode === "upgrade"
    ? "Upgrade Plan"
    : planModalMode === "custom"
      ? "Request Custom Plan"
      : "Manage Plan";
  const subscriptionContext = user?.subscription_context || null;
  const billingPendingVerification = subscriptionContext?.billing_status === "pending_verification";
  const billingStartLabel = billingPendingVerification
    ? "Starts after verification"
    : formatDateLabel(subscriptionContext?.billing_start_date) || "Pending";
  const nextBillingDateLabel = billingPendingVerification
    ? "Starts after verification"
    : formatDateLabel(subscriptionContext?.next_billing_date) || data.metrics.nextBilling;
  const customPlanMailtoHref = useMemo(() => {
    const subjectTarget = customPlanRequest.companyName || user?.company_name || user?.email || "DoKrunch account";
    const bodyLines = [
      "Hello Support,",
      "",
      "I need a custom plan quote.",
      "",
      `Current plan: ${currentPlanData?.name || data.metrics.currentPlan || "N/A"}`,
      `Preferred billing cycle: ${selectedCycleLabel}`,
      `Company: ${customPlanRequest.companyName || "N/A"}`,
      `Contact name: ${customPlanRequest.contactName || "N/A"}`,
      `Contact email: ${customPlanRequest.contactEmail || "N/A"}`,
      "",
      "Requirements:",
      customPlanRequest.requirements || "Please share custom pricing options.",
    ];
    const params = new URLSearchParams({
      subject: `Custom plan request - ${subjectTarget}`,
      body: bodyLines.join("\n"),
    });

    return `mailto:support@dokrunch.com?${params.toString()}`;
  }, [
    currentPlanData?.name,
    customPlanRequest.companyName,
    customPlanRequest.contactEmail,
    customPlanRequest.contactName,
    customPlanRequest.requirements,
    data.metrics.currentPlan,
    selectedCycleLabel,
    user?.company_name,
    user?.email,
  ]);

  const handleOpenManagePlan = () => {
    setPlanModalMode("manage");
    setPlanSaveError("");
    if (currentPlanData?.id) {
      setSelectedPlan(currentPlanData.id);
    }
    setManagePlanOpen(true);
  };

  const handleOpenCustomPlan = () => {
    setPlanModalMode("custom");
    setPlanSaveError("");
    setManagePlanOpen(true);
  };

  const handleUpgradeToNextPlan = () => {
    if (!nextUpgradePlan) {
      if (canRequestCustomPlan) {
        handleOpenCustomPlan();
      }
      return;
    }
    setPlanModalMode("upgrade");
    setPlanSaveError("");
    setSelectedPlan(nextUpgradePlan.id);
    setManagePlanOpen(true);
  };

  const handleCloseManagePlan = () => {
    setManagePlanOpen(false);
    setPlanModalMode("manage");
    setPlanSaveError("");
  };

  const handleCustomPlanRequestChange = (field, value) => {
    setCustomPlanRequest((prev) => ({
      ...prev,
      [field]: value,
    }));
    if (planSaveError) {
      setPlanSaveError("");
    }
  };

  const handleContactSupport = () => {
    if (!customPlanRequest.contactName.trim() || !customPlanRequest.contactEmail.trim() || !customPlanRequest.requirements.trim()) {
      setPlanSaveError("Enter contact name, contact email, and requirements before contacting support.");
      return;
    }

    setPlanSaveError("");

    if (typeof window !== "undefined") {
      window.location.href = customPlanMailtoHref;
    }
  };

  const handleSetPrimary = (id) => {
    setData((prev) => ({
      ...prev,
      paymentMethods: paymentMethods.map((method) => ({
        ...method,
        isPrimary: method.id === id,
      })),
    }));
  };

  const handleApplyPlan = () => {
    if (!selectedPlanData || planSaving) return;

    const savePlan = async () => {
      setPlanSaving(true);
      setPlanSaveError("");
      try {
        const response = await applyOnboardingPlan({
          planId: selectedPlanData.id,
          billingCycle,
          registrationType: user?.subscription_context?.onboarding_type
            || (user?.role?.includes?.("client_admin") ? "organization" : "individual"),
          companyName: user?.company_name || data.billingAddress.company || "",
          contactName: `${user?.first_name || ""} ${user?.last_name || ""}`.trim(),
          billingEmail: user?.email || data.billingAddress.email || "",
        }, { suppressRedirect: true });

        const updatedContext = response?.user?.subscription_context || null;
        const snapshot = updatedContext?.config_snapshot || {};
        const featureRows = Array.isArray(snapshot.featureRows)
          ? snapshot.featureRows.map((feature) => formatDynamicFeature(feature)).filter(Boolean)
          : [];
        const pendingVerification = updatedContext?.billing_status === "pending_verification";
        const usageMetrics = updatedContext?.usage_metrics || {};
        const usage = updatedContext?.usage || null;

        setData((prev) => mergeData(prev, {
          metrics: {
            ...prev.metrics,
            currentPlan: selectedPlanData.name,
            monthlyCost: projectedMonthlyEquivalent,
            licensedUsers: snapshot?.limits?.max_users || usageMetrics?.licensedUsers || selectedPlanData.includedSeats || prev.metrics.licensedUsers,
            nextBilling: pendingVerification
              ? "Starts after verification"
              : formatDateLabel(updatedContext?.next_billing_date) || prev.metrics.nextBilling,
            usageStatus: usageMetrics?.usageStatus || prev.metrics.usageStatus,
            usageOverage: usageMetrics?.usageOverage ?? 0,
            paymentStatus: pendingVerification ? "Pending Verification" : "Current",
          },
          plan: {
            ...prev.plan,
            name: `${selectedPlanData.name} Plan`,
            billingCycle: billingCycle === "annual" ? "Annual" : "Monthly",
            upgradedOn: formatDateLabel(updatedContext?.applied_at) || prev.plan.upgradedOn,
            period: pendingVerification
              ? "Billing starts once verification is approved."
              : buildBillingPeriodLabel(
                updatedContext?.billing_start_date,
                updatedContext?.next_billing_date
              ) || prev.plan.period,
            features: featureRows.length > 0 ? featureRows : prev.plan.features,
          },
          usage: usage || prev.usage,
        }));
        setPricingRefreshToken((current) => current + 1);
        setManagePlanOpen(false);
        setPlanModalMode("manage");
        toast.success(
          planModalMode === "upgrade"
            ? `${selectedPlanData.name} upgrade applied.`
            : `${selectedPlanData.name} plan applied.`
        );
      } catch (error) {
        const message = error?.response?.data?.detail || error?.message || "Unable to apply the selected plan.";
        setPlanSaveError(message);
        toast.error(message);
      } finally {
        setPlanSaving(false);
      }
    };

    savePlan();
  };

  return (
    <Layout title="Subscription & Billing">
      <div className={styles.pageWrap}>
        <Paper className={styles.hero} radius="lg" p="lg" >
          <Group justify="space-between" align="flex-start" wrap="wrap">
            <div>
              <Group gap="xs" mb={4}>
                {/* <ThemeIcon radius="xl" size={20} variant="light" color="blue">
                  <Sparkles size={12} />
                </ThemeIcon> */}
                <Text size="xs" c="dimmed" fw={600} tt="uppercase">
                  Subscription Control Center
                </Text>
              </Group>
              <Title order={2}>Subscription & Billing</Title>
              <Text c="dimmed" mt={4}>
                Unified plan management, payment controls, invoices, and billing operations.
              </Text>
            </div>

            <Group>
              <Button
                leftSection={<Settings2 size={16} />}
                variant="filled"
                onClick={handleOpenManagePlan}
                className={styles.brandBtn}
              >
                Manage Plan
              </Button>
              {(premiumPlanOptions?.length > 0 || canRequestCustomPlan) && (
                <Button
                  variant="light"
                  onClick={handleUpgradeToNextPlan}
                  className={styles.brandBtnLight}
                >
                  {planActionLabel}
                </Button>
              )}
              <Button leftSection={<Download size={16} />} variant="light"  className={styles.brandBtnLight}>
                Download Latest Invoice
              </Button>
            </Group>
          </Group>
        </Paper>

        <SimpleGrid cols={{ base: 1, sm: 2, lg: 3, xl: 6 }} mt="md" spacing="md">
          <Card className={styles.metricCard} withBorder>
            <Text size="xs" c="dimmed" tt="uppercase" fw={600}>Current Plan</Text>
            <Text fw={700} mt={6}>{data.metrics.currentPlan}</Text>
          </Card>
          <Card className={styles.metricCard} withBorder>
            <Text size="xs" c="dimmed" tt="uppercase" fw={600}>Monthly Cost</Text>
            <Text fw={700} mt={6}>{currency(data.metrics.monthlyCost)}</Text>
            <Text size="xs" c="green" fw={600}>+{currency(data.metrics.monthlyChange)}</Text>
          </Card>
          <Card className={styles.metricCard} withBorder>
            <Text size="xs" c="dimmed" tt="uppercase" fw={600}>Next Billing</Text>
            <Text fw={700} mt={6}>{nextBillingDateLabel}</Text>
          </Card>
          <Card className={styles.metricCard} withBorder>
            <Text size="xs" c="dimmed" tt="uppercase" fw={600}>Licensed Users</Text>
            <Text fw={700} mt={6}>{data.metrics.licensedUsers}</Text>
            <Text size="xs" c="green" fw={600}>+{data.metrics.userDelta} this cycle</Text>
          </Card>
          <Card className={styles.metricCard} withBorder>
            <Text size="xs" c="dimmed" tt="uppercase" fw={600}>Usage Status</Text>
            <Text fw={700} mt={6}>{data.metrics.usageStatus}</Text>
            {Number(data.metrics.usageOverage || 0) > 0 ? (
              <Text size="xs" c="red" fw={600}>
                {Number(data.metrics.usageOverage || 0).toLocaleString("en-US")} over limit
              </Text>
            ) : (
              <Text size="xs" c="dimmed" fw={600}>Within plan limits</Text>
            )}
          </Card>
          <Card className={styles.metricCard} withBorder>
            <Text size="xs" c="dimmed" tt="uppercase" fw={600}>Payment Status</Text>
            <Group gap={6} mt={6}>
              <Badge color={statusColor(data.metrics.paymentStatus)} className={styles.brandBadge}>{data.metrics.paymentStatus}</Badge>
            </Group>
          </Card>
        </SimpleGrid>

        <Tabs
          value={activeTab}
          onChange={(value) => setActiveTab(value || "subscription")}
          mt="md"
          className={styles.tabsRoot}
        >
          {billingPendingVerification && (
            <Alert
              mb="md"
              icon={<AlertTriangle size={16} />}
              color="yellow"
              variant="light"
              className={styles.brandAlert}
            >
              Your profile is under verification. Billing starts only after verification is approved.
            </Alert>
          )}
          <Tabs.List>
            <Tabs.Tab value="subscription" leftSection={<Sparkles size={14} />}>Subscription</Tabs.Tab>
            <Tabs.Tab value="billing" leftSection={<ReceiptText size={14} />}>Billing</Tabs.Tab>
            <Tabs.Tab value="invoices" leftSection={<FileText size={14} />}>Invoices</Tabs.Tab>
            <Tabs.Tab value="payment" leftSection={<Wallet size={14} />}>Payment Methods</Tabs.Tab>
          </Tabs.List>

          <Tabs.Panel value="subscription" pt="md">
            <Grid gutter="md">
              <Grid.Col span={{ base: 12, lg: 7 }}>
                <Card withBorder radius="lg" p="lg">
                  <Group justify="space-between" mb="md" wrap="wrap">
                    <Title order={4}>Current Subscription Details</Title>
                    <Badge variant="light" className={styles.brandBadge}>{selectedCycleLabel}</Badge>
                  </Group>
                  <Paper className={styles.planInfoPanel} p="md" radius="md" mb="md">
                    <Text fw={700} size="lg">{data.plan.name}</Text>
                    <Text size="sm" c="dimmed">Upgraded on {data.plan.upgradedOn}</Text>
                    {(premiumPlanOptions?.length > 0 || canRequestCustomPlan) && (
                      <Button
                        size="xs"
                        variant="light"
                        leftSection={<Sparkles size={14} />}
                        onClick={handleUpgradeToNextPlan}
                        className={styles.brandBtnLight}
                        mt="md"
                      >
                        {canRequestCustomPlan ? "Request Custom Plan" : "View Upgrade Options"}
                      </Button>
                    )}
                  </Paper>
                  <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs" mb="md">
                    <Text size="sm"><Text component="span" fw={600}>Billing cycle: </Text>{selectedCycleLabel}</Text>
                    <Text size="sm"><Text component="span" fw={600}>Current period: </Text>{data.plan.period}</Text>
                    <Text size="sm"><Text component="span" fw={600}>Billing start: </Text>{billingStartLabel}</Text>
                    <Text size="sm"><Text component="span" fw={600}>Next billing date: </Text>{nextBillingDateLabel}</Text>
                    <Text size="sm"><Text component="span" fw={600}>Auto renewal: </Text>{data.plan.autoRenewal ? "Enabled" : "Disabled"}</Text>
                  </SimpleGrid>

                  <Divider my="sm" />
                  <Group justify="space-between" mb="xs">
                    <Title order={5}>Included Features</Title>
                    <Badge variant="dot" className={styles.brandBadge}>All Active</Badge>
                  </Group>
                  <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
                    {currentPlanFeatures.map((feature) => (
                      <Group key={feature} gap={8} wrap="nowrap">
                        <ThemeIcon size={18} radius="xl" color="green" variant="light">
                          <Check size={12} />
                        </ThemeIcon>
                        <Text size="sm">{feature}</Text>
                      </Group>
                    ))}
                  </SimpleGrid>
                </Card>
              </Grid.Col>

              <Grid.Col span={{ base: 12, lg: 5 }}>
                <Card withBorder radius="lg" p="lg" mb="md">
                  <Title order={4} mb="sm">Usage Overview</Title>
                  <Stack gap="sm">
                    {usageList.map((item) => (
                      <Paper key={item.label} p="sm" radius="md" withBorder>
                        <Group justify="space-between" mb={4}>
                          <Text size="sm" fw={600}>{item.label}</Text>
                          <Text size="sm" fw={600}>
                            {item.usedDisplay || Number(item.used).toLocaleString("en-US")} / {item.limitDisplay || Number(item.limit).toLocaleString("en-US")}
                          </Text>
                        </Group>
                        <Progress
                          value={percent(item.used, item.limit)}
                          color={item.tone || "blue"}
                          radius="xl"
                          size="md"
                        />
                        <Text size="xs" c="dimmed" mt={4}>{item.extraText}</Text>
                      </Paper>
                    ))}
                  </Stack>
                </Card>

                <Card withBorder radius="lg" p="lg">
                  <Title order={5} mb="sm">Overage Rates</Title>
                  <Stack gap={2}>
                    {(Array.isArray(data.plan.overageRates) ? data.plan.overageRates : FALLBACK_DATA.plan.overageRates).map((rate) => (
                      <Group key={rate.label} justify="space-between" py={6}>
                        <Text size="sm" c="dimmed">{rate.label}</Text>
                        <Text size="sm" fw={700}>{rate.value}</Text>
                      </Group>
                    ))}
                  </Stack>
                </Card>
              </Grid.Col>
            </Grid>
          </Tabs.Panel>

          <Tabs.Panel value="billing" pt="md">
            <Grid gutter="md">
              <Grid.Col span={{ base: 12, lg: 6 }}>
                <Card withBorder radius="lg" p="lg" mb="md">
                  <Group justify="space-between" mb="sm">
                    <Title order={4}>Current Billing Summary</Title>
                    <Badge variant="light" className={styles.brandBadge}>{selectedCycleLabel}</Badge>
                  </Group>
                  <Stack gap={4}>
                    {(Array.isArray(data.billingSummary) ? data.billingSummary : FALLBACK_DATA.billingSummary).map((row) => (
                      <Group key={row.label} justify="space-between" py={6}>
                        <Text c={row.total ? undefined : "dimmed"} fw={row.total ? 700 : 500}>{row.label}</Text>
                        <Text fw={row.total ? 800 : 600}>{currency(row.value)}</Text>
                      </Group>
                    ))}
                  </Stack>
                </Card>

                <Card withBorder radius="lg" p="lg">
                  <Group justify="space-between" mb="sm">
                    <Title order={4}>Billing Address</Title>
                    <Button size="xs" variant="light" leftSection={<Building2 size={14} />} className={styles.brandBtnLight}>Edit</Button>
                  </Group>
                  <Text fw={700}>{data.billingAddress.company}</Text>
                  <Text size="sm" c="dimmed">Attn: {data.billingAddress.attention}</Text>
                  <Text size="sm" mt={8}>{data.billingAddress.line1}</Text>
                  <Text size="sm">{data.billingAddress.line2}</Text>
                  <Text size="sm">{data.billingAddress.city}, {data.billingAddress.state} {data.billingAddress.zip}</Text>
                  <Text size="sm">{data.billingAddress.country}</Text>
                  <Text size="sm" c="dimmed" mt={8}>{data.billingAddress.email}</Text>
                </Card>
              </Grid.Col>

              <Grid.Col span={{ base: 12, lg: 6 }}>
                <Card className={styles.primaryPaymentCard} withBorder radius="lg" p="lg" mb="md">
                  <Group justify="space-between" mb="lg">
                    <div>
                      <Text size="xs" c="dimmed" tt="uppercase" fw={700}>Primary Payment Method</Text>
                      <Text fw={700} size="lg">{primaryPaymentMethod?.brand || "Card"} **** {primaryPaymentMethod?.last4 || "0000"}</Text>
                    </div>
                    <Badge variant="filled" className={styles.brandBadge}>Primary</Badge>
                  </Group>

                  <div className={styles.cardVisual}>
                    <Group justify="space-between" mb="xl">
                      <CreditCard size={26} />
                      <Text fw={700}>{primaryPaymentMethod?.brand || "Card"}</Text>
                    </Group>
                    <Text className={styles.cardDigits}>**** **** **** {primaryPaymentMethod?.last4 || "0000"}</Text>
                    <Group justify="space-between" mt="md">
                      <div>
                        <Text size="xs" c="dimmed">Cardholder</Text>
                        <Text size="sm" fw={600}>{primaryPaymentMethod?.holder || "DoKrunch Client Admin"}</Text>
                      </div>
                      <div>
                        <Text size="xs" c="dimmed">Expires</Text>
                        <Text size="sm" fw={600}>{primaryPaymentMethod?.expiry || "09/28"}</Text>
                      </div>
                    </Group>
                  </div>
                </Card>

                <Card withBorder radius="lg" p="lg">
                  <Title order={5} mb="sm">Billing Line Items</Title>
                  <Table withTableBorder withColumnBorders striped highlightOnHover>
                    <Table.Thead>
                      <Table.Tr>
                        <Table.Th>Item</Table.Th>
                        <Table.Th>Qty</Table.Th>
                        <Table.Th>Rate</Table.Th>
                        <Table.Th>Amount</Table.Th>
                      </Table.Tr>
                    </Table.Thead>
                    <Table.Tbody>
                      {(Array.isArray(data.lineItems) ? data.lineItems : FALLBACK_DATA.lineItems).map((item) => (
                        <Table.Tr key={item.item}>
                          <Table.Td>{item.item}</Table.Td>
                          <Table.Td>{item.qty}</Table.Td>
                          <Table.Td>{currency(item.rate)}</Table.Td>
                          <Table.Td>{currency(item.amount)}</Table.Td>
                        </Table.Tr>
                      ))}
                    </Table.Tbody>
                  </Table>
                </Card>
              </Grid.Col>
            </Grid>
          </Tabs.Panel>

          <Tabs.Panel value="invoices" pt="md">
            <Card withBorder radius="lg" p="lg">
              <Group justify="space-between" mb="md">
                <Title order={4}>Invoice History</Title>
                <Button variant="light" leftSection={<Download size={16} />} className={styles.brandBtnLight}>Export CSV</Button>
              </Group>

              <Table withTableBorder withColumnBorders highlightOnHover striped>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Invoice ID</Table.Th>
                    <Table.Th>Billing Period</Table.Th>
                    <Table.Th>Issued</Table.Th>
                    <Table.Th>Due</Table.Th>
                    <Table.Th>Amount</Table.Th>
                    <Table.Th>Status</Table.Th>
                    <Table.Th>Actions</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {(Array.isArray(data.invoices) ? data.invoices : FALLBACK_DATA.invoices).map((invoice) => (
                    <Table.Tr key={invoice.id}>
                      <Table.Td><Text fw={600}>{invoice.id}</Text></Table.Td>
                      <Table.Td>{invoice.period}</Table.Td>
                      <Table.Td>{invoice.issuedOn}</Table.Td>
                      <Table.Td>{invoice.dueOn}</Table.Td>
                      <Table.Td>{currency(invoice.amount)}</Table.Td>
                      <Table.Td>
                        <Badge color={statusColor(invoice.status)} variant="light" className={styles.brandBadge}>{invoice.status}</Badge>
                      </Table.Td>
                      <Table.Td>
                        <Group gap={6} wrap="nowrap">
                          <Tooltip label="View invoice">
                            <ActionIcon variant="light" className={styles.brandIconBtn}><Eye size={15} /></ActionIcon>
                          </Tooltip>
                          <Tooltip label="Download PDF">
                            <ActionIcon variant="light" className={styles.brandIconBtn}><Download size={15} /></ActionIcon>
                          </Tooltip>
                          <Tooltip label="Email invoice">
                            <ActionIcon variant="light" className={styles.brandIconBtn}><Mail size={15} /></ActionIcon>
                          </Tooltip>
                        </Group>
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Card>
          </Tabs.Panel>

          <Tabs.Panel value="payment" pt="md">
            <Grid gutter="md">
              <Grid.Col span={{ base: 12, lg: 8 }}>
                <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
                  {paymentMethods.map((method) => (
                    <Card key={method.id} withBorder radius="lg" p="lg" className={styles.methodCard}>
                      <Group justify="space-between" mb="sm">
                        <div>
                          <Text fw={700}>{method.brand} **** {method.last4}</Text>
                          <Text size="sm" c="dimmed">{method.nickname}</Text>
                        </div>
                        {method.isPrimary ? (
                          <Badge variant="filled" className={styles.brandBadge}>Primary</Badge>
                        ) : (
                          <Button size="xs" variant="light" onClick={() => handleSetPrimary(method.id)} className={styles.brandBtnLight}>
                            Set Primary
                          </Button>
                        )}
                      </Group>
                      <Text size="sm">Holder: {method.holder}</Text>
                      <Text size="sm" c="dimmed">Expiry: {method.expiry}</Text>
                      <Group mt="md" gap="xs">
                        <Button size="xs" variant="subtle">Edit</Button>
                        <Button size="xs" variant="subtle" color="red">Remove</Button>
                      </Group>
                    </Card>
                  ))}
                </SimpleGrid>
              </Grid.Col>

              <Grid.Col span={{ base: 12, lg: 4 }}>
                <Card withBorder radius="lg" p="lg" mb="md">
                  <Title order={5} mb="sm">Billing Contact</Title>
                  <Text fw={600}>{data.billingAddress.company}</Text>
                  <Text size="sm" c="dimmed">{data.billingAddress.email}</Text>
                  <Text size="sm" mt={8}>{data.billingAddress.city}, {data.billingAddress.state}</Text>
                </Card>

                <Alert variant="light" color="blue" title="Payment Security" icon={<AlertTriangle size={16} />}>
                  All cards are tokenized. Only masked values are visible in UI.
                </Alert>
              </Grid.Col>
            </Grid>
          </Tabs.Panel>
        </Tabs>

        {loading && (
          <Alert mt="md" icon={<CalendarClock size={16} />} color="blue" variant="light" className={styles.brandAlert}>
            Loading latest billing data. Fallback values remain visible until API is ready.
          </Alert>
        )}
      </div>

      <Modal
        opened={managePlanOpen}
        onClose={handleCloseManagePlan}
        title={planModalTitle}
        size="62rem"
        centered
      >
        <Stack gap="md">
          {/* <Alert color="blue" variant="light" icon={<Sparkles size={16} />} className={styles.brandAlert}>
            Preview plan updates before applying. This uses temporary data and can be connected to live APIs later.
          </Alert> */}

          <Group justify="space-between" align="flex-end" wrap="wrap">
            <div>
              <Text size="sm" c="dimmed" mb={6}>Billing Cycle</Text>
              <BillingCycleSelector
                value={billingCycle}
                onChange={setBillingCycle}
                managePlanConfig={managePlanConfig}
              />
            </div>
          </Group>

          {(managePlanConfig.headerTitle || managePlanConfig.headerSubtitle) && (
            <div>
              {managePlanConfig.headerTitle && (
                <Text fw={700}>{managePlanConfig.headerTitle}</Text>
              )}
              {managePlanConfig.headerSubtitle && (
                <Text size="sm" c="dimmed">
                  {managePlanConfig.headerSubtitle}
                </Text>
              )}
            </div>
          )}
          {planModalMode === "upgrade" && (
            <Paper withBorder p="sm" radius="md" bg="var(--bg-primary)">
              <Text fw={600}>Premium upgrade options</Text>
              <Text size="sm" c="dimmed">
                {currentPlanData?.name
                  ? `You are on ${currentPlanData.name}. Only plans above this tier are shown here.`
                  : "Only higher-tier plans are shown here so the customer can upgrade to more premium plans."}
              </Text>
            </Paper>
          )}
          {planModalMode === "custom" ? (
            <Paper withBorder p="lg" radius="lg" className={styles.customPlanPanel}>
              <Group justify="space-between" align="flex-start" wrap="wrap" mb="md">
                <div>
                  <Text fw={800} size="lg">Custom enterprise plan</Text>
                  <Text size="sm" c="dimmed" mt={4}>
                    You are already on the highest published plan. Share the extra seats, storage, API volume, or workflow needs and support will prepare a tailored plan.
                  </Text>
                </div>
                <Badge variant="light" className={styles.brandBadge}>Top Tier</Badge>
              </Group>

              <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
                <TextInput
                  label="Contact name"
                  placeholder="Finance or operations contact"
                  value={customPlanRequest.contactName}
                  onChange={(event) => handleCustomPlanRequestChange("contactName", event.currentTarget.value)}
                />
                <TextInput
                  label="Contact email"
                  placeholder="billing@company.com"
                  type="email"
                  value={customPlanRequest.contactEmail}
                  onChange={(event) => handleCustomPlanRequestChange("contactEmail", event.currentTarget.value)}
                />
                <TextInput
                  label="Company"
                  placeholder="Company or branch name"
                  value={customPlanRequest.companyName}
                  onChange={(event) => handleCustomPlanRequestChange("companyName", event.currentTarget.value)}
                />
                <TextInput
                  label="Preferred billing cycle"
                  value={selectedCycleLabel}
                  readOnly
                />
              </SimpleGrid>

              <Textarea
                label="Requirements"
                placeholder="Example: 50 seats, 25 GB storage, higher API volume, dedicated onboarding, branch-specific permissions..."
                minRows={5}
                mt="md"
                value={customPlanRequest.requirements}
                onChange={(event) => handleCustomPlanRequestChange("requirements", event.currentTarget.value)}
              />

              <Paper withBorder radius="md" p="md" mt="md" bg="var(--bg-primary)" className={styles.customPlanSummary}>
                <Text fw={600}>Request summary</Text>
                <Text size="sm" c="dimmed" mt={6}>
                  Current plan: {currentPlanData?.name || data.metrics.currentPlan || "N/A"}
                </Text>
                <Text size="sm" c="dimmed">
                  Billing cycle preference: {selectedCycleLabel}
                </Text>
                <Text size="sm" c="dimmed">
                  Support email: support@dokrunch.com
                </Text>
              </Paper>
            </Paper>
          ) : (
            <>
                {backendPlansLoading && (
                  <Text size="sm" c="dimmed">
                    Loading plans from backend...
                  </Text>
                )}
                {!backendPlansLoading && (
                  <PlanSelectionGrid
                    plans={visiblePlanCardModels}
                    selectedPlanId={selectedPlan}
                    currentPlanId={currentPlanData?.id || null}
                    onSelect={setSelectedPlan}
                    emptyText={
                      planModalMode === "upgrade"
                        ? "No higher-tier plans are available for upgrade."
                        : "No active plans found from backend. Please add plans in Pricing management."
                    }
                    getActionLabel={(plan, { selected, isCurrent }) => {
                      if (selected) {
                        return planModalMode === "upgrade" ? "Selected Upgrade" : "Selected";
                      }
                      if (planModalMode === "upgrade") {
                        return `Upgrade to ${plan.name}`;
                      }
                      if (isCurrent) return "Current Plan";
                      return "Select Plan";
                    }}
                  />
                )}

              <Paper withBorder p="md" radius="md" bg="var(--bg-primary)">
                <Group justify="space-between">
                  <Text fw={600}>{billingCycle === "annual" ? "Projected Annual Total" : "Projected Monthly Total"}</Text>
                  <Title order={3}>{currency(projectedChargeTotal)}</Title>
                </Group>
                <Text size="xs" c="dimmed" mt={4}>
                  Includes the selected plan.
                </Text>
                {billingCycle === "annual" && (
                  <Text size="xs" c="dimmed" mt={4}>
                    Monthly equivalent: {currency(projectedMonthlyEquivalent)}
                  </Text>
                )}
              </Paper>
            </>
          )}

          {planSaveError && (
            <Alert color="red" variant="light" icon={<AlertTriangle size={16} />} className={styles.brandAlert}>
              {planSaveError}
            </Alert>
          )}

          <Group justify="flex-end">
            <Button variant="default" onClick={handleCloseManagePlan} disabled={planSaving}>Cancel</Button>
            {planModalMode === "custom" ? (
              <Button onClick={handleContactSupport} className={styles.brandBtn} leftSection={<Mail size={16} />}>
                Contact Support
              </Button>
            ) : (
              <Button onClick={handleApplyPlan} className={styles.brandBtn} disabled={planSaving}>
                {planSaving
                  ? "Applying..."
                  : planModalMode === "upgrade"
                    ? "Apply Upgrade"
                    : "Apply Plan Changes"}
              </Button>
            )}
          </Group>
        </Stack>
      </Modal>
    </Layout>
  );
};

export default SubscriptionPage;
