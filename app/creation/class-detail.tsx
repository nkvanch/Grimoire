// app/creation/class-detail.tsx
// Class detail with back button, collapsible sections, and safe re-selection.
import { identityLabelsFor } from '../../src/store/identityLabelsFor';
import { View, Text, StyleSheet } from 'react-native';
import { ScrollView } from '../../src/components/Lists';
import { Pressable } from '../../src/components/AccessibleControls';
import { useState, useEffect } from 'react';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useCharacterStore } from '../../src/store/characterStore';
import { useHomebrewStore } from '../../src/store/homebrewStore';
import { takeClassInCreation } from '../../src/content/creationClass';
import { useSafeGoBack } from '../../src/hooks/useSafeGoBack';
import { NonSrdBadge, isNonSrd } from '../../src/components/NonSrdBadge';
import { EditionBadge, OtherEditionNote } from '../../src/components/EditionBadge';
import { Colors, Spacing, Radius, FontSize, FontWeight } from '../../src/theme';
import { SafeBottomView } from '../../src/components/SafeBottomView';
import { RecordDetailPicture } from '../../src/components/RecordPicture';
import { SourceLine } from '../../src/components/SourceLine';
import { ClassBrowser } from '../../src/components/creation/classDetail/ClassBrowser';
import { ClassChangeModal, ChangePrompt } from '../../src/components/creation/classDetail/ClassChangeModal';
import { SubclassList } from '../../src/components/creation/classDetail/SubclassList';
import { useSubclassFilters } from '../../src/components/creation/classDetail/useSubclassFilters';
import { styles } from '../../src/components/creation/classDetail/classDetailStyles';

type ClassDetail = {
  savingThrows: string[];
  armorProf: string;
  weaponProf: string;
  toolProf: string;
  spellcasting: boolean;
};

