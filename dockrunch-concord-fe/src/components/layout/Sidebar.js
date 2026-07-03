import { Fragment, useMemo } from "react";
import Link from "next/link";
import Image from "next/image";
import clientLogo from "@/assets/home/client-logo-new.jpg";
import styles from "@/styles/sidebar.module.css";
import { useAuth } from "@/context/AuthContext";
import { roleNames } from "@/utils/lib";
import { getUserDisplayName, getUserInitials } from "@/utils/userDisplay";
import { inter } from "@/utils/fonts";
import { usePathname } from "next/navigation";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faBars, faCaretLeft } from "@fortawesome/free-solid-svg-icons";
import useFaIcon from "@/hooks/useFaIcon";
import { Avatar, Badge, Divider, Group, Select, Stack, Text } from "@mantine/core";

const Sidebar = () => {
  const { user, sideBarOpen, setSideBarOpen, roleSelect } = useAuth();
  let pathname = usePathname() || "/";
  const FaIcon = useFaIcon();
  const activeRoleValue = user?.activeRole || user?.role?.[0] || "";
  const userDisplayName = getUserDisplayName(user);
  const userInitials = getUserInitials(user);
  const referredByDisplayName = getUserDisplayName(user?.referred_by, 'your loan officer');
  const canViewSubscription = ["client_admin", "dokrunch_admin"].includes(
    activeRoleValue
  );

  const menusWithSubscription = useMemo(() => {
    const baseMenus = Array.isArray(user?.menus) ? [...user.menus] : [];
    const hasSubscriptionMenu = baseMenus.some(
      (menu) => menu?.url === "/subscription"
    );

    if (canViewSubscription && !hasSubscriptionMenu) {
      baseMenus.push({
        name: "Subscription & Billing",
        url: "/subscription",
        icon: "credit-card",
        category: "Settings",
      });
    }

    return baseMenus;
  }, [user?.menus, canViewSubscription]);

  const menuCategory = menusWithSubscription?.reduce((acc, menu) => {
    if (menu.parent) return acc;
    const categoryName = menu.category || "General";

    if (!acc[categoryName]) {
      acc[categoryName] = [];
    }

    acc[categoryName].push(menu);
    return acc;
  }, {});

  const isActive = (path) => {
    if (path === "/" && pathname === "/") return styles.active;

    if (
      path !== "/" &&
      (pathname === path || pathname.startsWith(`${path}/`))
    ) {
      return styles.active;
    }

    return "";
  };

  const logoToDisplay = user?.company_logo || clientLogo;
  const hasMultipleRoles = (user?.role?.length || 0) > 1;

  return (
    <div
      id="sidebar"
      className={`${inter.className} ${
        !sideBarOpen ? styles.collapsed : " "
      }  `}
      style={
        sideBarOpen
          ? { width: "250px", minWidth: "250px", flex: "0 0 250px" }
          : { width: "70px", minWidth: "70px", flex: "0 0 70px" }
      }
    >
      <div className={styles.brandRow}>
        {sideBarOpen && (
          <div className={styles.logoFrame}>
            <div className={styles.logoImageWrap}>
              <Image
                src={logoToDisplay}
                fill
                sizes="170px"
                alt="logo"
                className={styles.logoImage}
                priority
              />
            </div>
          </div>
        )}

        <button
          onClick={() => setSideBarOpen(!sideBarOpen)}
          className={styles.toggleButton}
          aria-label={sideBarOpen ? "Collapse sidebar" : "Expand sidebar"}
        >
          <FontAwesomeIcon
            icon={sideBarOpen ? faBars : faCaretLeft}
            className={styles.toggleIcon}
          />
        </button>
      </div>

      <div className={`${styles.menu}`}>
        {menuCategory &&
          Object.entries(menuCategory).map(([category, menus]) => (
            <Fragment key={category}>
              {sideBarOpen && (
                <div className={styles.categoryLabel}>{category}</div>
              )}

              {menus.map((menu, idx) => (
                <Link
                  key={`${category}-${idx}`}
                  href={menu.url || "/"}
                  className={isActive(menu.url || "/")}
                  title={!sideBarOpen ? menu.name : ""}
                >
                  <FaIcon iconName={menu.icon || "circle"} />
                  {sideBarOpen && <span>{menu.name}</span>}
                </Link>
              ))}
            </Fragment>
          ))}
      </div>

      {sideBarOpen && (
        <div className={`${styles.footer} `}>
          <Stack gap={10}>
            <Group gap={10} align="center" wrap="nowrap">
              <Avatar
                size={35}
                radius="xl"
                style={{
                  backgroundColor: "var(--primary)",
                  // color: "var(--button-text)",
                }}
                color="var(--light)"
              >
                {userInitials}
              </Avatar>
              <Stack gap={0} style={{ minWidth: 0 }}>
                <Text size="sm" fw={600} className={styles.userName} truncate>
                  {userDisplayName}
                </Text>
                <Badge
                  variant="light"
                  radius="sm"
                  size="sm"
                  w="fit-content"
                  style={{
                    backgroundColor: "color-mix(in srgb, var(--light) 70%, transparent)",
                    color: "var(--primary)",
                  }}
                >
                  {roleNames[activeRoleValue] || activeRoleValue}
                </Badge>
              </Stack>
            </Group>

            {hasMultipleRoles && (
              <Select
                label="Switch Role"
                placeholder="Select role"
                value={activeRoleValue}
                onChange={(value) => value && roleSelect(value)}
                data={user?.role?.map((role) => ({
                  value: role,
                  label: roleNames[role] || role,
                }))}
                radius="md"
                size="sm"
                searchable={false}
                nothingFoundMessage="No roles found"
                className="w-full"
                comboboxProps={{ withinPortal: true, zIndex: 4000 }}
                styles={{
                  root: {
                    width: "100%",
                  },
                  dropdown: {
                    maxWidth: "100%",
                  },
                  label: {
                    fontSize: "11px",
                    fontWeight: 700,
                    textTransform: "uppercase",
                    letterSpacing: "0.05em",
                    marginBottom: "6px",
                  },
                  input: {
                    fontWeight: 500,
                    width: "100%",
                  },
                }}
              />
            )}

            {user?.activeRole === "loan_applicant" && user?.referred_by ? (
              <Text size="xs" className={styles.userRole}  style={{
                // backgroundColor: "var(--light)",
                color: "var(--button-text)"
              }}>
                Loan Officer: {referredByDisplayName}
              </Text>
            ) : null}

            <Divider size="xs" />
            <Text size="sm" className={styles.poweredBy}>
              Powered by DoKrunch from aurus.ai
            </Text>
          </Stack>
        </div>
      )}
    </div>
  );
};

export default Sidebar;
