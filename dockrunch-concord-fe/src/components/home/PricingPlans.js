import Script from "next/script";
import { useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { getPricingBaseUrls } from "@/utils/API";

const PLAN_ENDPOINTS = [
  "/api/billing/plans/active/",
  "/pricing/plans/active/",
  "/pricing/api/plans/active/",
  "/api/plans/active/",
  "/plans/active/",
];
const SUBSCRIPTION_BILLING_ENDPOINTS = [
];
const STRIPE_DEMO_CHECKOUT_ENDPOINTS = [
  "/pricing/demo-checkout/",
];
const STRIPE_DEMO_CONFIRM_ENDPOINTS = [
  "/pricing/demo-checkout/confirm/",
];
const MAX_TIMEOUT_MS = 2147483647;
const REFRESH_BUFFER_MS = 1000;
const LIVE_PRICING_REFRESH_MS = 15000;
const PRICING_PRODUCT_SLUG =
  String(process.env.NEXT_PUBLIC_PRODUCT_SLUG || "loan").trim().toLowerCase() === "concord"
    ? "loan"
    : String(process.env.NEXT_PUBLIC_PRODUCT_SLUG || "loan").trim().toLowerCase();
const EMBEDDED_CHECKOUT_CONTAINER_ID = "stripe-demo-embedded-checkout";
const SUPPORT_EMAIL = "support@dokrunch.com";
const PAYMENT_GATEWAYS = [
  {
    id: "stripe",
    label: "Stripe",
    description: "Secure embedded card checkout for demo payments.",
    status: "Available now",
    enabled: true,
  },
  {
    id: "manual_invoice",
    label: "Manual Invoice",
    description: "Alternative gateway placeholder for future billing flows.",
    status: "Coming soon",
    enabled: false,
  },
];

const AUDIENCE_OPTIONS = {
  company: {
    label: "Company",
    summary: "Shared billing for a mortgage company, branch, or ops team.",
    organizationLabel: "Company or branch name",
    helperText: "Use a finance or admin email so the Stripe receipt looks like a team purchase.",
  },
  individual_officer: {
    label: "Individual Officer",
    summary: "Single-officer checkout flow with an individual billing contact.",
    organizationLabel: "Office name (optional)",
    helperText: "Use this when you want to show a direct plan purchase for one loan officer.",
  },
};

const formatMoney = (value) => {
  const numeric = Number(value || 0);
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(numeric);
};

const cycleLabel = {
  monthly: "month",
  quarterly: "quarter",
  yearly: "year",
  lifetime: "lifetime",
};

const normalizePlanName = (value = "") =>
  String(value).replace(/\bplan\b/gi, "").trim().toLowerCase();

const toPlanFeatureRows = (plan = {}) => {
  const dynamicRows = [];
  const planFeatures = plan.plan_features;

  if (Array.isArray(planFeatures)) {
    planFeatures.forEach((feature) => {
      if (!feature) return;
      if (typeof feature === "string") {
        const label = feature.trim();
        if (label) {
          dynamicRows.push({ key: label, label, type: "included", value: true });
        }
        return;
      }
      if (typeof feature !== "object") return;
      const rawKey = String(feature.label || feature.key || "").trim();
      const key = feature.key === "max_loan_applications" ? "Credits / Month" : rawKey;
      if (!key) return;

      const value = feature.value;
      const normalizedValue =
        feature.type === "boolean" || typeof value === "boolean"
          ? value
            ? "Included"
            : "Not included"
          : feature.type === "count" || typeof value === "number"
            ? String(Number(value || 0))
            : String(value || "");

      dynamicRows.push(
        `${key}: ${normalizedValue || (feature.type === "text" ? "N/A" : 0)}`
      );
    });
  }

  if (typeof planFeatures === "string") {
    planFeatures
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .forEach((line) => {
        dynamicRows.push(line);
      });
  }

  if (dynamicRows.length > 0) {
    return dynamicRows;
  }

  return [
    `${Number(plan.max_users || 0)} user seats`,
    `${Number(plan.max_loan_applications || 0)} credits / month`,
    `${Number(plan.max_storage_gb || 0)} GB storage`,
    `${Number(plan.api_calls_per_month || 0)} API calls / month`,
  ];
};

const featureLabel = (plan) => toPlanFeatureRows(plan);

const getRefreshDelay = (nextChangeAt) => {
  if (!nextChangeAt) return null;
  const target = new Date(nextChangeAt).getTime();
  if (!Number.isFinite(target)) return null;
  return target - Date.now() + REFRESH_BUFFER_MS;
};

const buildBaseUrls = () => {
  return Array.from(
    new Set(
      [
        ...getPricingBaseUrls(),
        typeof window !== "undefined" ? window.location.origin : null,
        "",
      ].filter(Boolean)
    )
  );
};

const buildPricingRequestUrl = (requestUrl, cacheBuster) => {
  const params = new URLSearchParams({
    _ts: String(cacheBuster),
    product_slug: PRICING_PRODUCT_SLUG,
  });
  return `${requestUrl}${requestUrl.includes("?") ? "&" : "?"}${params.toString()}`;
};

const createDemoCheckout = async (payload) => {
  let lastError = new Error("Unable to start Stripe checkout.");
  const baseUrls = buildBaseUrls();

  for (const baseUrl of baseUrls) {
    const cleanedBase = baseUrl.replace(/\/+$/, "");
    for (const path of STRIPE_DEMO_CHECKOUT_ENDPOINTS) {
      const requestUrl = cleanedBase ? `${cleanedBase}${path}` : path;
      try {
        const response = await fetch(requestUrl, {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        });

        const responseJson = await response.json().catch(() => null);
        if (!response.ok) {
          throw new Error(
            responseJson?.detail || `Unable to start Stripe checkout (${response.status}).`
          );
        }

        if (responseJson?.checkoutUrl || responseJson?.clientSecret) {
          return responseJson;
        }

        throw new Error("Stripe checkout response is missing the expected session details.");
      } catch (error) {
        lastError = error;
      }
    }
  }

  throw lastError;
};

const confirmDemoCheckout = async (sessionId) => {
  let lastError = new Error("Unable to save the Stripe payment in Django admin.");
  const baseUrls = buildBaseUrls();

  for (const baseUrl of baseUrls) {
    const cleanedBase = baseUrl.replace(/\/+$/, "");
    for (const path of STRIPE_DEMO_CONFIRM_ENDPOINTS) {
      const requestUrl = cleanedBase ? `${cleanedBase}${path}` : path;
      try {
        const response = await fetch(requestUrl, {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ session_id: sessionId }),
        });

        const responseJson = await response.json().catch(() => null);
        if (!response.ok) {
          throw new Error(
            responseJson?.detail || `Unable to confirm Stripe payment (${response.status}).`
          );
        }

        return responseJson;
      } catch (error) {
        lastError = error;
      }
    }
  }

  throw lastError;
};