const ABILITY_NAMES: Record<string, string> = { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' };

const CLASS_DETAIL: Record<string, ClassDetail> = {
  fighter: {
    savingThrows: ['Strength', 'Constitution'],
    armorProf: 'All armor, shields',
    weaponProf: 'Simple weapons, martial weapons',
    toolProf: 'None',
    spellcasting: false,
  },
  rogue: {
    savingThrows: ['Dexterity', 'Intelligence'],
    armorProf: 'Light armor',
    weaponProf: 'Simple weapons, hand crossbows, longswords, rapiers, shortswords',
    toolProf: 'Thieves\' tools',
    spellcasting: false,
  },
  wizard: {
    savingThrows: ['Intelligence', 'Wisdom'],
    armorProf: 'None',
    weaponProf: 'Daggers, darts, slings, quarterstaffs, light crossbows',
    toolProf: 'None',
    spellcasting: true,
  },
  cleric: {
    savingThrows: ['Wisdom', 'Charisma'],
    armorProf: 'Light, medium, shields',
    weaponProf: 'Simple weapons',
    toolProf: 'None',
    spellcasting: true,
  },
  barbarian: {
    savingThrows: ['Strength', 'Constitution'],
    armorProf: 'Light, medium, shields',
    weaponProf: 'Simple weapons, martial weapons',
    toolProf: 'None',
    spellcasting: false,
  },
  ranger: {
    savingThrows: ['Strength', 'Dexterity'],
    armorProf: 'Light, medium, shields',
    weaponProf: 'Simple weapons, martial weapons',
    toolProf: 'None',
    spellcasting: true,
  },
  paladin: {
    savingThrows: ['Wisdom', 'Charisma'],
    armorProf: 'All armor, shields',
    weaponProf: 'Simple weapons, martial weapons',
    toolProf: 'None',
    spellcasting: true,
  },
  druid: {
    savingThrows: ['Intelligence', 'Wisdom'],
    armorProf: 'Light, medium (non-metal), shields (non-metal)',
    weaponProf: 'Clubs, daggers, darts, javelins, maces, quarterstaffs, scimitars, slings, spears',
    toolProf: 'Herbalism kit',
    spellcasting: true,
  },
  bard: {
    savingThrows: ['Dexterity', 'Charisma'],
    armorProf: 'Light armor',
    weaponProf: 'Simple weapons, hand crossbows, longswords, rapiers, shortswords',
    toolProf: 'Three musical instruments',
    spellcasting: true,
  },
  monk: {
    savingThrows: ['Strength', 'Dexterity'],
    armorProf: 'None',
    weaponProf: 'Simple weapons, shortswords',
    toolProf: 'One artisan tool or musical instrument',
    spellcasting: false,
  },
  sorcerer: {
    savingThrows: ['Constitution', 'Charisma'],
    armorProf: 'None',
    weaponProf: 'Daggers, darts, slings, quarterstaffs, light crossbows',
    toolProf: 'None',
    spellcasting: true,
  },
  warlock: {
    savingThrows: ['Wisdom', 'Charisma'],
    armorProf: 'Light armor',
    weaponProf: 'Simple weapons',
    toolProf: 'None',
    spellcasting: true,
  },
  // private pack reads its facts from the class record itself, like the 2024 classes.
};

/**
 * Strips everything granted by the previously-selected class so re-selecting a
 * class starts clean. Without this, going back and choosing a different class
 * piles up old features/choices/resources and double-counts HP.
 */

export default function ClassDetailScreen() {
  const router = useRouter();
  const safeGoBack = useSafeGoBack('/(tabs)');
  const { id } = useLocalSearchParams<{ id: string }>();
  const draft    = useCharacterStore(s => s.draft);
  const setDraft = useCharacterStore(s => s.setDraft);
  const rules    = useCharacterStore(s => s.rules);

  const [openSection, setOpenSection] = useState<string | null>(null);
  const [browseLayer, setBrowseLayer] = useState<'summary' | 'progression' | 'features'>('summary');
  const [expandedFeature, setExpandedFeature] = useState<string | null>(null);
  const subclassFilters = useSubclassFilters();

  // Custom-styled class-change confirmation (replaces native Alert)
  const [changePrompt, setChangePrompt] = useState<ChangePrompt | null>(null);
  const homebrewSubclasses = useHomebrewStore(s => s.subclasses);
  const getMergedContentDB = useHomebrewStore(s => s.getMergedContentDB);

  // getMergedContentDB() (not a plain official+homebrew concat) so a
  // homebrew class sharing an official id correctly wins, matching the
  // precedence rule every other content-resolution site in the app already
  // follows (audit finding CONTENT-1/2/3/4 — this call site previously
  // spread official first, so .find() always returned the official entry).
  const cls    = getMergedContentDB().classes.find(c => c.id === id);
  const detail = id ? CLASS_DETAIL[id] : null;
  // The 2024 (5.5e) classes are official content with no CLASS_DETAIL entry: they read their facts from the class itself.
  const isHomebrewClass = !!cls && useHomebrewStore.getState().classes.some(c => c.id === cls.id);
  const isOfficial2024 = !!cls && !isHomebrewClass && (cls.rulesetId === 'dnd5e-2024' || !detail);

  useEffect(() => {
    if (!cls || !draft) safeGoBack();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- checked once on arrival: saving clears the draft while this screen is still in the stack
  }, []);

  if (!cls || !draft) return null;

  const targetLevel: number = (() => {
    try { return JSON.parse(draft.notes || '{}').targetLevel ?? 1; }
    catch { return 1; }
  })();

  function selectClass() {
    const isReselect  = !!draft!.identity.classId && draft!.identity.classId !== cls!.id;

    function doSelect() {
      setDraft(takeClassInCreation(draft!, cls!, targetLevel, rules, getMergedContentDB()));
      router.dismissTo('/creation/hub');
    }

    // Q29: if switching away from an already-selected class, warn clearly what
    // will be lost so the player can make an informed decision.
    if (isReselect) {
      const classFeatures = draft!.features
        .filter(f => f.source.kind === 'class' || f.source.kind === 'subclass')
        .map(f => f.name);
      const resolvedChoices = draft!.choices
        .filter(c => c.resolved && c.grantedAt > 0)
        .length;
      const resolvedAsis = draft!.choices
        .filter(c => c.resolved && c.definition.kind === 'asi')
        .length;
      const hadSpells = !!draft!.spellcasting;
      const newHadSpells = detail?.spellcasting ?? !!cls!.spellcastingAbility;

      const lines: string[] = [
        `Switching from ${identityLabelsFor(draft!).class || draft!.identity.classId} to ${cls!.name}.`,
        '',
        'This will remove:',
        `• ${classFeatures.length} class feature${classFeatures.length !== 1 ? 's' : ''} (${classFeatures.slice(0, 3).join(', ')}${classFeatures.length > 3 ? '…' : ''})`,
        `• ${resolvedChoices} resolved choice${resolvedChoices !== 1 ? 's' : ''} (skill picks, equipment, spells)`,
        resolvedAsis > 0 ? `• ${resolvedAsis} Ability Score Improvement${resolvedAsis !== 1 ? 's' : ''}` : null,
        hadSpells && !newHadSpells ? '• Spellcasting block (new class has no spells)' : null,
        '',
        'HP will be recalculated using the new hit die.',
      ].filter(Boolean) as string[];

      setChangePrompt({
        lines,
        className: cls!.name,
        onConfirm: () => { setChangePrompt(null); doSelect(); },
      });
    } else {
      doSelect();
    }
  }

  function toggle(section: string) {
    setOpenSection(prev => prev === section ? null : section);
  }

  return (
    <>
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
    >

      <View style={styles.headingRow}>
        <Text style={styles.heading}>{cls.name}</Text>
        {!detail && !isOfficial2024 && (
          <View style={styles.homebrewTag}>
            <Text style={styles.homebrewTagTxt}>Homebrew</Text>
          </View>
        )}
        {!isHomebrewClass && <EditionBadge item={cls} official />}
        {(!!detail || isOfficial2024) && isNonSrd(cls.srd, cls.rulesetId) && <NonSrdBadge />}
      </View>
      <RecordDetailPicture record={cls} />
      {!isHomebrewClass && <OtherEditionNote item={cls} />}
      <View style={styles.divider} />

      <ClassBrowser
        cls={cls}
        browseLayer={browseLayer}
        setBrowseLayer={setBrowseLayer}
        expandedFeature={expandedFeature}
        setExpandedFeature={setExpandedFeature}
      />
      <SourceLine item={cls} />

      <View style={styles.divider} />

      {/* Proficiencies & Saving Throws — the one piece the three layers don't
          cover. Works for official (CLASS_DETAIL) and homebrew (cls fields). */}
      {(() => {
        // Saving throws: official from CLASS_DETAIL, homebrew from cls.savingThrows.
        const saves = detail
          ? detail.savingThrows
          : (cls.savingThrows ?? []).map(a => isOfficial2024 ? ABILITY_NAMES[a] ?? a : a.charAt(0).toUpperCase() + a.slice(1));
        // Proficiencies: official has prose strings; homebrew has profs arrays.
        const armor   = detail ? detail.armorProf  : (cls.armorProfs ?? []).join(', ');
        const weapons = detail ? detail.weaponProf : (cls.weaponProfs ?? []).join(', ');
        const tools   = detail ? detail.toolProf   : '';
        const hasAny  = saves.length > 0 || armor || weapons || tools;
        if (!hasAny) {
          return (
            <View style={styles.infoCard}>
              <Text style={styles.infoCardTxt}>
                Saving throws and proficiencies haven't been configured for this
                class yet. Edit it in the Homebrew tab to add them.
              </Text>
            </View>
          );
        }
        return (
          <>
            <CollapsibleSection
              title="Proficiencies & Saving Throws"
              open={openSection === 'profs'}
              onToggle={() => toggle('profs')}
            >
              {saves.length > 0 && <InfoRow label="Saving Throws" value={saves.join(', ')} />}
              {!!armor   && <InfoRow label="Armor"   value={armor} />}
              {!!weapons && <InfoRow label="Weapons" value={weapons} />}
              {!!tools   && <InfoRow label="Tools"   value={tools} />}
            </CollapsibleSection>

            {/* Homebrew with incomplete spellcasting config gets a gentle hint */}
            {!detail && !isOfficial2024 && cls.spellcastingAbility === undefined && !cls.spellcastingAbilityOptions?.length && (
              <View style={styles.infoCard}>
                <Text style={styles.infoCardTxt}>
                  If this is a spellcasting class, configure spellcasting in the
                  Homebrew tab so spell slots appear in the progression.
                </Text>
              </View>
            )}
          </>
        );
      })()}

      <SubclassList classId={cls.id} homebrewSubclasses={homebrewSubclasses} filters={subclassFilters} router={router} />

    </ScrollView>
    <SafeBottomView>
      <View style={styles.footer}>
        <Pressable style={styles.selectBtn} onPress={selectClass}>
          <Text style={styles.selectBtnText}>Select Class</Text>
        </Pressable>
      </View>
    </SafeBottomView>

    {/* Class-change confirmation — custom dark/gold modal (replaces native Alert) */}
    <ClassChangeModal changePrompt={changePrompt} setChangePrompt={setChangePrompt} />
    </>
  );
}

function CollapsibleSection({ title, open, onToggle, children }: {
  title: string; open: boolean; onToggle: () => void; children: React.ReactNode;
}) {
  return (
    <View style={csStyles.block}>
      <Pressable style={csStyles.header} onPress={onToggle}>
        <Text style={csStyles.title}>{title}</Text>
        <Text style={csStyles.caret}>{open ? '▲' : '▼'}</Text>
      </Pressable>
      {open && <View style={csStyles.body}>{children}</View>}
    </View>
  );
}

const csStyles = StyleSheet.create({
  block:  { marginBottom: Spacing.sm },
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    backgroundColor: Colors.surface, borderRadius: Radius.md,
    paddingVertical: Spacing.sm, paddingHorizontal: Spacing.md,
    borderWidth: 1, borderColor: Colors.surface,
  },
  title: { fontSize: FontSize.sm, fontWeight: FontWeight.bold, color: Colors.textSecondary, letterSpacing: 1 },
  caret: { fontSize: FontSize.sm, color: Colors.textDim },
  body:  { backgroundColor: Colors.surfaceHigh, borderRadius: Radius.md, padding: Spacing.md, marginTop: 2 },
});


function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoRow}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}
