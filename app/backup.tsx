// app/backup.tsx
// Backup & Restore — export all characters + homebrew to a .grimoire-pack
// file via the OS share sheet, or import one back in. This is the ONLY way
// a character survives a lost/reset device (see docs/PRIVACY_POLICY.md —
// there is no cloud backup by design). docs/ROADMAP_1.0.md Phase 3.2.
import { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { ScrollView } from '../src/components/Lists';
import { Pressable } from '../src/components/AccessibleControls';
import { Modal } from '../src/components/AppModal';
import { PopupCard } from '../src/components/PopupCard';
import { useCharacterStore } from '../src/store/characterStore';
import { Alert } from '../src/utils/alert';
import { useHomebrewStore } from '../src/store/homebrewStore';
import { useDeviceStore } from '../src/store/deviceStore';
import { exportBackup, pickAndValidateBackup, ImportPreview, findStaleCharacterOverwrites, findHomebrewIdCollisions, HomebrewIdCollision, planCharacterRestore, RestoreChoice } from '../src/io/backupIO';
import { recordInstalledPack, loadAllEntityMeta, getMeta, setMeta } from '../src/store/savedData';
import type { PackItemRef } from '../src/engine/contentRecords';
import { categoryLabel, genericKey, genericRowType, sortGenericImport } from '../src/engine/genericDefinitions';
import { desktopPartCounts } from '../src/engine/desktopBackup';
import { flattenPackageContents } from '../src/engine/packageConflicts';
import { desktopPartsForBackup, restoreDesktopParts } from '../src/store/desktopRestore';
import { useSafeGoBack } from '../src/hooks/useSafeGoBack';
import { Fonts, Colors, Spacing, Radius, FontSize, FontWeight } from '../src/theme';

/** The ids of the characters the last restore added (new ones and copies), for "Delete what this restore added". */
const RESTORE_ADDED_KEY = 'backup.lastRestoreAdded';

export default function BackupScreen() {
    const safeGoBack = useSafeGoBack('/(tabs)');
  const characters = useCharacterStore(s => s.characters);
  const unreadableCharacters = useCharacterStore(s => s.unreadableCharacters);
  const applyIncomingEntity = useCharacterStore(s => s.applyIncomingEntity);
  const deleteCharacter = useCharacterStore(s => s.deleteCharacter);
  const homebrew = useHomebrewStore(s => s);
  const saveHomebrewItem = useHomebrewStore(s => s.saveItem);
  const saveHomebrewItems = useHomebrewStore(s => s.saveItems);
  const deviceId = useDeviceStore(s => s.session?.deviceId ?? null);

  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [committing, setCommitting] = useState(false);
  const [resultMsg, setResultMsg] = useState<string | null>(null);
  // Names of characters this import would overwrite with an OLDER copy than
  // what's already on this device — Entity itself carries no timestamp, so
  // this compares each local character's own SQLite updatedAt (fetched
  // fresh here, not assumed already loaded into characterStore) against the
  // pack's overall createdAt. A warning, not a block — restoring an old
  // backup deliberately (e.g. to undo something) is a legitimate use case;
  // silently overwriting newer progress with no signal at all is the actual
  // bug (audit finding BACKUP-1).
  const [staleWarnings, setStaleWarnings] = useState<string[]>([]);
  // Homebrew ids are unnamespaced name-slugs with no uniqueness guarantee
  // across authors/devices — importing silently overwrote a same-id local
  // item (hand-authored, not from any pack — the one case the existing
  // pack_content_shadowed diagnostic doesn't cover) with the incoming one,
  // with zero warning (audit finding INV-2).
  const [idCollisions, setIdCollisions] = useState<HomebrewIdCollision[]>([]);
  // Decision 7 (2026-11-25), as the desktop restores: each backup character already on this device is replaced (the default) or added
  // as a copy, the person's choice; afterwards what this restore added (new characters and copies) can be deleted again.
  const [matches, setMatches] = useState<{ id: string; name: string }[]>([]);
  const [choices, setChoices] = useState<Record<string, RestoreChoice>>({});
  // kept until the next restore, also after leaving this screen (the user, 2026-11-25); only those still here are counted
  const [keptAdded, setKeptAdded] = useState<string[]>([]);
  useEffect(() => {
    void getMeta(RESTORE_ADDED_KEY).then(raw => {
      try {
        const ids: unknown = raw ? JSON.parse(raw) : [];
        if (Array.isArray(ids)) setKeptAdded(ids.filter((id): id is string => typeof id === 'string'));
      } catch { /* an unreadable value counts as none */ }
    }, () => undefined);
  }, []);
  const setAdded = (ids: string[]) => {
    setKeptAdded(ids);
    void setMeta(RESTORE_ADDED_KEY, JSON.stringify(ids)).catch(() => undefined);
  };
  const added = keptAdded.filter(id => characters.some(c => c.id === id));
  const deskCounts = preview?.pack.packType === 'backup' ? desktopPartCounts(preview.pack) : { campaigns: 0, fights: 0, ruleProfiles: 0 };

  async function handleExport() {
    setExporting(true);
    setResultMsg(null);
    try {
      // a backup without them would pass for a whole one
      if (unreadableCharacters === 'all') throw new Error('Your characters could not be read, so no backup was made. Close the app, open it again and try once more.');
      await exportBackup(
        characters,
        {
          races:       homebrew.races,
          subraces:    homebrew.subraces,
          classes:     homebrew.classes,
          subclasses:  homebrew.subclasses,
          items:       homebrew.items,
          spells:      homebrew.spells,
          backgrounds: homebrew.backgrounds,
          features:    homebrew.features,
          feats:       homebrew.feats,
          monsters:    homebrew.monsters,
          conditions:  homebrew.conditions,
          spellLists:  homebrew.spellLists,
        },
        deviceId,
        homebrew.generic,
        await desktopPartsForBackup(),
      );
    } catch (e: any) {
      Alert.alert('Export failed', e?.message ?? 'Something went wrong.');
    } finally {
      setExporting(false);
    }
  }

  async function handlePickFile() {
    setImporting(true);
    setResultMsg(null);
    try {
      const result = await pickAndValidateBackup(homebrew.generic);
      if (result) {
        setPreview(result);
        const localMeta = await loadAllEntityMeta();
        setStaleWarnings(findStaleCharacterOverwrites(result.pack, localMeta));
        const localIds = new Set(localMeta.map(m => m.id));
        setMatches(result.pack.characters.filter(c => localIds.has(c.id)).map(c => ({ id: c.id, name: c.identity.name || 'Unnamed' })));
        setChoices({});
        // a record of the person's own categories that is already here is overwritten too: warned the same way
        const incomingGeneric = result.pack.genericDefinitions ?? [];
        const names = [...incomingGeneric, ...homebrew.generic];
        setIdCollisions([
          ...findHomebrewIdCollisions(result.pack.homebrew ?? {}, homebrew),
          ...sortGenericImport(incomingGeneric, homebrew.generic).conflicts.map(c => ({ ...c, type: categoryLabel(c.type, names) })),
        ]);
      }
    } catch (e: any) {
      Alert.alert('That file couldn\u2019t be imported', e?.message ?? 'Unknown error.');
    } finally {
      setImporting(false);
    }
  }

  async function handleConfirmImport() {
    if (!preview) return;
    setCommitting(true);
    try {
      // Homebrew: saveItem is an upsert per category. itemRefs collects what
      // was actually imported so a content-pack (not a personal backup —
      // see below) can be registered as one removable group (A-36).
      //
      // Tracked INCREMENTALLY (recordInstalledPack after every item, not
      // just once at the very end) rather than wrapped in a true SQLite
      // transaction — the store layer (saveHomebrewItem) doesn't expose the
      // raw db connection this screen would need for db.withTransactionAsync,
      // and recordInstalledPack is a plain INSERT OR REPLACE, safe to call
      // repeatedly with a growing list. If a failure happens partway
      // through, everything saved before it is still registered and
      // removable as a group instead of becoming untracked, orphaned
      // content only discoverable via the Library (audit finding BACKUP-2).
      // Only what this file adds belongs to the pack: removing the pack must not delete a record that was here before.
      const itemRefs: PackItemRef[] = [];
      const isContentPack = preview.pack.packType === 'content-pack';
      const packId = `pack_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const hereBefore = new Set(flattenPackageContents(homebrew).map(c => `${c.type}:${c.item.id}`));
      for (const { type, item } of flattenPackageContents(preview.pack.homebrew)) {
        await saveHomebrewItem(type, item);
        if (hereBefore.has(`${type}:${item.id}`)) continue;
        itemRefs.push({ type, id: item.id });
        if (isContentPack) await recordInstalledPack(packId, preview.suggestedName, itemRefs);
      }
      // The person's own categories: one batch, tracked with the rest when this is a content pack.
      const generic = preview.pack.genericDefinitions ?? [];
      if (generic.length > 0) {
        const already = new Set(homebrew.generic.map(genericKey));
        await saveHomebrewItems([], generic);
        itemRefs.push(...generic.filter(d => !already.has(genericKey(d))).map(d => ({ type: genericRowType(d.type), id: d.id })));
        if (isContentPack && itemRefs.length > 0) await recordInstalledPack(packId, preview.suggestedName, itemRefs);
      }
      // Characters come after the homebrew they may use (audit 2026-12-08, 14): a homebrew record that cannot be written stops
      // the restore before any character on this device has been replaced.
      // Characters: replaced or added as a copy, as chosen (applyIncomingEntity adds or replaces by id and persists to SQLite)
      const localIds = new Set((await loadAllEntityMeta()).map(m => m.id));
      const plan = planCharacterRestore(preview.pack.characters, localIds, choices);
      for (const entity of plan.save) {
        // stops at the first character the device could not write, so the message below never counts one that is not kept
        if (!(await applyIncomingEntity(entity))) throw new Error(`${entity.identity.name} could not be saved on this device. Free some space and try again.`);
      }
      setAdded(plan.added);
      // Campaigns with their prepared fights, and house rule profiles; nothing already here is replaced
      const desk = isContentPack ? null : await restoreDesktopParts(preview.pack);
      const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
      setResultMsg(
        `Imported ${preview.characterCount} character${preview.characterCount !== 1 ? 's' : ''}` +
        (preview.homebrewCount > 0 ? ` and ${preview.homebrewCount} homebrew item${preview.homebrewCount !== 1 ? 's' : ''}` : '') +
        (preview.genericCount > 0 ? `, ${preview.genericCount} record${preview.genericCount !== 1 ? 's' : ''} of your own categories.` : '.') +
        (desk && desk.campaigns + desk.fights + desk.ruleProfiles > 0
          ? ` Restored ${plural(desk.campaigns, 'campaign')}, ${plural(desk.fights, 'prepared fight')} and ${plural(desk.ruleProfiles, 'house rule profile')}.`
          : '') +
        (desk && desk.skipped.length > 0 ? ` Not restored: ${desk.skipped.join(', ')}.` : '')
      );
      clearPreview();
    } catch (e: any) {
      Alert.alert('Import failed partway through', e?.message ?? 'Some data may have been imported. Check your character list.');
    } finally {
      setCommitting(false);
    }
  }

  function clearPreview() {
    setPreview(null);
    setStaleWarnings([]);
    setIdCollisions([]);
    setMatches([]);
  }
  const closePreview = () => { if (!committing) clearPreview(); };

  function confirmDeleteAdded() {
    const n = added.length;
    Alert.alert(
      `Delete what this restore added?`,
      `${n} character${n === 1 ? '' : 's'} this restore added (new ones and copies) will be removed from this device. Characters that were here before stay. This can't be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            for (const id of added) deleteCharacter(id);
            setAdded([]);
            setResultMsg(`Deleted ${n} character${n === 1 ? '' : 's'} this restore added.`);
          },
        },
      ],
    );
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>

      <View style={styles.headerRow}>
        <Pressable onPress={safeGoBack}>
          <Text style={styles.back}>← Back</Text>
        </Pressable>
        <Text style={styles.title}>Backup & Restore</Text>
        <View style={{ width: 60 }} />
      </View>

      <Section title="Why this matters">
        <Text style={styles.body}>
          Grimoire stores everything only on this device — there's no cloud
          account, so a lost or reset phone means lost characters unless you've
          backed up. A backup is a single file you save wherever you like
          (your own cloud drive, email to yourself, etc.) — Grimoire never
          sends it anywhere on its own.
        </Text>
      </Section>

      <Section title="Export">
        <Text style={styles.body}>
          Creates a .grimoire-pack file with all {characters.length} of your
          characters, your campaigns with their prepared fights, your house
          rule profiles and your homebrew content, then opens the share
          sheet so you choose where to save it.
        </Text>
        <Pressable style={[styles.actionBtn, exporting && styles.actionBtnDisabled]} onPress={() => { void handleExport(); }} disabled={exporting}>
          {exporting ? <ActivityIndicator color={Colors.bg} /> : <Text style={styles.actionBtnTxt}>Export Backup</Text>}
        </Pressable>
      </Section>

      <Section title="Import">
        <Text style={styles.body}>
          Pick a .grimoire-pack file to restore. You'll see what's inside
          before anything is added. For each character already on this
          device you choose: replace it, or add the backup's as a copy.
        </Text>
        <Pressable style={[styles.actionBtnSecondary, importing && styles.actionBtnDisabled]} onPress={() => { void handlePickFile(); }} disabled={importing}>
          {importing ? <ActivityIndicator color={Colors.gold} /> : <Text style={styles.actionBtnSecondaryTxt}>Choose File…</Text>}
        </Pressable>

        {resultMsg && (
          <View style={styles.resultBox}>
            <Text style={styles.resultTxt}>✓ {resultMsg}</Text>
          </View>
        )}
        {added.length > 0 && (
          <Pressable style={styles.actionBtnSecondary} testID="backup-delete-added" onPress={confirmDeleteAdded}>
            <Text style={styles.actionBtnSecondaryTxt}>Delete what this restore added ({added.length})</Text>
          </Pressable>
        )}
      </Section>

      {/* Import preview / confirm */}
      {preview && (
        <Modal visible transparent animationType="fade" onRequestClose={closePreview}>
          <PopupCard backdrop={styles.previewOverlay} card={styles.previewSheet}>
            <Text style={styles.previewTitle}>Ready to import</Text>
            <View style={styles.previewRow}>
              <Text style={styles.previewLabel}>Characters</Text>
              <Text style={styles.previewValue}>{preview.characterCount}</Text>
            </View>
            <View style={styles.previewRow}>
              <Text style={styles.previewLabel}>Homebrew items</Text>
              <Text style={styles.previewValue}>{preview.homebrewCount}</Text>
            </View>
            {preview.genericCount > 0 && (
              <View style={styles.previewRow}>
                <Text style={styles.previewLabel}>Records of your own categories</Text>
                <Text style={styles.previewValue}>{preview.genericCount}</Text>
              </View>
            )}
            {deskCounts.campaigns > 0 && (
              <View style={styles.previewRow}>
                <Text style={styles.previewLabel}>Campaigns</Text>
                <Text style={styles.previewValue}>{deskCounts.campaigns}</Text>
              </View>
            )}
            {deskCounts.fights > 0 && (
              <View style={styles.previewRow}>
                <Text style={styles.previewLabel}>Prepared fights</Text>
                <Text style={styles.previewValue}>{deskCounts.fights}</Text>
              </View>
            )}
            {deskCounts.ruleProfiles > 0 && (
              <View style={styles.previewRow}>
                <Text style={styles.previewLabel}>House rule profiles</Text>
                <Text style={styles.previewValue}>{deskCounts.ruleProfiles}</Text>
              </View>
            )}
            <Text style={styles.previewNote}>
              Created {new Date(preview.pack.createdAt).toLocaleDateString()}
              {'  \u00b7  '}Grimoire v{preview.pack.appVersion}
            </Text>
            {staleWarnings.length > 0 && (
              <View style={styles.staleWarningBox}>
                <Text style={styles.staleWarningTxt}>
                  ⚠️ {staleWarnings.join(', ')} {staleWarnings.length === 1 ? 'has' : 'have'} been
                  played more recently than this backup. Replacing will overwrite that newer progress; Add a copy keeps both.
                </Text>
              </View>
            )}
            {matches.length > 0 && (
              <View style={styles.matchBox}>
                <Text style={styles.previewLabel}>Already on this device</Text>
                {matches.map(m => {
                  const choice = choices[m.id] ?? 'replace';
                  return (
                    <View key={m.id} style={styles.matchRow}>
                      <Text style={styles.matchName} numberOfLines={1}>{m.name}</Text>
                      {(['replace', 'copy'] as const).map(c => (
                        <Pressable
                          key={c}
                          style={[styles.matchChip, choice === c && styles.matchChipOn]}
                          accessibilityLabel={`${m.name}: ${c === 'replace' ? 'Replace' : 'Add a copy'}`}
                          accessibilityState={{ selected: choice === c }}
                          onPress={() => setChoices(cs => ({ ...cs, [m.id]: c }))}
                        >
                          <Text style={[styles.matchChipTxt, choice === c && styles.matchChipTxtOn]}>{c === 'replace' ? 'Replace' : 'Add a copy'}</Text>
                        </Pressable>
                      ))}
                    </View>
                  );
                })}
              </View>
            )}
            {idCollisions.length > 0 && (
              <View style={styles.staleWarningBox}>
                <Text style={styles.staleWarningTxt}>
                  ⚠️ This pack shares an id with content already on this device. Importing will
                  overwrite it:{'\n'}
                  {idCollisions.map(c => `"${c.localName}" \u2192 "${c.incomingName}" (${c.type})`).join('\n')}
                </Text>
              </View>
            )}
            <View style={styles.previewBtnRow}>
              <Pressable style={styles.previewCancelBtn} onPress={closePreview} disabled={committing}>
                <Text style={styles.previewCancelTxt}>Cancel</Text>
              </Pressable>
              <Pressable style={[styles.previewConfirmBtn, committing && styles.actionBtnDisabled]} onPress={() => { void handleConfirmImport(); }} disabled={committing}>
                {committing ? <ActivityIndicator color={Colors.bg} /> : <Text style={styles.previewConfirmTxt}>Import</Text>}
              </Pressable>
            </View>
          </PopupCard>
        </Modal>
      )}

    </ScrollView>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  matchBox:       { gap: Spacing.xs, marginTop: Spacing.sm },
  matchRow:       { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  matchName:      { flex: 1, fontSize: FontSize.sm, color: Colors.textPrimary },
  matchChip:      { borderRadius: Radius.sm, borderWidth: 1, borderColor: Colors.border, paddingHorizontal: Spacing.sm, paddingVertical: 4 },
  matchChipOn:    { backgroundColor: Colors.picked, borderColor: Colors.gold },
  matchChipTxt:   { fontSize: FontSize.xs, color: Colors.textSecondary, fontWeight: FontWeight.bold },
  matchChipTxtOn: { color: Colors.pickedInk },
  screen:  { flex: 1, backgroundColor: Colors.bg },
  content: { padding: Spacing.lg, paddingBottom: Spacing.xxl, gap: Spacing.lg },

  headerRow: {
    flexDirection:  'row',
    alignItems:     'center',
    justifyContent: 'space-between',
    gap:            Spacing.sm,
    paddingTop:     Spacing.xl + 8,
    marginBottom:   Spacing.md,
  },
  back:  { color: Colors.gold, fontSize: FontSize.md, fontWeight: FontWeight.bold },
  title: { flexShrink: 1, textAlign: 'center', fontSize: FontSize.xl, fontWeight: FontWeight.bold, color: Colors.textPrimary },

  section:      { gap: Spacing.sm },
  sectionTitle: { fontSize: FontSize.lg, fontFamily: Fonts.display, color: Colors.textPrimary, },
  sectionBody: {
    backgroundColor: Colors.surface, borderRadius: Radius.lg,
    borderWidth: 1, borderColor: Colors.surface,
    padding: Spacing.md, gap: Spacing.sm,
  },
  body: { fontSize: FontSize.sm, color: Colors.textPrimary, lineHeight: 20 },

  actionBtn: {
    backgroundColor: Colors.gold, borderRadius: Radius.md,
    paddingVertical: Spacing.sm, alignItems: 'center', marginTop: Spacing.xs,
  },
  actionBtnTxt: { color: Colors.bg, fontWeight: FontWeight.bold, fontSize: FontSize.md },
  actionBtnSecondary: {
    backgroundColor: Colors.surfaceHigh, borderRadius: Radius.md,
    borderWidth: 1, borderColor: Colors.gold + '66',
    paddingVertical: Spacing.sm, alignItems: 'center', marginTop: Spacing.xs,
  },
  actionBtnSecondaryTxt: { color: Colors.gold, fontWeight: FontWeight.bold, fontSize: FontSize.md },
  actionBtnDisabled: { opacity: 0.5 },

  resultBox: {
    backgroundColor: Colors.green + '15', borderRadius: Radius.md,
    borderWidth: 1, borderColor: Colors.green + '55',
    padding: Spacing.sm,
  },
  resultTxt: { color: Colors.green, fontSize: FontSize.sm, fontWeight: FontWeight.bold },

  previewOverlay: {
    flex: 1, backgroundColor: '#000000bb',
    alignItems: 'center', justifyContent: 'center',
    padding: Spacing.lg,
  },
  previewSheet: {
    backgroundColor: Colors.surfaceHigh, borderRadius: Radius.lg,
    borderWidth: 1, borderColor: Colors.gold + '55',
    padding: Spacing.lg, gap: Spacing.sm, width: '100%',
  },
  previewTitle: { fontSize: FontSize.lg, fontWeight: FontWeight.bold, color: Colors.textPrimary, textAlign: 'center' },
  previewRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 2 },
  previewLabel: { fontSize: FontSize.sm, color: Colors.textSecondary },
  previewValue: { fontSize: FontSize.md, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  previewNote: { fontSize: FontSize.xs, color: Colors.textDim, textAlign: 'center', marginTop: 4 },
  staleWarningBox: {
    marginTop: Spacing.sm, padding: Spacing.sm, borderRadius: Radius.md,
    backgroundColor: Colors.red + '22', borderWidth: 1, borderColor: Colors.red + '66',
  },
  staleWarningTxt: { fontSize: FontSize.xs, color: Colors.red, lineHeight: 17 },
  previewBtnRow: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm },
  previewCancelBtn: {
    flex: 1, backgroundColor: Colors.surface, borderRadius: Radius.md,
    borderWidth: 1, borderColor: Colors.surface, paddingVertical: Spacing.sm, alignItems: 'center',
  },
  previewCancelTxt: { color: Colors.textSecondary, fontWeight: FontWeight.bold, fontSize: FontSize.sm },
  previewConfirmBtn: {
    flex: 1, backgroundColor: Colors.gold, borderRadius: Radius.md,
    paddingVertical: Spacing.sm, alignItems: 'center',
  },
  previewConfirmTxt: { color: Colors.bg, fontWeight: FontWeight.bold, fontSize: FontSize.sm },
});
