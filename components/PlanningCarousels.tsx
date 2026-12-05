import { useRouter } from "expo-router";
import React from "react";
import { useBuckets } from "../src/budget/useBuckets";
import { planningCards } from "../src/budget/dashboard";
import { money, type Wallet } from "../src/budget/ledger";
import { HomeStageView, MotionReveal } from "../src/motion/Motion";
import type { ThemeId, ThemeMode, ThemePalette } from "../src/theme";
import type { PeopleDirectory } from "./BudgetPeople";
import { BudgetLoading } from "./BudgetUI";
import {
    HomeCarousel,
    type HomeCard,
    type HomeCarouselEmptyState,
} from "./HomeCarousel";
import { TutorialTarget } from "./SmartCoachTutorialLayer";

export function PlanningCarousels({
  wallet,
  theme,
  themeMode,
  themePreference,
  people,
  error,
  retry,
  showSavings = true,
  showBudgets = false,
  autoAdjustLayout = false,
  tutorialScrollRef,
  tutorialScrollOffsetRef,
}: {
  wallet: Wallet | null;
  theme: ThemePalette;
  themeMode: ThemeMode;
  themePreference: ThemeId;
  trackedBudgetSpending?: Record<string, number>;
  people: PeopleDirectory;
  error: string | null;
  retry: () => void;
  showSavings?: boolean;
  showBudgets?: boolean;
  autoAdjustLayout?: boolean;
  tutorialScrollRef?: React.RefObject<any>;
  tutorialScrollOffsetRef?: React.RefObject<number>;
}) {
  const router = useRouter(), bucketState = useBuckets();
  if (!wallet || (error && error !== wallet.planningErrors?.budget))
    return (
      <HomeStageView stage="planning" style={{ marginTop: 20 }}>
        <MotionReveal>
          <BudgetLoading theme={theme} error={error} retry={retry} />
        </MotionReveal>
      </HomeStageView>
    );
  const plans = planningCards(wallet);

  const ajo: HomeCard[] = plans.ajo.map((card) => ({
    id: card.id,
    title: card.title,
    icon: "people-outline",
    text:
      card.detail +
      ". " +
      (card.subtitle === "Next to receive"
        ? "Next: " + (people.resolve(card.tag).displayName || "@" + card.tag)
        : card.subtitle) +
      ".",
    onPress: () =>
      router.push({ pathname: "/ajo-details", params: { id: card.id } }),
  }));

  const goals = (wallet.savings || []).filter(
    (goal) => goal.kind === "personal" && goal.status !== "archived",
  );
  const savings: HomeCard[] = goals.map((goal) => ({
    id: goal.id,
    title: goal.name,
    icon: "wallet-outline",
    text: `${money(goal.saved)} saved toward ${money(goal.target)}.${goal.status === "completed" ? " Goal completed." : ""}`,
    onPress: () =>
      router.push({
        pathname:
          goal.kind === "joint" ? "/joint-savings-details" : "/savings-details",
        params: { id: goal.id },
      }),
  }));

  const budgets: HomeCard[] = [
    ...(bucketState.snapshot?.buckets || []).filter(b => b.status === "active").map(b => ({
      id: b.id, title: b.name, text: money(b.availableKobo) + " available to spend.",
      icon: "pie-chart-outline" as const,
      onPress: () => router.push({ pathname: "/budget-details" as const, params: { id: b.id } }),
    })),
    ...bucketState.drafts.map(draft => ({
      id: draft.id, title: draft.name, text: money(draft.amountKobo) + " planned. Unfunded draft.",
      icon: "pie-chart-outline" as const,
      onPress: () => router.push({ pathname: "/budget-details" as const, params: { id: draft.id } }),
    })),
  ];

  const joint: HomeCard[] = plans.joint.map(card => ({
    id: card.id,
    title: card.title,
    text: card.amount + " recorded · " + card.subtitle,
    icon: "people-outline",
    onPress: () => router.push({ pathname: "/joint-savings-details", params: { id: card.id } }),
  }));
  const jointEmpty: HomeCarouselEmptyState = {
    icon: "people-outline",
    title: "A shared goal, together",
    message: "Joint savings is coming soon. Explore your space for shared goals.",
    actionLabel: "Explore joint savings",
    onAction: () => router.push("/joint-savings"),
  };

  const ajoEmpty: HomeCarouselEmptyState = {
    icon: "people-outline",
    title: "No active Ajo groups",
    message: "Start a rotating savings circle with friends or family.",
    actionLabel: "Create group",
    onAction: () => router.push("/ajo"),
  };
  const savingsEmpty: HomeCarouselEmptyState = {
    icon: "wallet-outline",
    title: "No savings goals yet",
    message: "Set a goal and track your progress toward it.",
    actionLabel: "Add goal",
    onAction: () => router.push("/add-savings"),
  };
  const budgetsEmpty: HomeCarouselEmptyState = {
    icon: "pie-chart-outline",
    title: "No active budgets",
    message: "Give your spending money a purpose. Create your first bucket.",
    actionLabel: "Add budget",
    onAction: () => router.push("/add-budget"),
  };

  type Section = {
    id: string;
    title: string;
    link: string;
    route: "/ajo" | "/savingsprogress" | "/joint-savings" | "/budgetspending";
    cards: HomeCard[];
    emptyState: HomeCarouselEmptyState;
    visible: boolean;
    stage: "planning" | "savings" | "budgets";
  };

  const sections: Section[] = [
    {
      id: "ajo",
      title: "Ajo group activity",
      link: "Open Ajo",
      route: "/ajo" as const,
      cards: ajo,
      emptyState: ajoEmpty,
      visible: true,
      stage: "planning" as const,
    },
    {
      id: "savings",
      title: "Personal savings",
      link: "View goals",
      route: "/savingsprogress" as const,
      cards: savings,
      emptyState: savingsEmpty,
      visible: showSavings,
      stage: "savings" as const,
    },
    {
      id: "joint",
      title: "Joint savings",
      link: "View shared goals",
      route: "/joint-savings" as const,
      cards: joint,
      emptyState: jointEmpty,
      visible: showSavings,
      stage: "savings" as const,
    },
    {
      id: "budgets",
      title: "Budgets",
      link: "View budgets",
      route: "/budgetspending" as const,
      cards: budgets,
      emptyState: budgetsEmpty,
      visible: showBudgets,
      stage: "budgets" as const,
    },
  ].filter((s) => s.visible);

  if (autoAdjustLayout)
    sections.sort((a, b) => b.cards.length - a.cards.length);

  return (
    <>
      {sections.map((section) => {
        const sectionError = section.id === "budgets" ? bucketState.error
          : section.id === "ajo" ? wallet.planningErrors?.ajo
          : section.id === "savings" ? wallet.planningErrors?.savings : undefined;
        const carousel = (
          <HomeStageView stage={section.stage}>
            {sectionError || (section.id === "budgets" && bucketState.loading) ? <BudgetLoading theme={theme} error={sectionError ?? null} retry={section.id === "budgets" ? bucketState.reload : retry} /> : <HomeCarousel
              title={section.title}
              link={section.link}
              onViewAll={() => router.push(section.route)}
              cards={section.cards}
              emptyState={section.emptyState}
              theme={theme}
              themeMode={themeMode}
              themePreference={themePreference}
              interval={6000}
            />}
          </HomeStageView>
        );
        return section.id === "budgets" ? (
          <TutorialTarget
            key={section.id}
            id="home-budgets"
            scrollRef={tutorialScrollRef}
            scrollOffsetRef={tutorialScrollOffsetRef}
          >
            {carousel}
          </TutorialTarget>
        ) : (
          <React.Fragment key={section.id}>{carousel}</React.Fragment>
        );
      })}
    </>
  );
}
