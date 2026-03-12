"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Animated,
  LayoutAnimation,
  Pressable,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  UIManager,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from "react-native";

import { colors, radii, shadows, spacing, typography } from "@repo/design-tokens";

export type SegmentedPagerTab<T extends string> = {
  key: T;
  label: string;
  icon: string;
  content: ReactNode;
};

export function SegmentedPager<T extends string>({
  tabs,
  activeKey,
  onChange,
  scrollEnabled = true,
  betweenContent,
  pageInnerStyle,
  pagerStyle,
  tabBarContainerStyle,
  tabBarContentStyle,
  tabStyle,
  activeTabStyle,
  tabLabelStyle,
  activeTabLabelStyle,
}: {
  tabs: Array<SegmentedPagerTab<T>>;
  activeKey: T;
  onChange: (key: T) => void;
  scrollEnabled?: boolean;
  betweenContent?: ReactNode;
  pageInnerStyle?: StyleProp<ViewStyle>;
  pagerStyle?: StyleProp<ViewStyle>;
  tabBarContainerStyle?: StyleProp<ViewStyle>;
  tabBarContentStyle?: StyleProp<ViewStyle>;
  tabStyle?: StyleProp<ViewStyle>;
  activeTabStyle?: StyleProp<ViewStyle>;
  tabLabelStyle?: StyleProp<TextStyle>;
  activeTabLabelStyle?: StyleProp<TextStyle>;
}) {
  const pagerRef = useRef<ScrollView>(null);
  const interactionModeRef = useRef<"idle" | "tap" | "pan">("idle");
  const [pageWidth, setPageWidth] = useState(0);
  const [displayedKey, setDisplayedKey] = useState<T>(activeKey);
  const activeLabelAnimation = useRef(new Animated.Value(1)).current;

  if (Platform.OS === "android" && UIManager.setLayoutAnimationEnabledExperimental) {
    UIManager.setLayoutAnimationEnabledExperimental(true);
  }

  useEffect(() => {
    if (!scrollEnabled) {
      interactionModeRef.current = "idle";
      return;
    }
  }, [scrollEnabled]);

  useEffect(() => {
    const index = tabs.findIndex((tab) => tab.key === activeKey);
    if (pagerRef.current && pageWidth > 0 && index >= 0) {
      pagerRef.current.scrollTo({ x: pageWidth * index, animated: true });
    }
  }, [activeKey, pageWidth, tabs]);

  useEffect(() => {
    if (interactionModeRef.current === "pan") {
      return;
    }
    animateDisplayedKey(activeKey);
  }, [activeKey]);

  function animateDisplayedKey(nextKey: T) {
    setDisplayedKey((currentKey) => {
      if (currentKey === nextKey) {
        return currentKey;
      }
      LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
      activeLabelAnimation.setValue(0);
      Animated.timing(activeLabelAnimation, {
        toValue: 1,
        duration: 180,
        useNativeDriver: true,
      }).start();
      return nextKey;
    });
  }

  function handleLayout(event: LayoutChangeEvent) {
    const nextWidth = event.nativeEvent.layout.width;
    if (!nextWidth || nextWidth === pageWidth) {
      return;
    }
    setPageWidth(nextWidth);
  }

  function handlePagerScrollEnd(event: NativeSyntheticEvent<NativeScrollEvent>) {
    if (pageWidth <= 0) {
      return;
    }
    const nextIndex = Math.round(event.nativeEvent.contentOffset.x / pageWidth);
    const nextTab = tabs[nextIndex];
    interactionModeRef.current = "idle";
    if (nextTab && nextTab.key !== activeKey) {
      onChange(nextTab.key);
    }
  }

  function handlePagerScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    if (pageWidth <= 0 || interactionModeRef.current !== "pan") {
      return;
    }
    const nextIndex = Math.round(event.nativeEvent.contentOffset.x / pageWidth);
    const nextTab = tabs[nextIndex];
    if (!nextTab || nextTab.key === displayedKey) {
      return;
    }
    animateDisplayedKey(nextTab.key);
  }

  return (
    <View style={pagerStyle} onLayout={handleLayout}>
      <View style={tabBarContainerStyle}>
        <View style={tabBarContentStyle}>
          {tabs.map((tab) => {
            const active = tab.key === displayedKey;
            return (
              <Pressable
                key={tab.key}
                disabled={!scrollEnabled}
                onPress={() => {
                  interactionModeRef.current = "tap";
                  animateDisplayedKey(tab.key);
                  onChange(tab.key);
                }}
                style={[
                  styles.tab,
                  active ? styles.activeTab : styles.inactiveTab,
                  tabStyle,
                  active ? activeTabStyle : null,
                ]}
              >
                <View style={styles.tabInner}>
                  <View style={styles.tabIconWrap}>
                    <Text style={[styles.tabIcon, active ? styles.activeTabIcon : null]}>{tab.icon}</Text>
                  </View>
                  {active ? (
                    <Animated.Text
                      numberOfLines={1}
                      style={[
                        styles.tabLabel,
                        tabLabelStyle,
                        styles.activeTabLabel,
                        activeTabLabelStyle,
                        {
                          opacity: activeLabelAnimation,
                          transform: [
                            {
                              translateX: activeLabelAnimation.interpolate({
                                inputRange: [0, 1],
                                outputRange: [-6, 0],
                              }),
                            },
                          ],
                        },
                      ]}
                    >
                      {tab.label}
                    </Animated.Text>
                  ) : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>

      {betweenContent}

      <ScrollView
        ref={pagerRef}
        style={styles.pagesScroll}
        contentContainerStyle={styles.pagesScrollContent}
        horizontal
        scrollEnabled={scrollEnabled}
        disableScrollViewPanResponder={!scrollEnabled}
        canCancelContentTouches={scrollEnabled}
        directionalLockEnabled
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onScrollBeginDrag={() => {
          if (!scrollEnabled) {
            return;
          }
          interactionModeRef.current = "pan";
          animateDisplayedKey(activeKey);
        }}
        onScroll={handlePagerScroll}
        scrollEventThrottle={16}
        onMomentumScrollEnd={handlePagerScrollEnd}
      >
        {tabs.map((tab) => (
          <View key={tab.key} style={[styles.page, pageWidth ? { width: pageWidth } : null]}>
            <View style={[styles.pageInner, pageInnerStyle]}>{tab.content}</View>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  tab: {
    borderRadius: radii.pill,
    backgroundColor: colors.paperStrong,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: colors.line,
    minHeight: 42,
    justifyContent: "center",
  },
  activeTab: {
    flex: 1.5,
    backgroundColor: colors.coral,
    borderColor: colors.coral,
    ...shadows.card,
  },
  inactiveTab: {
    flex: 0.75,
  },
  tabInner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minWidth: 0,
  },
  tabIconWrap: {
    minWidth: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  tabIcon: {
    color: colors.inkSoft,
    fontSize: 16,
    fontWeight: "800",
    lineHeight: 16,
  },
  activeTabIcon: {
    color: colors.paperStrong,
  },
  tabLabel: {
    color: colors.paperStrong,
    fontSize: 15,
    fontWeight: "600",
    textAlign: "center",
    flexShrink: 1,
    lineHeight: 18,
  },
  activeTabLabel: {
    color: colors.paperStrong,
  },
  pagesScroll: {
    flex: 1,
  },
  pagesScrollContent: {
    flexGrow: 1,
  },
  page: {
    flex: 1,
    height: "100%",
    justifyContent: "flex-start",
    alignItems: "flex-start",
  },
  pageInner: {
    flex: 1,
    width: "100%",
    maxWidth: "100%",
    paddingHorizontal: spacing.lg,
  },
});
