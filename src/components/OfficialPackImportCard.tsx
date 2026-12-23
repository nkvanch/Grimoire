// src/components/OfficialPackImportCard.tsx
// The confirm step of importing a first-party content pack (the SRD packs): what the pack is, what installing it does,
// and why it cannot be installed when it cannot. Nothing is installed until the player presses the button.
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { Pressable } from './AccessibleControls';
import type { OfficialPackPreview } from '../packs/officialPackService';
import { Colors, Spacing, Radius, FontSize, FontWeight } from '../theme';

const ACTION_LABEL = { install: 'Install Pack', update: 'Update Pack', same: 'Reinstall Pack' } as const;

export function OfficialPackImportCard({ preview, busy, onInstall, onCancel }: {
  preview: OfficialPackPreview; busy: boolean; onInstall: () => void; onCancel: () => void;
}) {
  if (!preview.ok) {
    return (
      <View style={styles.warn} testID="official-pack-problems">
        <Text style={styles.warnTitle}>This pack can’t be installed</Text>
        {preview.problems.map((p, i) => <Text key={i} style={styles.warnTxt}>{p}</Text>)}
        <Pressable style={styles.cancel} onPress={onCancel}><Text style={styles.cancelTxt}>Close</Text></Pressable>
      </View>
    );
  }
  const m = preview.manifest;
  return (
    <View style={styles.card} testID="official-pack-preview">
      {/* the gold badge is for a pack a trusted key signed: a file can call itself first-party (audit 2026-12-08, 13) */}
      {preview.signature.status === 'valid'
        ? <Text style={styles.badge}>Official content pack</Text>
        : <Text style={[styles.badge, { color: Colors.red }]}>Content pack, not verified</Text>}
      <Text style={styles.name}>{m.name}</Text>
      <Text style={styles.meta}>Version {m.version} · {m.ruleset} · {m.license}</Text>
      {preview.signature.status === 'valid'
        ? <Text style={styles.signed} testID="official-pack-signed">✓ Signed ({preview.signature.keyId})</Text>
        : <Text style={styles.unsigned} testID="official-pack-unsigned">{preview.signature.status === 'unknown_key' ? '⚠ Signed with a key this app does not know' : '⚠ Not signed'}</Text>}
      {preview.notes.map((n, i) => <Text key={i} style={styles.body}>{n}</Text>)}
      <Text style={styles.attribution}>{m.attribution}</Text>
      <View style={styles.row}>
        <Pressable style={styles.cancel} onPress={onCancel} disabled={busy}><Text style={styles.cancelTxt}>Cancel</Text></Pressable>
        <Pressable style={[styles.confirm, busy && { opacity: 0.6 }]} onPress={onInstall} disabled={busy} testID="official-pack-install">
          {busy ? <ActivityIndicator color={Colors.bg} /> : <Text style={styles.confirmTxt}>{preview.signature.status === 'valid' ? ACTION_LABEL[preview.action] : `${ACTION_LABEL[preview.action]} anyway`}</Text>}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: Colors.surface, borderRadius: Radius.lg, borderWidth: 1, borderColor: Colors.gold + '88', padding: Spacing.md, gap: Spacing.sm },
  badge: { fontSize: FontSize.xs, color: Colors.gold, fontWeight: FontWeight.bold, letterSpacing: 1 },
  name: { fontSize: FontSize.xl, color: Colors.textPrimary, fontWeight: FontWeight.black },
  meta: { fontSize: FontSize.sm, color: Colors.textSecondary },
  signed: { fontSize: FontSize.sm, color: Colors.gold, fontWeight: FontWeight.bold },
  unsigned: { fontSize: FontSize.sm, color: Colors.red, fontWeight: FontWeight.bold },
  body: { fontSize: FontSize.sm, color: Colors.textPrimary, lineHeight: 19 },
  attribution: { fontSize: FontSize.xs, color: Colors.textDim, lineHeight: 16 },
  row: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.xs },
  cancel: { flex: 1, backgroundColor: Colors.surfaceHigh, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.surfaceHigh, padding: Spacing.md, alignItems: 'center' },
  cancelTxt: { color: Colors.textSecondary, fontWeight: FontWeight.bold },
  confirm: { flex: 1, backgroundColor: Colors.gold, borderRadius: Radius.md, padding: Spacing.md, alignItems: 'center' },
  confirmTxt: { color: Colors.bg, fontWeight: FontWeight.bold },
  warn: { backgroundColor: Colors.surface, borderRadius: Radius.lg, borderWidth: 1, borderColor: Colors.red, padding: Spacing.md, gap: Spacing.sm },
  warnTitle: { color: Colors.red, fontSize: FontSize.md, fontWeight: FontWeight.bold },
  warnTxt: { color: Colors.textPrimary, fontSize: FontSize.sm },
});
