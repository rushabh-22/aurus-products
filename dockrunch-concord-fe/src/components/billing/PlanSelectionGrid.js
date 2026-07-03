import { Badge, Button, Card, Group, SimpleGrid, Stack, Text, ThemeIcon } from "@mantine/core";
import { Check } from "lucide-react";

import styles from "@/styles/subscription.module.css";

const defaultActionLabel = (_plan, { selected, isCurrent }) => {
  if (selected) return "Selected";
  if (isCurrent) return "Current Plan";
  return "Select Plan";
};

const PlanSelectionGrid = ({
  plans = [],
  selectedPlanId,
  currentPlanId = null,
  onSelect,
  getActionLabel = defaultActionLabel,
  emptyText = "",
  ariaLabel = "Available plans",
}) => {
  if (!Array.isArray(plans) || plans.length === 0) {
    return emptyText ? (
      <Text size="sm" c="dimmed">
        {emptyText}
      </Text>
    ) : null;
  }

  return (
    <SimpleGrid cols={{ base: 1, md: 3 }} className={styles.planGrid} role="radiogroup" aria-label={ariaLabel}>
      {plans.map((plan) => {
        const selected = selectedPlanId === plan.id;
        const isCurrentPlan = currentPlanId === plan.id;
        const cardDisabled = !!plan.disabled;
        const planCardClassName = [
          styles.planCard,
          isCurrentPlan ? styles.currentPlanCard : "",
          selected ? styles.selectedPlanCard : "",
        ].filter(Boolean).join(" ");
        const planButtonClassName = [
          styles.planSelectBtn,
          !selected ? styles.brandBtnLight : "",
          selected
            ? styles.planSelectBtnSelected
            : isCurrentPlan
              ? styles.planSelectBtnCurrent
              : styles.planSelectBtnIdle,
        ].filter(Boolean).join(" ");

        const selectPlan = () => {
          if (cardDisabled || typeof onSelect !== "function") return;
          onSelect(plan.id);
        };

        return (
          <Card
            key={plan.id}
            withBorder
            radius="lg"
            p="md"
            className={planCardClassName}
            role="radio"
            aria-checked={selected}
            tabIndex={cardDisabled ? -1 : 0}
            onClick={selectPlan}
            onKeyDown={(event) => {
              if (cardDisabled) return;
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                selectPlan();
              }
            }}
          >
            <Group justify="space-between" align="flex-start" mb="sm" wrap="nowrap" className={styles.planCardHeader}>
              <div className={styles.planHeading}>
                <Group gap="xs" wrap="wrap">
                  <Text fw={800} size="lg">{plan.name}</Text>
                  {plan.isFeatured && (
                    <Badge variant="light" className={styles.brandBadge}>
                      {plan.featuredLabel || "Featured"}
                    </Badge>
                  )}
                  {plan.secondaryBadgeLabel && (
                    <Badge variant="light" className={styles.planDiscountBadge}>
                      {plan.secondaryBadgeLabel}
                    </Badge>
                  )}
                </Group>
                {plan.description && (
                  <Text size="sm" c="dimmed" mt={4}>
                    {plan.description}
                  </Text>
                )}
              </div>
              <div className={styles.planCardState}>
                {selected ? (
                  <Badge className={styles.brandBadge}>{plan.selectedBadgeLabel || "Selected"}</Badge>
                ) : isCurrentPlan ? (
                  <Badge variant="light" className={styles.brandBadge}>
                    {plan.currentBadgeLabel || "Current"}
                  </Badge>
                ) : null}
                {plan.discountPercent > 0 && (
                  <Badge variant="light" className={styles.planDiscountBadge}>
                    Save {plan.discountPercent}%
                  </Badge>
                )}
                <ThemeIcon
                  radius="xl"
                  size={28}
                  variant={selected ? "filled" : "light"}
                  className={selected ? styles.planSelectionIconActive : styles.planSelectionIcon}
                >
                  <Check size={14} />
                </ThemeIcon>
              </div>
            </Group>

            <div className={styles.planPriceBlock}>
              <Group align="flex-end" gap={8} wrap="nowrap">
                <Text fw={900} size="2rem" lh={1}>
                  ${Math.round(Number(plan.price) || 0).toLocaleString("en-US")}
                </Text>
                <Text size="sm" c="dimmed" mb={4}>
                  / {plan.priceUnit || "mo"}
                </Text>
              </Group>
              {plan.priceHint && (
                <Text size="xs" c="dimmed" className={styles.planPriceHint}>
                  {plan.priceHint}
                </Text>
              )}
              {plan.discountText && (
                <Text size="xs" className={styles.planDiscountText}>
                  {plan.discountText}
                </Text>
              )}
            </div>

            {plan.monthlyEquivalentText && (
              <Text size="xs" c="dimmed" mb="md" className={styles.planMetaText}>
                {plan.monthlyEquivalentText}
              </Text>
            )}

            {plan.includedSeatsLabel && (
              <Text size="xs" className={styles.planSeatPill}>
                {plan.includedSeatsLabel}
              </Text>
            )}

            {(Array.isArray(plan.features) && plan.features.length > 0) && (
              <Stack gap={8} mb="md" className={styles.planFeatureList}>
                {plan.features.map((feature) => (
                  <Group key={`${plan.id}-${feature}`} gap={8} align="flex-start" wrap="nowrap" className={styles.planFeatureItem}>
                    <ThemeIcon radius="xl" size={18} variant="light" className={styles.planFeatureIcon}>
                      <Check size={11} />
                    </ThemeIcon>
                    <Text size="xs" c="dimmed">{feature}</Text>
                  </Group>
                ))}
              </Stack>
            )}

            <Button
              variant={selected ? "filled" : "light"}
              fullWidth
              disabled={cardDisabled}
              onClick={(event) => {
                event.stopPropagation();
                selectPlan();
              }}
              className={planButtonClassName}
            >
              {getActionLabel(plan, { selected, isCurrent: isCurrentPlan })}
            </Button>
          </Card>
        );
      })}
    </SimpleGrid>
  );
};

export default PlanSelectionGrid;
