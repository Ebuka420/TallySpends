import { prepareSelectionFeedback } from "../../src/feedback/selection";
import { Ionicons } from "@expo/vector-icons";
import Animated, {
    useAnimatedStyle,
} from "react-native-reanimated";
import { TutorialTarget } from "../../components/SmartCoachTutorialLayer";
import {
    MotionPressable,
    useHomeStage,
    useMotionReduced,
} from "../../src/motion/Motion";
import { MOTION } from "../../src/motion/tokens";
import { TAB_BAR_HEIGHT, TAB_BAR_PADDING, tabBarColors, tabBarMetrics } from "../../src/navigation/tabBarAppearance";
import { useSlidingSelection } from "../../src/navigation/useSlidingSelection";
import { Tabs } from "expo-router";
import React from "react";
import {
    Keyboard,
    StyleSheet,
    useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { usePreferences } from "../../src/settings";
import { useAppStore } from "../../src/store";

function CustomTabBar({
  state,
  descriptors,
  emitter,
  navigateToTab,
  theme,
  tabBarAlpha,
}: any) {
  const reduced = useMotionReduced();
  const entrance = useHomeStage("navigation", "fade");
  const insets = useSafeAreaInsets();
  const {
    values: { curvedTabBar, tabBarShade },
  } = usePreferences();
  const colors = tabBarColors(theme, tabBarShade, tabBarAlpha);
  const [keyboardVisible, setKeyboardVisible] = React.useState(false);
  React.useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", () =>
      setKeyboardVisible(true),
    );
    const hide = Keyboard.addListener("keyboardDidHide", () =>
      setKeyboardVisible(false),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const { width: screenWidth } = useWindowDimensions();
  const { width: containerWidth, tabWidth, selectionSize, selectionTop } = tabBarMetrics(screenWidth - insets.left - insets.right, state.routes.length);
  const padding = TAB_BAR_PADDING;
  const selection = useSlidingSelection(state.index, state.routes.length, tabWidth, next => {
    const route = state.routes[next];
    if (!route) return false;
    const event = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
    if (event.defaultPrevented) return false;
    if (next !== state.index) navigateToTab(route.key);
    return true;
  });
  const slideAnim = selection.position;

  const indicatorStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: slideAnim.value * tabWidth }],
  }));

  if (keyboardVisible) return null;
  return (
    <Animated.View
      {...selection.panHandlers}
      style={[
        styles.tabBarContainer,
        entrance,
        {
          width: containerWidth,
          left:
            insets.left +
            (screenWidth - insets.left - insets.right - containerWidth) / 2,
          bottom: insets.bottom,
          borderRadius: curvedTabBar ? TAB_BAR_HEIGHT / 2 : 18,
          backgroundColor: colors.background,
        },
      ]}
    >
      {/* Circular selection stays centred beneath the active icon. */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.slidingIndicator,
          indicatorStyle,
          {
            left: padding + (tabWidth - selectionSize) / 2,
            top: selectionTop,
            width: selectionSize,
            height: selectionSize,
            borderRadius: selectionSize / 2,
            backgroundColor: colors.selection,
          },
        ]}
      />

      {/* Tabs */}
      {state.routes.map((route: any, index: number) => {
        const { options } = descriptors[route.key];
        const isFocused = state.index === index;

        const onPress = () => selection.select(index);

        const onLongPress = () => {
          emitter.emit({
            type: "tabLongPress",
            target: route.key,
          });
        };

        // Determine icon name
        let iconName = "home-outline";
        if (route.name === "index")
          iconName = "home-outline";
        else if (route.name === "expenses")
          iconName = "document-text-outline";
        else if (route.name === "budget")
          iconName = "wallet-outline";
        else if (route.name === "analytics")
          iconName = "bar-chart-outline";
        else if (route.name === "more")
          iconName = "ellipsis-horizontal";

        const label = options.title !== undefined ? options.title : route.name;

        return (
          <TutorialTarget
            key={route.key}
            id={"tab-" + route.name}
            style={{ flex: 1, height: "100%" }}
          >
            <MotionPressable
              key={route.key}
              accessibilityRole="button"
              accessibilityState={isFocused ? { selected: true } : {}}
              accessibilityLabel={options.tabBarAccessibilityLabel ?? label}
              accessibilityHint="Tap or swipe across the navigation bar to switch pages"
              testID={options.tabBarTestID}
              onPress={onPress}
              onLongPress={onLongPress}
              style={styles.tabItem}
            >
              <Ionicons
                name={iconName as any}
                size={22}
                color={isFocused ? colors.active : colors.inactive}
              />
            </MotionPressable>
          </TutorialTarget>
        );
      })}
    </Animated.View>
  );
}

export default function TabLayout() {
  const { tabBarOpacity, theme } = useAppStore();
  React.useEffect(() => { void prepareSelectionFeedback(); }, []);
  const reduced = useMotionReduced();
  const tabBarAlpha = Math.max(0, Math.min(1, tabBarOpacity ?? 0.72));

  return (
    <Tabs
      tabBar={(props) => (
        <CustomTabBar
          {...props}
          theme={theme}
          tabBarAlpha={tabBarAlpha}
        />
      )}
      screenOptions={{
        headerShown: false,
        animation: reduced ? "none" : "shift",
        transitionSpec: {
          animation: "timing",
          config: { duration: reduced ? 0 : MOTION.duration.page },
        },
        tabBarHideOnKeyboard: true,
      }}
    >
      <Tabs.Screen name="index" options={{ title: "Home" }} />
      <Tabs.Screen name="expenses" options={{ title: "Expenses" }} />
      <Tabs.Screen name="budget" options={{ title: "Budget" }} />
      <Tabs.Screen name="analytics" options={{ title: "Analytics" }} />
      <Tabs.Screen name="more" options={{ title: "More" }} />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBarContainer: {
    position: "absolute",
    height: TAB_BAR_HEIGHT,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: TAB_BAR_PADDING,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.18,
    shadowRadius: 10,
    elevation: 8,
  },
  slidingIndicator: {
    position: "absolute",
  },
  tabItem: {
    flex: 1,
    height: "100%",
    justifyContent: "center",
    alignItems: "center",
    zIndex: 2,
  },
});
