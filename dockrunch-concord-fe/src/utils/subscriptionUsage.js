export const SUBSCRIPTION_USAGE_REFRESH_EVENT = "subscription-usage-refresh";

export const dispatchSubscriptionUsageRefresh = () => {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(SUBSCRIPTION_USAGE_REFRESH_EVENT));
};
