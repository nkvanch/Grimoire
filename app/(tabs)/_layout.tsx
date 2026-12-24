// app/(tabs)/_layout.tsx
// Bottom tab navigator — 5 sections: Home, Campaigns, Characters, Homebrew, Compendium.
import { Tabs } from 'expo-router';
import { Text, View, StyleSheet, Platform, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors, Fonts, FontSize, Radius } from '../../src/theme';
import { useLayout, SIDEBAR_WIDTH } from '../../src/platform/layout';

function TabIcon({ glyph, focused }: { glyph: string; focused: boolean }) {
  return (
    <View style={[styles.icon, focused && styles.iconActive]}>
      <Text style={[styles.glyph, focused && styles.glyphActive]}>{glyph}</Text>
    </View>
  );
}

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  const { isWide } = useLayout();
  // Five labelled tabs on a narrow screen, or with large text: smaller labels, so "Compendium" is not cut off and neighbours do not touch.
  const { width, fontScale } = useWindowDimensions();
  const room = width / fontScale;
  const narrow = !isWide && room < (Platform.OS === 'web' ? 420 : 390);
  return (
    <Tabs
      screenOptions={{
        headerShown:          false,
        // A wide window gets a navigation bar down the left side; a phone keeps the bar along the bottom.
        tabBarPosition:       isWide ? 'left' : 'bottom',
        tabBarLabelPosition:  isWide ? 'beside-icon' : undefined,
        tabBarHideOnKeyboard: !isWide,   // else it would stand between the keyboard and the list being searched (AboveKeyboard)
        tabBarStyle:          isWide
          ? styles.sidebar
          : {
              ...styles.bar,
              paddingBottom: insets.bottom || 8,
              height:        66 + (insets.bottom || 0),
            },
        tabBarItemStyle:      isWide ? styles.sidebarItem : undefined,
        tabBarActiveBackgroundColor:   isWide ? Colors.surface : undefined,
        tabBarInactiveBackgroundColor: isWide ? 'transparent' : undefined,
        tabBarActiveTintColor:   Colors.textPrimary,
        tabBarInactiveTintColor: Colors.textDim,
        tabBarLabelStyle:     isWide ? styles.sidebarLabel : narrow ? (room < 340 ? styles.labelNarrower : styles.labelNarrow) : styles.label,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarButtonTestID: 'tab-home',
          tabBarIcon: ({ focused }) => <TabIcon glyph="⚔️" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="campaigns"
        options={{
          title: 'Campaigns',
          tabBarButtonTestID: 'tab-campaigns',
          tabBarIcon: ({ focused }) => <TabIcon glyph="🗺️" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="characters"
        options={{
          title: 'Characters',
          tabBarButtonTestID: 'tab-characters',
          tabBarIcon: ({ focused }) => <TabIcon glyph="👤" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="homebrew"
        options={{
          title: 'Homebrew',
          tabBarButtonTestID: 'tab-homebrew',
          tabBarIcon: ({ focused }) => <TabIcon glyph="📜" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="compendium"
        options={{
          title: 'Compendium',
          tabBarButtonTestID: 'tab-compendium',
          tabBarIcon: ({ focused }) => <TabIcon glyph="📖" focused={focused} />,
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: Colors.bg,
    borderTopWidth:  0,
    elevation:       0,
    height:          66,
    paddingBottom:   8,
  },
  label: {
    fontFamily: Fonts.text,   // the navigation library draws the labels itself
    fontSize:   FontSize.xs,
    fontWeight: '600',
  },
  labelNarrower: {
    fontFamily: Fonts.text,
    fontSize:   9,
    fontWeight: '600',
    marginHorizontal: -6,
  },
  labelNarrow: {
    fontFamily: Fonts.text,
    fontSize:   10,
    fontWeight: '600',
    marginHorizontal: -2,
  },
  sidebar: {
    width:             SIDEBAR_WIDTH,
    // the navigation library sets a minimum that grows with the window; pin both so the bar stays a bar
    minWidth:          SIDEBAR_WIDTH,
    maxWidth:          SIDEBAR_WIDTH,
    backgroundColor:   Colors.surfaceHigh,
    borderColor:       Colors.surfaceHigh,
    borderRightColor:  Colors.border,
    borderRightWidth:  1,
    borderTopWidth:    0,
    paddingTop:        16,
    paddingHorizontal: 8,
  },
  sidebarItem: {
    borderRadius:      Radius.md,
    paddingVertical:   10,
    paddingHorizontal: 12,
    marginBottom:      4,
    justifyContent:    'flex-start',
  },
  sidebarLabel: {
    fontFamily: Fonts.text,
    fontSize:   FontSize.md,
    fontWeight: '600',
    marginLeft: 10,
  },
  // the picked tab's icon sits on a lozenge, in the main colour
  icon:        { minWidth: 56, height: 32, borderRadius: Radius.md, alignItems: 'center', justifyContent: 'center' },
  iconActive:  { backgroundColor: Colors.surfaceHigh },
  glyph:       { fontSize: 21, color: Colors.textSecondary },
  glyphActive: { color: Colors.gold },
});
