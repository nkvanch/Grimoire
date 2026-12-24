// src/components/campaign/PagePicture.tsx
// The picture of a campaign page: read from this device by its name, and, on the players' screen, one that two fingers make larger.
import { useEffect, useMemo, useState } from 'react';
import { Animated, Image, PanResponder, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import { campaignPicture } from '../../content/recordPictures';
import { loadCampaignPicture } from '../../store/savedData';
import { Colors, FontSize, Radius } from '../../theme';

/** undefined while it is read, null when this device does not have it. */
export function useCampaignPicture(name: string | undefined): string | null | undefined {
  const [found, setFound] = useState<{ name: string; uri: string | null }>();
  useEffect(() => {
    if (!name) return;
    let gone = false;
    void loadCampaignPicture(name)
      .then(campaignPicture, () => null)
      .then(uri => {
        if (!gone) setFound({ name, uri });
      });
    return () => {
      gone = true;
    };
  }, [name]);
  return name && found?.name === name ? found.uri : undefined;
}

/** A picture in a page's text column. */
export function FramedPicture({ uri, label }: { uri: string | null | undefined; label: string }) {
  return (
    <View style={styles.frame}>
      {uri ? <Image source={{ uri }} style={styles.fill} resizeMode="contain" accessibilityLabel={label} /> : null}
    </View>
  );
}

export function PagePicture({ name, label }: { name: string; label: string }) {
  const uri = useCampaignPicture(name);
  return uri === null ? (
    <Text style={styles.missing}>This page’s picture is not on this device.</Text>
  ) : (
    <FramedPicture uri={uri} label={label} />
  );
}

const MAX_SCALE = 6;
const apart = (e: GestureResponderEvent): number => {
  const [a, b] = e.nativeEvent.touches;
  return Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY);
};

/** Fills its space; two fingers make it larger, one moves it, a double tap puts it back. */
export function ZoomPicture({ uri, label }: { uri: string; label: string }) {
  const [view] = useState(() => ({ scale: new Animated.Value(1), x: new Animated.Value(0), y: new Animated.Value(0) }));
  const hands = useMemo(() => {
    let now = { scale: 1, x: 0, y: 0 };
    let start = { ...now, apart: 0, dx: 0, dy: 0 };
    let tappedAt = 0;
    const show = (next: typeof now) => {
      now = next.scale <= 1 ? { scale: 1, x: 0, y: 0 } : next;
      view.scale.setValue(now.scale);
      view.x.setValue(now.x);
      view.y.setValue(now.y);
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false, // at the second finger the Modal around it asks for the gesture
      onPanResponderGrant: () => {
        start = { ...now, apart: 0, dx: 0, dy: 0 };
        if (Date.now() - tappedAt < 300) show({ scale: 1, x: 0, y: 0 });
        tappedAt = Date.now();
      },
      onPanResponderMove: (e, g) => {
        const fingers = e.nativeEvent.touches.length;
        // a finger put down or lifted: what follows is measured from here
        if (fingers === 2 && !start.apart) start = { ...now, apart: apart(e), dx: g.dx, dy: g.dy };
        if (fingers === 1 && start.apart) start = { ...now, apart: 0, dx: g.dx, dy: g.dy };
        const scale = fingers === 2 ? Math.min(MAX_SCALE, (start.scale * apart(e)) / start.apart) : start.scale;
        const grown = scale / start.scale;
        if (Math.abs(g.dx) + Math.abs(g.dy) > 8) tappedAt = 0;
        show({ scale, x: start.x * grown + g.dx - start.dx, y: start.y * grown + g.dy - start.dy });
      },
    });
  }, [view]);
  return (
    <View style={styles.zoom} {...hands.panHandlers}>
      <Animated.Image
        source={{ uri }}
        resizeMode="contain"
        accessibilityLabel={label}
        style={[styles.fill, { transform: [{ translateX: view.x }, { translateY: view.y }, { scale: view.scale }] }]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { height: 220, borderRadius: Radius.md, overflow: 'hidden', backgroundColor: Colors.surface },
  fill: { flex: 1, width: '100%' },
  zoom: { flex: 1, overflow: 'hidden' },
  missing: { fontSize: FontSize.sm, color: Colors.textDim },
});
