import { useAuth } from "@/context/AuthContext";
import { useTheme } from "@/context/ThemeContext";
import { API } from "@/utils/API";
import { SUBSCRIPTION_USAGE_REFRESH_EVENT } from "@/utils/subscriptionUsage";
import { getUserInitials } from "@/utils/userDisplay";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import {
  faSignOutAlt,
  faSearch,
  faFont,
  faArrowLeft,
  faChartSimple,
  faBug,
  faPalette 
} from "@fortawesome/free-solid-svg-icons";
import { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/router";
import BugReportDialog from "@/components/shared/BugReportDialog";
import { inter } from "@/utils/fonts";
import styles from '@/styles/header.module.css';
import NotificationPanel from "@/components/shared/NotificationPanel";
import { BellIcon } from "lucide-react";
import { Badge, Group, Stack, Text } from "@mantine/core";

const SUBSCRIPTION_BILLING_ENDPOINTS = [
  "/pricing/subscription-billing/",
  "/subscription-billing/",
];

const normalizeCreditSummary = (source = {}) => {
  const metrics = source?.metrics || source?.usage_metrics || {};
  const usageContext = source?.usage_context || source?.usageContext || {};
  const limits = usageContext?.limits || {};
  const limit = Number(
    metrics?.documentCreditsLimit
    ?? limits?.max_loan_applications
    ?? limits?.document_credits_per_month
  );
  const used = Number(
    metrics?.documentCreditsUsed
    ?? usageContext?.current_document_credits
    ?? usageContext?.current_loan_applications
  );
  const explicitRemaining = Number(metrics?.documentCreditsRemaining);
  const remaining = Number.isFinite(explicitRemaining)
    ? explicitRemaining
    : Number.isFinite(limit) && Number.isFinite(used)
      ? Math.max(limit - used, 0)
      : null;

  if (!Number.isFinite(limit) && !Number.isFinite(used) && !Number.isFinite(remaining)) {
    return null;
  }

  return {
    limit: Number.isFinite(limit) ? limit : null,
    used: Number.isFinite(used) ? used : 0,
    remaining: Number.isFinite(remaining) ? remaining : null,
  };
};

const getUserCreditSummary = (user) => normalizeCreditSummary({
  usage_metrics: user?.subscription_context?.usage_metrics,
  usage_context: user?.subscription_context?.usage_context,
});

const Header = ({
  title,
  backButton,
  showChartsToggle,
  onToggleCharts,
  isChartsVisible,
  onToggleChat,
  isChatVisible,
  toggleTheme,
  colorScheme,
}) => {
  const router = useRouter();
  const { user, logout } = useAuth();
  const { theme, switchTheme } = useTheme();
  const [isOpen, setIsOpen] = useState(null);
  const [showBugDialog, setShowBugDialog] = useState(false);
  const [notificationModel, setNotificationModel] = useState(false);
  const [notificationCount, setNotificationCount] = useState(0);
  const [creditSummary, setCreditSummary] = useState(() => getUserCreditSummary(user));
  const [creditSummaryLoading, setCreditSummaryLoading] = useState(false);
  const currentTheme = theme;  
  const dropdownRef1 = useRef(null);
  const dropdownRef2 = useRef(null);
  const notificationWrapperRef = useRef(null);
  const activeRole = user?.activeRole || user?.role?.[0] || null;
  const canShowCreditSummary = Boolean(user) && activeRole !== "loan_applicant";
  const userInitials = getUserInitials(user);

  const count = notificationCount;

  // const setTheme = (theme) => {
  //   if (theme === "light") {
  //     document.documentElement.classList.remove("dark");
  //   } else {
  //     document.documentElement.classList.add("dark");
  //   }
  //   if (typeof toggleTheme === "function") toggleTheme();
  //   setIsOpen(null);
  // };
const setTheme = (themeName) => {
  switchTheme(themeName);
  setIsOpen(null);
};

  const refreshCreditSummary = useCallback(async () => {
    if (!canShowCreditSummary) {
      setCreditSummary(null);
      return;
    }

    setCreditSummaryLoading(true);
    try {
      let nextSummary = null;
      for (const endpoint of SUBSCRIPTION_BILLING_ENDPOINTS) {
        try {
          const response = await API.get(endpoint, {
            params: { _ts: Date.now() },
          });
          nextSummary = normalizeCreditSummary(response?.data || {});
          if (nextSummary) {
            break;
          }
        } catch (_error) {
          // Try next billing endpoint.
        }
      }

      setCreditSummary(nextSummary || getUserCreditSummary(user));
    } finally {
      setCreditSummaryLoading(false);
    }
  }, [canShowCreditSummary, user]);



  const setFontSize = (size) => {
    console.log(`Font size changed to: ${size}`);
    setIsOpen(null);
  };

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (
        dropdownRef1.current &&
        !dropdownRef1.current.contains(event.target) &&
        dropdownRef2.current &&
        !dropdownRef2.current.contains(event.target)
      ) {
        setIsOpen(null);
      }
    };
    if (isOpen) document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isOpen]);