export default function PricingPlans() {
  const { user } = useAuth();
  const embeddedCheckoutRef = useRef(null);
  const [plans, setPlans] = useState([]);
  const [pricingRefreshToken, setPricingRefreshToken] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedPlanId, setSelectedPlanId] = useState("");
  const [buyerType, setBuyerType] = useState("company");
  const [contactName, setContactName] = useState("");
  const [billingEmail, setBillingEmail] = useState("");
  const [organizationName, setOrganizationName] = useState("");
  const [checkoutError, setCheckoutError] = useState("");
  const [checkoutBanner, setCheckoutBanner] = useState(null);
  const [startingCheckout, setStartingCheckout] = useState(false);
  const [stripeJsReady, setStripeJsReady] = useState(false);
  const [embeddedCheckoutMounted, setEmbeddedCheckoutMounted] = useState(false);
  const [isCheckoutModalOpen, setIsCheckoutModalOpen] = useState(false);
  const [selectedGateway, setSelectedGateway] = useState("stripe");
  const [customPlanRequirements, setCustomPlanRequirements] = useState("");
  const [customPlanError, setCustomPlanError] = useState("");

  const destroyEmbeddedCheckout = ({ clearError = false } = {}) => {
    if (
      embeddedCheckoutRef.current &&
      typeof embeddedCheckoutRef.current.destroy === "function"
    ) {
      try {
        embeddedCheckoutRef.current.destroy();
      } catch (_error) {
        // Stripe handles teardown internally; ignore repeat destroy attempts.
      }
    }

    embeddedCheckoutRef.current = null;
    setEmbeddedCheckoutMounted(false);
    if (clearError) {
      setCheckoutError("");
    }
  };

  const resetMountedCheckout = () => {
    if (embeddedCheckoutRef.current || embeddedCheckoutMounted) {
      destroyEmbeddedCheckout();
    }
    setStartingCheckout(false);
  };

  const closeCheckoutModal = () => {
    destroyEmbeddedCheckout({ clearError: true });
    setIsCheckoutModalOpen(false);
    setStartingCheckout(false);
  };

  const openCheckoutModal = () => {
    if (!selectedPlan) {
      setCheckoutError("Select a plan before opening the payment popup.");
      return;
    }

    setCheckoutError("");
    setIsCheckoutModalOpen(true);
  };

  useEffect(() => {
    if (typeof window !== "undefined" && typeof window.Stripe === "function") {
      setStripeJsReady(true);
    }
  }, []);

  useEffect(() => {
    if (typeof document === "undefined" || !isCheckoutModalOpen) return;

    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        closeCheckoutModal();
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [isCheckoutModalOpen]);

  useEffect(() => () => {
    if (
      embeddedCheckoutRef.current &&
      typeof embeddedCheckoutRef.current.destroy === "function"
    ) {
      try {
        embeddedCheckoutRef.current.destroy();
      } catch (_error) {
        // Best effort cleanup during unmount.
      }
    }
  }, []);

  useEffect(() => {
    if (!user) return;

    setContactName((currentValue) =>
      currentValue || `${user?.first_name || ""} ${user?.last_name || ""}`.trim()
    );
    setBillingEmail((currentValue) => currentValue || user?.email || "");
    setOrganizationName((currentValue) => currentValue || user?.company_name || "");
  }, [user]);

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
    let refreshTimeoutId = null;

    const clearRefreshTimeout = () => {
      if (refreshTimeoutId) {
        window.clearTimeout(refreshTimeoutId);
        refreshTimeoutId = null;
      }
    };

    const scheduleRefresh = (nextTimestamp, refreshFn) => {
      clearRefreshTimeout();
      const delay = getRefreshDelay(nextTimestamp);
      if (delay == null) return;

      if (delay <= 0) {
        refreshFn();
        return;
      }

      refreshTimeoutId = window.setTimeout(() => {
        const remaining = getRefreshDelay(nextTimestamp);
        if (remaining != null && remaining <= 0) {
          refreshFn();
          return;
        }
        scheduleRefresh(nextTimestamp, refreshFn);
      }, Math.min(delay, MAX_TIMEOUT_MS));
    };

    const fetchPlans = async () => {
      setLoading(true);
      setError("");

      try {
        const baseUrls = buildBaseUrls();
        const cacheBuster = Date.now();
        let bundle = null;

        for (const baseUrl of baseUrls) {
          const cleanedBase = baseUrl.replace(/\/+$/, "");
          for (const path of SUBSCRIPTION_BILLING_ENDPOINTS) {
            const requestUrl = cleanedBase ? `${cleanedBase}${path}` : path;
            const requestUrlWithTs = buildPricingRequestUrl(requestUrl, cacheBuster);
            try {
              const response = await fetch(requestUrlWithTs, {
                method: "GET",
                headers: { Accept: "application/json" },
                cache: "no-store",
              });
              if (!response.ok) {
                throw new Error(`HTTP ${response.status}`);
              }
              const responseJson = await response.json();
              if (
                responseJson &&
                typeof responseJson === "object" &&
                Array.isArray(responseJson.plans)
              ) {
                bundle = responseJson;
                break;
              }
            } catch (_error) {
              // Try next endpoint.
            }
          }
          if (bundle) break;
        }

        let loadedPlans = Array.isArray(bundle?.plans) ? bundle.plans : null;
        let lastError = null;

        if (!Array.isArray(loadedPlans)) {
          for (const baseUrl of baseUrls) {
          const cleanedBase = baseUrl.replace(/\/+$/, "");
          for (const path of PLAN_ENDPOINTS) {
            const requestUrl = cleanedBase ? `${cleanedBase}${path}` : path;
              const requestUrlWithTs = buildPricingRequestUrl(requestUrl, cacheBuster);
              try {
                const response = await fetch(requestUrlWithTs, {
                  method: "GET",
                  headers: { Accept: "application/json" },
                  cache: "no-store",
                });
                if (!response.ok) {
                  throw new Error(`HTTP ${response.status}`);
                }
                const responseJson = await response.json();
                if (Array.isArray(responseJson)) {
                  loadedPlans = responseJson;
                  break;
                }
              } catch (requestError) {
                lastError = requestError;
              }
            }
            if (Array.isArray(loadedPlans)) break;
          }
        }

        if (!Array.isArray(loadedPlans)) {
          throw lastError || new Error("No pricing response");
        }

        if (!mounted) return;
        setPlans(loadedPlans);
        scheduleRefresh(bundle?.nextChangeAt || null, fetchPlans);
      } catch (_error) {
        if (!mounted) return;
        setError("Unable to load pricing plans.");
        clearRefreshTimeout();
      } finally {
        if (mounted) setLoading(false);
      }
    };

    fetchPlans();
    return () => {
      mounted = false;
      clearRefreshTimeout();
    };
  }, [pricingRefreshToken]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const currentUrl = new URL(window.location.href);
    const checkoutStatus = currentUrl.searchParams.get("stripe_demo_status");
    const sessionId = currentUrl.searchParams.get("session_id");
    if (!checkoutStatus) return;

    let cancelled = false;

    const clearReturnParams = () => {
      currentUrl.searchParams.delete("stripe_demo_status");
      currentUrl.searchParams.delete("session_id");
      currentUrl.searchParams.delete("plan_id");
      currentUrl.searchParams.delete("buyer_type");
      window.history.replaceState(
        {},
        "",
        `${currentUrl.pathname}${currentUrl.search}${currentUrl.hash}`
      );
    };

    if (checkoutStatus === "success" && sessionId) {
      setCheckoutBanner({
        tone: "success",
        title: "Stripe test payment completed.",
        message: "Saving the payment into Django admin now.",
      });
      clearReturnParams();

      confirmDemoCheckout(sessionId)
        .then((confirmation) => {
          if (cancelled) return;
          setCheckoutBanner({
            tone: "success",
            title: confirmation?.alreadyRecorded
              ? "Payment already recorded in Django admin."
              : "Payment saved in Django admin.",
            message: confirmation?.invoice?.invoiceNumber
              ? `Invoice ${confirmation.invoice.invoiceNumber} is now visible in DoKrunch admin.`
              : "The Stripe payment is now stored in Django admin.",
          });
        })
        .catch((confirmationError) => {
          if (cancelled) return;
          setCheckoutBanner({
            tone: "error",
            title: "Stripe payment returned, but admin save failed.",
            message:
              confirmationError instanceof Error
                ? confirmationError.message
                : "Unable to save the Stripe payment in Django admin.",
          });
        });
    } else if (checkoutStatus === "success") {
      setCheckoutBanner({
        tone: "success",
        title: "Stripe test payment completed.",
        message: "The hosted checkout returned successfully.",
      });
      clearReturnParams();
    } else if (checkoutStatus === "cancelled") {
      setCheckoutBanner({
        tone: "warning",
        title: "Checkout was cancelled.",
        message: "The customer returned from Stripe before completing the test payment.",
      });
      clearReturnParams();
    }

    return () => {
      cancelled = true;
    };
  }, []);

  const sortedPlans = useMemo(
    () =>
      [...plans].sort(
        (a, b) =>
          Number(a.monthly_price ?? a.base_price ?? 0) -
          Number(b.monthly_price ?? b.base_price ?? 0)
      ),
    [plans]
  );

  const currentPlanName = normalizePlanName(user?.subscription_context?.plan_name || "");
  const currentPlan = useMemo(() => {
    if (!currentPlanName) return null;
    return sortedPlans.find((plan) => normalizePlanName(plan.name) === currentPlanName) || null;
  }, [currentPlanName, sortedPlans]);
  const currentPlanPrice = Number(currentPlan?.monthly_price ?? currentPlan?.base_price ?? 0);
  const higherTierPlans = useMemo(() => {
    if (!currentPlan) return [];

    return sortedPlans.filter(
      (plan) =>
        plan.id !== currentPlan.id &&
        Number(plan.monthly_price ?? plan.base_price ?? 0) > currentPlanPrice
    );
  }, [currentPlan, currentPlanPrice, sortedPlans]);
  const highestPublishedPlan = sortedPlans[sortedPlans.length - 1] || null;
  const showCustomPlanPanel = Boolean(
    currentPlan &&
    highestPublishedPlan?.id &&
    currentPlan.id === highestPublishedPlan.id &&
    higherTierPlans.length === 0
  );
  const displayedPlans = useMemo(() => {
    if (currentPlan && higherTierPlans.length > 0) {
      return higherTierPlans;
    }

    if (showCustomPlanPanel) {
      return [];
    }

    return sortedPlans;
  }, [currentPlan, higherTierPlans, showCustomPlanPanel, sortedPlans]);

  useEffect(() => {
    if (displayedPlans.length === 0) {
      setSelectedPlanId("");
      return;
    }

    setSelectedPlanId((currentValue) => {
      if (displayedPlans.some((plan) => plan.id === currentValue)) {
        return currentValue;
      }
      return displayedPlans.find((plan) => plan.is_featured)?.id || displayedPlans[0].id;
    });
  }, [displayedPlans]);

  const selectedPlan = useMemo(
    () => displayedPlans.find((plan) => plan.id === selectedPlanId) || displayedPlans[0] || null,
    [displayedPlans, selectedPlanId]
  );

  const audienceConfig = AUDIENCE_OPTIONS[buyerType] || AUDIENCE_OPTIONS.company;

  const selectedPlanSummary = useMemo(() => {
    if (!selectedPlan) return null;

    const usageLabel =
      buyerType === "company"
        ? `${Number(selectedPlan.max_users || 0)} seats included for the initial team rollout.`
        : "Use this as a solo-officer checkout, then expand seats later if needed.";

    return {
      planName: selectedPlan.name,
      price: formatMoney(selectedPlan.base_price),
      cycle: cycleLabel[selectedPlan.billing_cycle] || selectedPlan.billing_cycle,
      usageLabel:
        currentPlan && higherTierPlans.length > 0
          ? `Upgrade from ${currentPlan.name} to unlock ${Number(selectedPlan.max_users || 0)} seats on this tier.`
          : usageLabel,
    };
  }, [buyerType, currentPlan, higherTierPlans.length, selectedPlan]);

  const customPlanMailtoHref = useMemo(() => {
    const subjectTarget = organizationName || user?.company_name || billingEmail || "DoKrunch account";
    const bodyLines = [
      "Hello Support,",
      "",
      "I need a custom plan quote.",
      "",
      `Current plan: ${currentPlan?.name || "N/A"}`,
      `Contact name: ${contactName || "N/A"}`,
      `Contact email: ${billingEmail || "N/A"}`,
      `Company: ${organizationName || "N/A"}`,
      "",
      "Requirements:",
      customPlanRequirements || "Please share custom pricing options.",
    ];
    const params = new URLSearchParams({
      subject: `Custom plan request - ${subjectTarget}`,
      body: bodyLines.join("\n"),
    });

    return `mailto:${SUPPORT_EMAIL}?${params.toString()}`;
  }, [
    billingEmail,
    contactName,
    currentPlan?.name,
    customPlanRequirements,
    organizationName,
    user?.company_name,
  ]);

  const handleCustomPlanContact = () => {
    if (!contactName.trim() || !billingEmail.trim() || !customPlanRequirements.trim()) {
      setCustomPlanError("Enter contact name, contact email, and requirements before contacting support.");
      return;
    }

    setCustomPlanError("");

    if (typeof window !== "undefined") {
      window.location.href = customPlanMailtoHref;
    }
  };

  const mountEmbeddedCheckout = async (checkoutSession) => {
    if (typeof window === "undefined" || typeof window.Stripe !== "function") {
      throw new Error("Stripe card entry is still loading. Try again in a moment.");
    }

    const publishableKey = String(checkoutSession?.publishableKey || "").trim();
    const clientSecret = String(checkoutSession?.clientSecret || "").trim();
    const sessionId = String(checkoutSession?.sessionId || "").trim();

    if (!publishableKey || !clientSecret) {
      throw new Error("Stripe embedded checkout is missing client credentials.");
    }

    destroyEmbeddedCheckout();

    const stripe = window.Stripe(publishableKey);
    if (!stripe || typeof stripe.initEmbeddedCheckout !== "function") {
      throw new Error("Embedded Stripe checkout is unavailable in this browser.");
    }

    const embeddedCheckout = await stripe.initEmbeddedCheckout({
      fetchClientSecret: async () => clientSecret,
      onComplete: async () => {
        destroyEmbeddedCheckout();
        setIsCheckoutModalOpen(false);
        setCheckoutBanner({
          tone: "success",
          title: "Stripe test payment completed.",
          message: "Saving the payment into Django admin now.",
        });

        if (!sessionId) {
          setCheckoutBanner({
            tone: "warning",
            title: "Payment completed.",
            message: "Stripe did not return a session id for admin confirmation.",
          });
          return;
        }

        try {
          const confirmation = await confirmDemoCheckout(sessionId);
          setCheckoutBanner({
            tone: "success",
            title: confirmation?.alreadyRecorded
              ? "Payment already recorded in Django admin."
              : "Payment saved in Django admin.",
            message: confirmation?.invoice?.invoiceNumber
              ? `Invoice ${confirmation.invoice.invoiceNumber} is now visible in DoKrunch admin.`
              : "The Stripe payment is now stored in Django admin.",
          });
        } catch (confirmationError) {
          setCheckoutBanner({
            tone: "error",
            title: "Stripe payment completed, but admin save failed.",
            message:
              confirmationError instanceof Error
                ? confirmationError.message
                : "Unable to save the Stripe payment in Django admin.",
          });
        }
      },
    });

    embeddedCheckoutRef.current = embeddedCheckout;
    embeddedCheckout.mount(`#${EMBEDDED_CHECKOUT_CONTAINER_ID}`);
    setEmbeddedCheckoutMounted(true);
  };

  const handleCheckout = async () => {
    if (selectedGateway !== "stripe") {
      setCheckoutError("Stripe is the only enabled payment gateway right now.");
      return;
    }

    if (!selectedPlan) {
      setCheckoutError("Select a plan before loading the card form.");
      return;
    }

    if (!contactName.trim()) {
      setCheckoutError("Enter the buyer contact name for the demo.");
      return;
    }

    if (!billingEmail.trim()) {
      setCheckoutError("Enter the billing email for the demo.");
      return;
    }

    if (buyerType === "company" && !organizationName.trim()) {
      setCheckoutError("Enter the company or branch name for the company demo.");
      return;
    }

    if (!stripeJsReady) {
      setCheckoutError("Stripe card entry is still loading. Refresh if it never appears.");
      return;
    }

    setStartingCheckout(true);
    setCheckoutError("");

    try {
      const checkoutSession = await createDemoCheckout({
        plan_id: selectedPlan.id,
        buyer_type: buyerType,
        ui_mode: "embedded",
        contact_name: contactName.trim(),
        billing_email: billingEmail.trim(),
        organization_name: organizationName.trim(),
        origin: window.location.origin,
        success_path: "/",
        cancel_path: "/",
      });

      await mountEmbeddedCheckout(checkoutSession);
    } catch (requestError) {
      destroyEmbeddedCheckout();
      setCheckoutError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to load the Stripe card form."
      );
    } finally {
      setStartingCheckout(false);
    }
  };

  return (
    <section
      id="pricing-demo"
      className="mx-auto mt-8 w-full max-w-[1800px] overflow-hidden rounded-[30px] border border-[#d7dfeb] bg-white shadow-[0_30px_90px_rgba(6,28,57,0.08)]"
    >
      <Script
        src="https://js.stripe.com/v3/"
        strategy="afterInteractive"
        onLoad={() => setStripeJsReady(true)}
        onError={() => {
          setStripeJsReady(false);
          setCheckoutError("Unable to load Stripe.js for the secure card form.");
        }}
      />
      <div className="border-b border-[#dde5f0] bg-[linear-gradient(135deg,#061c39_0%,#0f3460_55%,#1b5f8f_100%)] px-6 py-8 text-white md:px-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-3xl">
            <span className="inline-flex rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.24em] text-[#d9ebff]">
              Stripe Test Checkout POC
            </span>
            <h2 className="mt-4 text-3xl font-bold md:text-4xl">
              Select the buyer, choose a plan, and enter a Stripe test card inline
            </h2>
            <p className="mt-3 max-w-2xl text-sm leading-6 text-[#d3e6fb] md:text-base">
              This demo uses the active plans from your backend, mounts Stripe&apos;s secure embedded
              checkout on the page, and records the completed payment in Django admin.
            </p>
          </div>

          <div className="grid gap-3 rounded-[24px] border border-white/15 bg-white/10 p-4 text-sm text-[#e8f3ff] sm:grid-cols-3">
            <div>
              <p className="font-semibold text-white">1. Pick buyer type</p>
              <p className="mt-1 text-xs leading-5 text-[#d3e6fb]">Company or individual officer.</p>
            </div>
            <div>
              <p className="font-semibold text-white">2. Select plan</p>
              <p className="mt-1 text-xs leading-5 text-[#d3e6fb]">Plans load directly from Django pricing.</p>
            </div>
            <div>
              <p className="font-semibold text-white">3. Pay with test card</p>
              <p className="mt-1 text-xs leading-5 text-[#d3e6fb]">Enter card `4242 4242 4242 4242` in the inline form.</p>
            </div>
          </div>
        </div>
      </div>

      <div className="px-6 py-6 md:px-8 md:py-8">
        {checkoutBanner && (
          <div
            className={[
              "mb-6 rounded-[20px] border px-4 py-4 text-sm",
              checkoutBanner.tone === "success"
                ? "border-[#b7e4c7] bg-[#eefaf1] text-[#1c6c3f]"
                : checkoutBanner.tone === "error"
                  ? "border-[#f2c9c9] bg-[#fff4f4] text-[#a33a3a]"
                  : "border-[#f2d3a4] bg-[#fff8eb] text-[#8b5a11]",
            ].join(" ")}
          >
            <p className="font-semibold">{checkoutBanner.title}</p>
            <p className="mt-1 leading-6">{checkoutBanner.message}</p>
          </div>
        )}

        <div className="mx-auto max-w-6xl">
          <div className="mb-5 flex flex-wrap justify-center gap-3">
            {Object.entries(AUDIENCE_OPTIONS).map(([value, option]) => {
              const isActive = buyerType === value;
              return (
                <button
                  key={value}
                  type="button"
                  onClick={() => {
                    if (buyerType !== value) {
                      resetMountedCheckout();
                    }
                    setBuyerType(value);
                    setCheckoutError("");
                  }}
                  className={[
                    "rounded-full border px-4 py-2 text-sm font-semibold transition",
                    isActive
                      ? "border-[#0f3460] bg-[#0f3460] text-white shadow-[0_10px_24px_rgba(15,52,96,0.22)]"
                      : "border-[#d5deea] bg-[#f6f9fc] text-[#29486d] hover:border-[#0f3460] hover:text-[#0f3460]",
                  ].join(" ")}
                >
                  {option.label}
                </button>
              );
            })}
          </div>

          <div className="mx-auto mb-6 max-w-3xl rounded-[24px] border border-[#e1e8f1] bg-[#f8fbfe] p-5 text-center">
            <p className="text-sm font-semibold text-[#061c39]">{audienceConfig.label} demo flow</p>
            <p className="mt-2 text-sm leading-6 text-[#51657f]">{audienceConfig.summary}</p>
            <p className="mt-2 text-xs leading-5 text-[#6d8098]">{audienceConfig.helperText}</p>
          </div>

          {loading && <div className="text-center text-sm text-gray-500">Loading active pricing plans...</div>}
          {!loading && error && <div className="text-center text-sm text-red-600">{error}</div>}
          {!loading && !error && sortedPlans.length === 0 && (
            <div className="text-center text-sm text-gray-500">No active plans available yet.</div>
          )}

          {!loading && !error && currentPlan && higherTierPlans.length > 0 && (
            <div className="mx-auto mb-6 max-w-4xl rounded-[24px] border border-[#d7dfeb] bg-[linear-gradient(135deg,#f7fbff_0%,#ffffff_100%)] p-5 text-center shadow-[0_14px_28px_rgba(6,28,57,0.06)]">
              <p className="text-xs font-semibold uppercase tracking-[0.24em] text-[#6d8098]">
                Upgrade path
              </p>
              <h3 className="mt-3 text-2xl font-bold text-[#061c39]">
                You are on {currentPlan.name}
              </h3>
              <p className="mt-2 text-sm leading-6 text-[#60738b]">
                {higherTierPlans.length > 1
                  ? "Both higher published plans are shown below so you can choose the right upgrade."
                  : "Only the next higher published plan is available from your current tier."}
              </p>
            </div>
          )}

          {!loading && !error && sortedPlans.length > 0 && (
            showCustomPlanPanel ? (
              <div className="mx-auto max-w-5xl rounded-[28px] border border-[#d7dfeb] bg-[linear-gradient(180deg,#fffdf8_0%,#ffffff_46%,#f7fbff_100%)] p-6 shadow-[0_18px_38px_rgba(6,28,57,0.08)]">
                <div className="grid gap-6 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
                  <div className="rounded-[24px] bg-[#061c39] p-6 text-white">
                    <p className="text-xs font-semibold uppercase tracking-[0.24em] text-[#c9ddf7]">
                      Custom plan
                    </p>
                    <h3 className="mt-3 text-3xl font-bold">
                      You are already on the highest published plan
                    </h3>
                    <p className="mt-3 text-sm leading-6 text-[#d3e6fb]">
                      Share the extra seats, storage, API volume, and onboarding requirements you need.
                      Support will prepare a tailored plan for your team.
                    </p>
                    <div className="mt-6 space-y-3 rounded-[22px] border border-white/10 bg-white/10 p-4">
                      <p className="text-sm font-semibold text-white">Current plan: {currentPlan?.name}</p>
                      <p className="text-sm leading-6 text-[#d3e6fb]">Support email: {SUPPORT_EMAIL}</p>
                      <p className="text-sm leading-6 text-[#d3e6fb]">
                        Typical requests include higher seat limits, larger document storage, custom API usage, and implementation support.
                      </p>
                    </div>
                  </div>

                  <div className="rounded-[24px] border border-[#d7dfeb] bg-white p-6">
                    <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#6d8098]">
                      Request details
                    </p>
                    <div className="mt-5 grid gap-4 md:grid-cols-2">
                      <label className="block text-sm font-semibold text-[#061c39]">
                        Contact name
                        <input
                          type="text"
                          value={contactName}
                          onChange={(event) => {
                            setContactName(event.target.value);
                            if (customPlanError) setCustomPlanError("");
                          }}
                          className="mt-2 w-full rounded-[18px] border border-[#d7dfeb] px-4 py-3 text-sm text-[#061c39] outline-none transition focus:border-[#0f3460]"
                          placeholder="Finance or operations contact"
                        />
                      </label>

                      <label className="block text-sm font-semibold text-[#061c39]">
                        Contact email
                        <input
                          type="email"
                          value={billingEmail}
                          onChange={(event) => {
                            setBillingEmail(event.target.value);
                            if (customPlanError) setCustomPlanError("");
                          }}
                          className="mt-2 w-full rounded-[18px] border border-[#d7dfeb] px-4 py-3 text-sm text-[#061c39] outline-none transition focus:border-[#0f3460]"
                          placeholder="billing@company.com"
                        />
                      </label>

                      <label className="block text-sm font-semibold text-[#061c39] md:col-span-2">
                        Company or team
                        <input
                          type="text"
                          value={organizationName}
                          onChange={(event) => {
                            setOrganizationName(event.target.value);
                            if (customPlanError) setCustomPlanError("");
                          }}
                          className="mt-2 w-full rounded-[18px] border border-[#d7dfeb] px-4 py-3 text-sm text-[#061c39] outline-none transition focus:border-[#0f3460]"
                          placeholder="Company, branch, or team name"
                        />
                      </label>

                      <label className="block text-sm font-semibold text-[#061c39] md:col-span-2">
                        Requirements
                        <textarea
                          value={customPlanRequirements}
                          onChange={(event) => {
                            setCustomPlanRequirements(event.target.value);
                            if (customPlanError) setCustomPlanError("");
                          }}
                          className="mt-2 min-h-[180px] w-full rounded-[18px] border border-[#d7dfeb] px-4 py-3 text-sm leading-6 text-[#061c39] outline-none transition focus:border-[#0f3460]"
                          placeholder="Example: 50 seats, 25 GB document storage, 100,000 API calls per month, branch-level permissions, dedicated onboarding..."
                        />
                      </label>
                    </div>

                    {customPlanError && (
                      <p className="mt-4 text-sm text-red-600">{customPlanError}</p>
                    )}

                    <button
                      type="button"
                      onClick={handleCustomPlanContact}
                      className="mt-6 rounded-full bg-[#0f3460] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#092845]"
                    >
                      Contact Support
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {displayedPlans.map((plan) => {
                  const isSelected = selectedPlan?.id === plan.id;
                  const isUpgradeOption = Boolean(currentPlan);

                  return (
                    <article
                      key={plan.id}
                      className={[
                        "group flex h-full flex-col rounded-[24px] border p-5 transition",
                        isSelected
                          ? "border-[#0f3460] bg-[linear-gradient(180deg,#eff5fb_0%,#ffffff_100%)] shadow-[0_18px_45px_rgba(15,52,96,0.12)]"
                          : "border-[#e2e8f0] bg-[#fbfdff] hover:-translate-y-[2px] hover:border-[#0f3460] hover:shadow-[0_16px_32px_rgba(15,52,96,0.10)]",
                      ].join(" ")}
                    >
                      <div className="mb-4 flex items-start justify-between gap-3">
                        <div>
                          <h3 className="text-xl font-semibold text-[#061c39]">{plan.name}</h3>
                          {plan.description && (
                            <p className="mt-2 text-sm leading-6 text-[#60738b]">{plan.description}</p>
                          )}
                        </div>
                        {plan.is_featured && (
                          <span className="rounded-full bg-[#ffc000] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-[#061c39]">
                            Featured
                          </span>
                        )}
                      </div>

                      <div className="mb-4 rounded-[20px] border border-[#dde5ee] bg-white p-4">
                        <p className="text-3xl font-bold text-[#0f3460]">{formatMoney(plan.base_price)}</p>
                        <p className="mt-1 text-xs font-medium uppercase tracking-[0.22em] text-[#6d8098]">
                          per {cycleLabel[plan.billing_cycle] || plan.billing_cycle}
                        </p>
                      </div>

                      <div className="mb-4 flex flex-wrap gap-2 text-xs font-medium text-[#4f6380]">
                        <span className="rounded-full bg-[#eef4fb] px-3 py-1">
                          {Number(plan.max_users || 0)} seats
                        </span>
                        <span className="rounded-full bg-[#eef4fb] px-3 py-1">
                          {plan.plan_type}
                        </span>
                        <span className="rounded-full bg-[#eef4fb] px-3 py-1">
                          {cycleLabel[plan.billing_cycle] || plan.billing_cycle}
                        </span>
                      </div>

                      <ul className="mb-6 space-y-2 text-sm text-[#4f6380]">
                        {featureLabel(plan).slice(0, 5).map((item) => (
                          <li key={item} className="flex gap-2 leading-6">
                            <span className="mt-[7px] h-1.5 w-1.5 rounded-full bg-[#0f3460]" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>

                      <button
                        type="button"
                        onClick={() => {
                          if (selectedPlan?.id !== plan.id) {
                            resetMountedCheckout();
                          }
                          setSelectedPlanId(plan.id);
                          setCheckoutError("");
                        }}
                        className={[
                          "mt-auto rounded-full px-4 py-3 text-sm font-semibold transition",
                          isSelected
                            ? "bg-[#0f3460] text-white"
                            : "bg-[#edf3fa] text-[#0f3460] hover:bg-[#0f3460] hover:text-white",
                        ].join(" ")}
                      >
                        {isSelected
                          ? isUpgradeOption
                            ? "Selected upgrade"
                            : "Selected for checkout"
                          : isUpgradeOption
                            ? `Upgrade to ${plan.name}`
                            : "Select this plan"}
                      </button>
                    </article>
                  );
                  })}
                </div>

                <div className="mx-auto mt-8 max-w-3xl rounded-[28px] border border-[#d7dfeb] bg-[linear-gradient(180deg,#fffdf8_0%,#ffffff_46%,#f7fbff_100%)] p-6 text-center shadow-[0_18px_38px_rgba(6,28,57,0.08)]">
                  <div className="mx-auto max-w-2xl rounded-[24px] bg-[#061c39] p-5 text-white">
                    <p className="text-xs font-semibold uppercase tracking-[0.24em] text-[#c9ddf7]">
                      Centered payment popup
                    </p>
                    <h3 className="mt-3 text-2xl font-bold">
                      {selectedPlanSummary?.planName || "Select a plan"}
                    </h3>
                    <p className="mt-2 text-sm leading-6 text-[#d3e6fb]">
                      {selectedPlanSummary
                        ? `${selectedPlanSummary.price} per ${selectedPlanSummary.cycle}`
                        : "Choose one of the active plans before opening payment."}
                    </p>
                    {selectedPlanSummary && (
                      <p className="mt-3 text-sm leading-6 text-[#d3e6fb]">
                        {selectedPlanSummary.usageLabel}
                      </p>
                    )}
                  </div>

                  <div className="mt-6 grid gap-3 text-left md:grid-cols-2">
                    {PAYMENT_GATEWAYS.map((gateway) => {
                      const isSelected = selectedGateway === gateway.id;
                      return (
                        <button
                          key={gateway.id}
                          type="button"
                          disabled={!gateway.enabled}
                          onClick={() => {
                            if (!gateway.enabled) return;
                            resetMountedCheckout();
                            setSelectedGateway(gateway.id);
                            setCheckoutError("");
                          }}
                          className={[
                            "rounded-[22px] border px-5 py-4 text-left transition",
                            gateway.enabled
                              ? isSelected
                                ? "border-[#0f3460] bg-[#eef4fb] shadow-[0_12px_26px_rgba(15,52,96,0.12)]"
                                : "border-[#d7dfeb] bg-white hover:border-[#0f3460] hover:shadow-[0_12px_26px_rgba(15,52,96,0.08)]"
                              : "cursor-not-allowed border-[#e8edf3] bg-[#f7f9fc] text-[#8b97a7]",
                          ].join(" ")}
                        >
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-base font-semibold text-[#061c39]">{gateway.label}</span>
                            <span
                              className={[
                                "rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em]",
                                gateway.enabled
                                  ? isSelected
                                    ? "bg-[#0f3460] text-white"
                                    : "bg-[#eef4fb] text-[#4f6380]"
                                  : "bg-[#e8edf3] text-[#7a8798]",
                              ].join(" ")}
                            >
                              {gateway.status}
                            </span>
                          </div>
                          <p className="mt-2 text-sm leading-6 text-[#60738b]">{gateway.description}</p>
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={openCheckoutModal}
                    disabled={!selectedPlan}
                    className="mt-6 rounded-full bg-[#c98a2c] px-8 py-3 text-sm font-semibold text-[#061c39] transition hover:bg-[#d99b3d] disabled:cursor-not-allowed disabled:bg-[#e7d1ad] disabled:text-[#7b6a4f]"
                  >
                    {currentPlan ? "Open upgrade payment popup" : "Open centered payment popup"}
                  </button>

                  <p className="mt-4 text-xs leading-5 text-[#6d8098]">
                    Stripe is shown as the active gateway and the full payment form opens in a centered popup.
                  </p>
                </div>
              </>
            )
          )}
        </div>
      </div>

      {isCheckoutModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#061c39]/70 p-4 backdrop-blur-sm"
          onClick={closeCheckoutModal}
        >
          <div
            className="relative flex max-h-[92vh] w-full max-w-6xl flex-col overflow-hidden rounded-[34px] border border-white/20 bg-white shadow-[0_32px_120px_rgba(6,28,57,0.36)]"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              onClick={closeCheckoutModal}
              className="absolute right-5 top-5 z-10 rounded-full border border-[#d6deea] bg-white px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-[#29486d] transition hover:border-[#0f3460] hover:text-[#0f3460]"
            >
              Close
            </button>

            <div className="grid flex-1 gap-0 lg:grid-cols-[340px_minmax(0,1fr)]">
              <div className="border-b border-white/10 bg-[linear-gradient(180deg,#061c39_0%,#0f3460_55%,#1b5f8f_100%)] p-6 text-white lg:border-b-0 lg:border-r lg:border-r-white/10">
                <p className="text-xs font-semibold uppercase tracking-[0.24em] text-[#c9ddf7]">
                  Payment popup
                </p>
                <h3 className="mt-3 text-3xl font-bold">
                  {selectedPlanSummary?.planName || "Selected plan"}
                </h3>
                <p className="mt-2 text-sm leading-6 text-[#d3e6fb]">
                  {selectedPlanSummary
                    ? `${selectedPlanSummary.price} per ${selectedPlanSummary.cycle}`
                    : "Complete the buyer details and launch Stripe."}
                </p>

                <div className="mt-6 space-y-4 rounded-[24px] border border-white/10 bg-white/10 p-4">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#c9ddf7]">
                      Buyer type
                    </p>
                    <p className="mt-2 text-sm font-semibold text-white">{audienceConfig.label}</p>
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#c9ddf7]">
                      Selected gateway
                    </p>
                    <p className="mt-2 text-sm font-semibold text-white">
                      {PAYMENT_GATEWAYS.find((gateway) => gateway.id === selectedGateway)?.label || "Stripe"}
                    </p>
                  </div>
                  {selectedPlanSummary && (
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#c9ddf7]">
                        Rollout note
                      </p>
                      <p className="mt-2 text-sm leading-6 text-[#e2efff]">
                        {selectedPlanSummary.usageLabel}
                      </p>
                    </div>
                  )}
                </div>

                <div className="mt-6 rounded-[24px] border border-[#eadfca] bg-[#fff9ef] p-5 text-[#4b3513]">
                  <p className="text-sm font-semibold text-[#7a5315]">Stripe test card</p>
                  <div className="mt-3 space-y-2 text-sm">
                    <p>Card number: <span className="font-semibold">4242 4242 4242 4242</span></p>
                    <p>Expiry: Any future date</p>
                    <p>CVC: Any 3 digits</p>
                    <p>ZIP: Any valid ZIP code</p>
                  </div>
                </div>
              </div>

              <div className="max-h-[92vh] overflow-y-auto bg-[linear-gradient(180deg,#fffdf8_0%,#ffffff_46%,#f7fbff_100%)] p-6 md:p-8">
                <div className="mx-auto max-w-3xl">
                  <div className="mb-6">
                    <p className="text-xs font-semibold uppercase tracking-[0.24em] text-[#7f92ab]">
                      Buyer details
                    </p>
                    <h4 className="mt-2 text-3xl font-bold text-[#061c39]">
                      Complete payment in the center popup
                    </h4>
                    <p className="mt-2 text-sm leading-6 text-[#60738b]">
                      Stripe is visible as the active payment gateway below. Enter the buyer details,
                      then load the secure card form inside this popup.
                    </p>
                  </div>

                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="md:col-span-2">
                      <label className="mb-2 block text-sm font-semibold text-[#061c39]">
                        Payment gateway
                      </label>
                      <div className="grid gap-3 md:grid-cols-2">
                        {PAYMENT_GATEWAYS.map((gateway) => {
                          const isSelected = selectedGateway === gateway.id;
                          return (
                            <button
                              key={gateway.id}
                              type="button"
                              disabled={!gateway.enabled}
                              onClick={() => {
                                if (!gateway.enabled) return;
                                resetMountedCheckout();
                                setSelectedGateway(gateway.id);
                                setCheckoutError("");
                              }}
                              className={[
                                "rounded-[22px] border px-5 py-4 text-left transition",
                                gateway.enabled
                                  ? isSelected
                                    ? "border-[#0f3460] bg-[#eef4fb] shadow-[0_12px_26px_rgba(15,52,96,0.12)]"
                                    : "border-[#d7dfeb] bg-white hover:border-[#0f3460] hover:shadow-[0_12px_26px_rgba(15,52,96,0.08)]"
                                  : "cursor-not-allowed border-[#e8edf3] bg-[#f7f9fc] text-[#8b97a7]",
                              ].join(" ")}
                            >
                              <div className="flex items-center justify-between gap-3">
                                <span className="text-base font-semibold text-[#061c39]">{gateway.label}</span>
                                <span
                                  className={[
                                    "rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em]",
                                    gateway.enabled
                                      ? isSelected
                                        ? "bg-[#0f3460] text-white"
                                        : "bg-[#eef4fb] text-[#4f6380]"
                                      : "bg-[#e8edf3] text-[#7a8798]",
                                  ].join(" ")}
                                >
                                  {gateway.status}
                                </span>
                              </div>
                              <p className="mt-2 text-sm leading-6 text-[#60738b]">{gateway.description}</p>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <label htmlFor="stripe-demo-contact" className="mb-2 block text-sm font-semibold text-[#061c39]">
                        Buyer contact name
                      </label>
                      <input
                        id="stripe-demo-contact"
                        type="text"
                        value={contactName}
                        onChange={(event) => {
                          resetMountedCheckout();
                          setContactName(event.target.value);
                          setCheckoutError("");
                        }}
                        placeholder={buyerType === "company" ? "Taylor Operations" : "Jamie Loan Officer"}
                        className="w-full rounded-[18px] border border-[#dbe3ed] bg-white px-4 py-3 text-sm text-[#061c39] outline-none transition focus:border-[#0f3460]"
                      />
                    </div>

                    <div>
                      <label htmlFor="stripe-demo-email" className="mb-2 block text-sm font-semibold text-[#061c39]">
                        Billing email
                      </label>
                      <input
                        id="stripe-demo-email"
                        type="email"
                        value={billingEmail}
                        onChange={(event) => {
                          resetMountedCheckout();
                          setBillingEmail(event.target.value);
                          setCheckoutError("");
                        }}
                        placeholder={buyerType === "company" ? "finance@company.com" : "jamie@branch.com"}
                        className="w-full rounded-[18px] border border-[#dbe3ed] bg-white px-4 py-3 text-sm text-[#061c39] outline-none transition focus:border-[#0f3460]"
                      />
                    </div>

                    <div className="md:col-span-2">
                      <label htmlFor="stripe-demo-organization" className="mb-2 block text-sm font-semibold text-[#061c39]">
                        {audienceConfig.organizationLabel}
                      </label>
                      <input
                        id="stripe-demo-organization"
                        type="text"
                        value={organizationName}
                        onChange={(event) => {
                          resetMountedCheckout();
                          setOrganizationName(event.target.value);
                          setCheckoutError("");
                        }}
                        placeholder={buyerType === "company" ? "Apex Mortgage" : "Downtown Branch"}
                        className="w-full rounded-[18px] border border-[#dbe3ed] bg-white px-4 py-3 text-sm text-[#061c39] outline-none transition focus:border-[#0f3460]"
                      />
                    </div>
                  </div>

                  {checkoutError && (
                    <div className="mt-4 rounded-[18px] border border-[#f2c9c9] bg-[#fff4f4] px-4 py-3 text-sm text-[#a33a3a]">
                      {checkoutError}
                    </div>
                  )}

                  <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-[24px] border border-[#dbe3ed] bg-white p-5">
                    <div>
                      <p className="text-sm font-semibold text-[#061c39]">Secure card entry</p>
                      <p className="mt-1 text-xs leading-5 text-[#6d8098]">
                        The Stripe card form stays centered inside this popup.
                      </p>
                    </div>
                    <span
                      className={[
                        "rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em]",
                        embeddedCheckoutMounted
                          ? "bg-[#e8f5ec] text-[#1c6c3f]"
                          : "bg-[#eef4fb] text-[#4f6380]",
                      ].join(" ")}
                    >
                      {embeddedCheckoutMounted ? "Ready" : "Awaiting details"}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={handleCheckout}
                    disabled={startingCheckout || !selectedPlan}
                    className="mt-6 w-full rounded-full bg-[#c98a2c] px-5 py-3 text-sm font-semibold text-[#061c39] transition hover:bg-[#d99b3d] disabled:cursor-not-allowed disabled:bg-[#e7d1ad] disabled:text-[#7b6a4f]"
                  >
                    {startingCheckout
                      ? "Loading secure card form..."
                      : embeddedCheckoutMounted
                        ? "Reload secure card form"
                        : "Load secure card form"}
                  </button>

                  {!embeddedCheckoutMounted && (
                    <div className="mt-4 rounded-[18px] border border-dashed border-[#cad6e4] bg-[#f8fbfe] px-4 py-5 text-sm leading-6 text-[#5d718c]">
                      {stripeJsReady
                        ? "Stripe is selected. Click \"Load secure card form\" to show the payment UI in this popup."
                        : "Loading Stripe.js so the centered payment form can be mounted."}
                    </div>
                  )}

                  <div
                    id={EMBEDDED_CHECKOUT_CONTAINER_ID}
                    className={embeddedCheckoutMounted ? "mt-6 min-h-[420px]" : "hidden"}
                  />

                  <p className="mt-6 text-xs leading-5 text-[#6d8098]">
                    This payment popup uses Stripe embedded checkout with your backend&apos;s active plan
                    pricing. After payment completes, the app confirms the session and saves the payment
                    in Django admin.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