useEffect(() => {
  const handleClickOutside = (event) => {
    if (
      notificationWrapperRef.current &&
      !notificationWrapperRef.current.contains(event.target)
    ) {
      setNotificationModel(false);
    }
  };

  if (notificationModel) {
    document.addEventListener("mousedown", handleClickOutside);
  }

  return () => {
    document.removeEventListener("mousedown", handleClickOutside);
  };
}, [notificationModel]);

useEffect(() => {
  setCreditSummary(getUserCreditSummary(user));
}, [user]);

useEffect(() => {
  refreshCreditSummary();
}, [refreshCreditSummary]);

useEffect(() => {
  if (typeof window === "undefined") return undefined;

  const handleUsageRefresh = () => {
    refreshCreditSummary();
  };

  window.addEventListener(SUBSCRIPTION_USAGE_REFRESH_EVENT, handleUsageRefresh);
  return () => {
    window.removeEventListener(SUBSCRIPTION_USAGE_REFRESH_EVENT, handleUsageRefresh);
  };
}, [refreshCreditSummary]);


    // ${
    //       colorScheme === "dark"
    //         ? "bg-gray-900 text-white"
    //         : "bg-[rgba(207,221,240,0.5)] text-gray-900"
    //     }

  return (
    <>
      <header
        className={`w-full inline-flex justify-between items-center sticky top-0 z-10 h-[var(--navbarHeight)] 
        border-b border-[var(--border-color)] px-6 py-4 backdrop-blur-md transition
      
        ${inter.className}`}
      >
        {/* Left Side Logo / Back & Title */}
        <Group align="center" gap="sm" wrap="nowrap">
          {backButton && (
            <button
              onClick={() => router.back()}
              className="flex items-center gap-2 text-sm px-3 py-2 rounded bg-[var(--primary)] text-white "
            >
              <FontAwesomeIcon icon={faArrowLeft} />
              Back
            </button>
          )}
          <Stack gap={0} style={{ minWidth: 0 }}>

             <Text fw={700} size="xl" lh={1.2} truncate style={{color: "var(--primary)"}}>
              {title}
            </Text>
          
            <div className=" flex flex-col justify-start items-start text-center">
              <h2 className=" text-[13px] text-center"
              style={{
                color: "var(--primary)",
              }}
            >
            Organization: {user?.company_name || "DoKrunch"} 
            </h2>
            <h1  className=" text-[10px] text-center"
             style={{
                // width: "fit-content",
                // backgroundColor: "color-mix(in srgb, var(--primary) 12%, transparent)",
                color: "var(--primary)",
              }}
            >
               Powered by DoKrunch from aurus.ai
            </h1>
            </div>

             
          </Stack>
        </Group>

        {/* Right Side Actions */}
        <div className="flex items-center gap-4">
          {/* Search Input */}
          <div className="relative">
            <FontAwesomeIcon
              icon={faSearch}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500"
            />
            <input
              type="text"
              placeholder="Search loans..."
              className="pl-10 pr-4 py-2 border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-800
              rounded-md text-sm text-gray-900 dark:text-white focus:outline-none"
            />
          </div>

          {/* Chart Toggle */}
          {showChartsToggle && (
            <button
              onClick={onToggleCharts}
              className={`w-10 h-10 flex items-center justify-center border rounded-md 
                ${
                  isChartsVisible
                    ? "bg-[var(--primary)] text-white"
                    : "text-gray-600 dark:text-gray-300 border-gray-300 dark:border-gray-700"
                } hover:bg-[var(--secondary)] hover:text-[var(--primary)] transition`}
            >
              <FontAwesomeIcon icon={faChartSimple} />
            </button>
          )}

          {canShowCreditSummary && (
            <div className="hidden lg:flex items-center rounded-md border border-[var(--border-color)] bg-white/70 px-3 py-2">
              <Stack gap={0}>
                <Text size="10px" c="dimmed" tt="uppercase" fw={700}>
                  Document Credits
                </Text>
                <Text size="sm" fw={700} style={{ color: "var(--primary)" }}>
                  {creditSummaryLoading
                    ? "Loading..."
                    : !creditSummary
                      ? "--"
                      : creditSummary.remaining === null
                      ? "No cap"
                      : `${creditSummary.remaining.toLocaleString("en-US")} left`}
                </Text>
              </Stack>
            </div>
          )}

          {/* Chat Button */}
          <button
            className="px-4 py-2 text-sm bg-[var(--primary)] text-white rounded hover:bg-[var(--secondary)] hover:text-[var(--primary)] transition"
            onClick={onToggleChat}
          >
            Try Cortus
          </button>

          {/* Bug Report */}
          <button
            className="w-10 h-10 flex items-center justify-center"
            onClick={() => setShowBugDialog(true)}
            title="Report Issue"
          >
            <FontAwesomeIcon icon={faBug} className=" text-danger " />
          </button>

          {/* Theme Selector */}
          <div className="relative " ref={dropdownRef1}>
            <div>
              <button
            							className={styles.themeBtn}
							title="Change Theme"
              onClick={() =>
                setIsOpen((prev) => (prev === "theme" ? null : "theme"))
              }
              // className="text-xl"
            >
      				<svg
								xmlns="http://www.w3.org/2000/svg"
								viewBox="0 0 512 512"
							>
								<defs>
									<linearGradient id="colorfulGradient" x1="0%" y1="0%" x2="100%" y2="100%">
										<stop offset="0%" stopColor="#ff5e62" />
										<stop offset="25%" stopColor="#ff9966" />
										<stop offset="50%" stopColor="#ffcc33" />
										<stop offset="75%" stopColor="#33cc99" />
										<stop offset="100%" stopColor="#3399ff" />
									</linearGradient>
								</defs>
								<path fill="url(#colorfulGradient)" d="M512 256c0 .9 0 1.8 0 2.7c-.4 36.5-33.6 61.3-70.1 61.3L344 320c-26.5 0-48 21.5-48 48c0 3.4 .4 6.7 1 9.9c2.1 10.2 6.5 20 10.8 29.9c6.1 13.8 12.1 27.5 12.1 42c0 31.8-21.6 60.7-53.4 62c-3.5 .1-7 .2-10.6 .2C114.6 512 0 397.4 0 256S114.6 0 256 0S512 114.6 512 256zM128 288a32 32 0 1 0 -64 0 32 32 0 1 0 64 0zm0-96a32 32 0 1 0 0-64 32 32 0 1 0 0 64zM288 96a32 32 0 1 0 -64 0 32 32 0 1 0 64 0zm96 96a32 32 0 1 0 0-64 32 32 0 1 0 0 64z" />
							</svg>
              
            </button>
            </div>
            {isOpen === "theme" && (
  <div className="absolute z-20 right-0 mt-2 w-40 bg-white dark:bg-inherit border border-gray-300 dark:border-gray-700 rounded shadow-lg">
    {["light", "dark", "financial"].map((themeName) => (
      <div
        key={themeName}
        onClick={() => setTheme(themeName)}
        className="flex items-center px-4 py-2 cursor-pointer "
      >
        {/* Color Indicator */}
        <span
          className={`w-4 h-4 rounded-full mr-3
            ${themeName === "light" ? "bg-gray-200" : ""}
            ${themeName === "dark" ? "bg-gray-900 border border-gray-600" : ""}
            ${themeName === "financial" ? "bg-green-600" : ""}
          `}
        ></span>

        {/* Theme Name */}
        <span className="flex-1 capitalize text-black">{themeName}</span>

        {/* Active Checkmark */}
        {currentTheme === themeName && (
          <span className="text-green-600 font-bold">✓</span>
        )}
      </div>
    ))}
  </div>
)}

          </div>

          {/* Font Selector */}
          <div className="relative" ref={dropdownRef2}>
            <button
              onClick={() =>
                setIsOpen((prev) => (prev === "font" ? null : "font"))
              }
              className="text-lg"
            >
              <FontAwesomeIcon icon={faFont} />
            </button>
            {isOpen === "font" && (
              <div className="absolute right-0 mt-2 w-32 bg-white dark:bg-gray-800 border border-gray-300 dark:border-gray-700 rounded shadow-lg">
                {["small", "medium", "large"].map((size) => (
                  <div
                    key={size}
                    onClick={() => setFontSize(size)}
                    className="px-4 py-2 cursor-pointer hover:bg-gray-100 dark:hover:bg-gray-700"
                  >
                    {size.charAt(0).toUpperCase() + size.slice(1)}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Notifications */}
          <div
            ref={notificationWrapperRef}
            style={{ background: 'inherit' }}
            className={`relative ${notificationModel ? ' p-1 rounded-md' : ''}`}
          >
            <button
              type="button"
              className="cursor-pointer"
              onClick={() => setNotificationModel((prev) => !prev)}
              aria-label="Toggle notifications"
            >
              <BellIcon className="text-gray-600 dark:text-gray-300 text-xl hover:scale-110 transition-transform duration-200" />
            </button>
            {count > 0 && (
              <span className="absolute -top-1 -right-2 bg-red-500 text-white text-xs w-[16px] h-[16px] rounded-full flex items-center justify-center">
                {count}
              </span>
            )}

            <div
              className={`absolute w-[400px] top-10 -right-[1px] z-50 transition-all duration-200 ${
                notificationModel
                  ? "opacity-100 visible pointer-events-auto"
                  : "opacity-0 invisible pointer-events-none"
              }`}
            >
              <NotificationPanel
                title="Live Notifications"
                isOpen={notificationModel}
                onUnreadCountChange={setNotificationCount}
                onClose={() => setNotificationModel(false)}
              />
            </div>
          </div>

          {/* Avatar */}
          <div className="w-8 h-8 bg-[var(--primary)] text-white rounded-full flex items-center justify-center font-semibold">
            {userInitials}
          </div>

          {/* Logout */}
          <FontAwesomeIcon
            icon={faSignOutAlt}
            onClick={async () => await logout()}
            className="text-gray-600 dark:text-gray-300 hover:text-red-500 cursor-pointer"
          />
        </div>
      </header>

      {showBugDialog && (
        <BugReportDialog onClose={() => setShowBugDialog(false)} />
      )}

     

    </>
  );
};

export default Header;
