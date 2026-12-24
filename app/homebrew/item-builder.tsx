// app/homebrew/item-builder.tsx
// category picker (Weapon/Armor/Wondrous Item/Potion/Scroll/Ring/Wand/Staff/
// Rod/Tool/Adventuring Gear/Other) with category-specific fields (weapon:
// MULTIPLE damage+type pairs + property tags; armor: AC+category), a rarity
// picker, and the mechanical-effect system (labeled "Additional Mechanical
// Effects" per request). Edit-mode reloads via homebrewDraft.
import { useState, useEffect } from 'react';
import { View, Text, StyleSheet, KeyboardAvoidingView, Platform } from 'react-native';
import { ScrollView } from '../../src/components/Lists';
import { Pressable, TextInput } from '../../src/components/AccessibleControls';
import { OriginFields, cleanOrigin } from '../../src/components/homebrew/OriginFields';
import type { ContentOrigin } from '../../src/engine/types';
import { useLocalSearchParams } from 'expo-router';
import { Item, Feature, DraftTrait, Entity, RulesetId } from '../../src/engine/types';
import { useHomebrewStore } from '../../src/store/homebrewStore';
import { usePendingSelectionStore } from '../../src/store/pendingSelectionStore';
import { GameRulesetPicker } from '../../src/components/homebrew/GameRulesetPicker';
import { gameIdForRuleset } from '../../src/content/rulesets';
import { useRequiredItemContextStore } from '../../src/store/requiredItemContextStore';
import { toItemIndexEntry } from '../../src/content/itemRepo.types';
import { itemMatchesConstraint } from '../../src/content/items/itemBrowse';
import { describeConstraint } from '../../src/content/items/equipmentDisplay';
import { Alert } from '../../src/utils/alert';
import { useSafeGoBack } from '../../src/hooks/useSafeGoBack';
import { useEdited } from '../../src/hooks/useDiscardGuard';
import { useLeaveGuard } from '../../src/hooks/useLeaveGuard';
import { SafeBottomView } from '../../src/components/SafeBottomView';
import { newDraftTrait, TraitEditorModal, EFFECT_KIND_LABELS as TRAIT_KIND_LABELS } from '../../src/components/homebrew/TraitEditor';
import { mechanicsLabel } from '../../src/content/featureMechanics';
import { simulate } from '../../src/engine/simulate';
import { equipItem } from '../../src/engine/inventory';
import { buildEquipmentSummaryRows } from '../../src/components/sheet/EquipmentPreviewModal';
import { HomebrewTestModal, Row } from '../../src/components/homebrew/HomebrewTestModal';
import { useCharacterStore } from '../../src/store/characterStore';
import { makeEmptyEntity, DEFAULT_RULES } from '../../src/engine/defaults';
import { mergeHomebrewDefinition } from '../../src/engine/homebrewRoundTrip';
import { compileItemFeature, compileItemProperties, type ItemDraft } from '../../src/content/homebrewCompile';
import { MASTERY_RULES, masteryInPropertiesText, setMasteryInPropertiesText, type MasteryProperty } from '../../src/content/weaponMastery';
import { hydrateItemBuilder, serializeItemBuilder } from '../../src/engine/homebrewNestedSerializers';
import { Colors, Spacing, Radius, FontSize, FontWeight } from '../../src/theme';
import { PictureField } from '../../src/components/homebrew/PictureField';
import { picturesOf, withPictures, type RecordPictures } from '../../src/content/recordPictures';
import { NAME_INPUT } from '../../src/components/nameInput';

function toId(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
}

type ItemCategory = 'weapon' | 'armor' | 'wondrous' | 'potion' | 'scroll' | 'ring' | 'wand' | 'staff' | 'rod' | 'tool' | 'gear' | 'other';
const CATEGORIES: { key: ItemCategory; label: string }[] = [
  { key: 'weapon', label: 'Weapon' }, { key: 'armor', label: 'Armor' },
  { key: 'wondrous', label: 'Wondrous Item' }, { key: 'potion', label: 'Potion' },
  { key: 'scroll', label: 'Scroll' }, { key: 'ring', label: 'Ring' },
  { key: 'wand', label: 'Wand' }, { key: 'staff', label: 'Staff' }, { key: 'rod', label: 'Rod' },
  { key: 'tool', label: 'Tool' }, { key: 'gear', label: 'Adventuring Gear' }, { key: 'other', label: 'Other' },
];
const RARITIES = ['common', 'uncommon', 'rare', 'very rare', 'legendary', 'artifact'];
const WEAPON_PROPERTY_TAGS = ['finesse', 'light', 'heavy', 'two-handed', 'versatile', 'thrown', 'reach', 'ammunition', 'loading', 'special'];
const ARMOR_CATEGORIES = ['light armor', 'medium armor', 'heavy armor', 'shield'];
const DAMAGE_TYPES = ['slashing','piercing','bludgeoning','fire','cold','lightning','acid','poison','necrotic','radiant','psychic','thunder','force'];

// Same map feat-builder.tsx uses for its "Edit Effect" card preview — kept
// as a local copy rather than a shared export since it's just UI-label
// sugar, not part of the compiler.
const EFFECT_KIND_LABELS: Record<string, string> = {
  none: 'Flavor only', ability_score: 'Ability score bonus', unarmored_defense: 'Unarmored Defense',
  ac_bonus: 'AC bonus', skill_proficiency: 'Skill proficiency', tool_proficiency: 'Tool proficiency',
  advantage_disadvantage: 'Advantage/Disadvantage', sense: 'Grants a sense', movement: 'Grants movement',
  movement_condition: 'Movement conditions', damage_resistance: 'Resistance', damage_immunity: 'Immunity',
  damage_vulnerability: 'Vulnerability',
};

type DamageEntry = { dice: string; damageType: string };

export default function ItemBuilderScreen() {
  const goBack   = useSafeGoBack('/(tabs)');
  const saveItem = useHomebrewStore(s => s.saveItem);
  const homebrewItemsList = useHomebrewStore(s => s.items);
  const { editId } = useLocalSearchParams<{ editId?: string }>();
  const editing = editId ? homebrewItemsList.find(i => i.id === editId) ?? null : null;
  const draftRulesetId = useCharacterStore(s => s.draft?.rulesetId);
  const [rulesetId, setRulesetId] = useState<RulesetId | undefined>(() => editing ? editing.rulesetId : draftRulesetId);

  const [name, setName]         = useState('');
  const [origin, setOrigin] = useState<ContentOrigin | undefined>(undefined);
  const [cost, setCost]         = useState('');
  const [weight, setWeight]     = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);
  const [testOpen, setTestOpen] = useState(false);
  const [testRows, setTestRows] = useState<Row[]>([]);

  const [category, setCategory] = useState<ItemCategory>('gear');
  const [rarity, setRarity]     = useState<string | null>(null);
  // the icon and the detail picture (content/recordPictures.ts); a new icon drops the old detail picture
  const [pictures, setPictures] = useState<RecordPictures>({});
  const imageUri = pictures.imageUri;
  const [armorCategory, setArmorCategory] = useState('light armor');
  const [weaponProps, setWeaponProps] = useState<string[]>([]);
  const [extraProps, setExtraProps] = useState('');
  // STARTING-EQUIPMENT-2: explicit Weapon Class / Weapon Range controls —
  // feed the SAME independent-axis properties itemMatchesConstraint()
  // already reads (isMartialWeapon/isRangedWeapon's explicit override
  // path), rather than relying on the player discovering the
  // "type martial into Additional Properties" workaround. null = unset
  // (existing weapon-authoring behavior, unaffected — isMartialWeapon/
  // isRangedWeapon fall back to their existing name/tag heuristics).
  const [weaponClass, setWeaponClass] = useState<'simple' | 'martial' | null>(null);
  const [weaponRangeSel, setWeaponRangeSel] = useState<'melee' | 'ranged' | null>(null);

  // STARTING-EQUIPMENT-2: when reached from a constrained required
  // a filtered picker), this carries the constraint/remaining-count
  // context across the trip. Read via the reactive hook (not a one-shot
  // peek) since nothing else mutates it while this screen is open — see
  // requiredItemContextStore.ts's own header comment for the full
  // round-trip design. Not consumed here: equipment.tsx consumes it once
  // it has fully handled the return trip (resolved, reopened, or
  // cancelled), so Back/Cancel from this screen (which never calls
  // setResult) correctly reopens the exact same in-progress picker.
  const requiredContext = useRequiredItemContextStore(s => s.context);

  // Weapon damage: a real list now, not a single dice+type pair — a weapon
  // that deals e.g. both slashing AND necrotic damage (like the hand-authored
  // one entry. Maps directly onto AbilityEffect[], which already supported
  // this — the old UI just never exposed more than one.
  const [weaponDamage, setWeaponDamage] = useState<DamageEntry[]>([{ dice: '1d8', damageType: 'slashing' }]);

  const [acValue, setAcValue]   = useState('');
  const [acAddsDex, setAcAddsDex] = useState(false);

  // Any additional mechanical effect (stat bonus, sense, resistance, etc.) —
  // the same DraftTrait/TraitEditorModal system feat-builder.tsx uses, giving
  // 3-kind bespoke picker. Armor's AC formula stays a separate, always-on
  // field on the armor category itself (below), since it isn't one of
  // TraitEditor's kinds and every armor item needs it, not just some.
  const [trait, setTrait]     = useState<DraftTrait>(() => newDraftTrait('Effect'));
  const [traitOpen, setTraitOpen] = useState(false);
  const [mechanicsTouched, setMechanicsTouched] = useState(false);

  useEffect(() => {
    if (!editing) return;
    setName(editing.name);
    setOrigin(editing.origin);
    setRulesetId(editing.rulesetId);
    setCost(editing.cost === '-' ? '' : editing.cost);
    setWeight(editing.weight ? String(editing.weight) : '');
    setPictures(picturesOf(editing));
    const draft = hydrateItemBuilder(editing).draft as Record<string, unknown> | null;
    if (draft) {
      setDescription(String(draft.description ?? ''));
      setCategory((draft.category as ItemCategory) ?? 'gear');
      setRarity((draft.rarity as string) ?? null);
      setArmorCategory(String(draft.armorCategory ?? 'light armor'));
      setWeaponProps((draft.weaponProps as string[]) ?? []);
      setExtraProps(String(draft.extraProps ?? ''));
      setWeaponClass((draft.weaponClass as 'simple' | 'martial') ?? null);
      setWeaponRangeSel((draft.weaponRangeSel as 'melee' | 'ranged') ?? null);
      setWeaponDamage(
        (draft.weaponDamage as DamageEntry[])
        ?? (draft.dmgDice ? [{ dice: String(draft.dmgDice), damageType: String(draft.dmgType ?? 'slashing') }] : [{ dice: '1d8', damageType: 'slashing' }])
      );
      setAcValue(String(draft.acValue ?? ''));
      setAcAddsDex(!!draft.acAddsDex);
      // The compiled Feature can't be losslessly reversed back into a
      // DraftTrait (effects are already-compiled Effect objects) — edit mode
      // falls back to "Flavor only" with a generic description, same
      // accepted limitation feat-builder.tsx's edit-mode recovery has,
      // unless a DraftTrait was itself persisted (any item saved after this
      // migration).
      const legacySummary = mechanicsLabel(editing.features);
      setTrait((draft.trait as DraftTrait) ?? { ...newDraftTrait('Effect'), ...(legacySummary !== 'Flavor only' ? { mechanicsSummary: legacySummary } : {}) });
    } else {
      setDescription(editing.features[0]?.description ?? '');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fills the form once per record: a store refresh must not wipe unsaved edits
  }, [editing?.id]);

  // STARTING-EQUIPMENT-2: prefill category/weaponClass/weaponRange/
  // armorCategory from the constraint when launched from a constrained
  // required picker — helps the player create a valid item on the first
  // try. Skipped in edit mode (editing an existing item should never be
  // silently reshaped by an unrelated in-flight equipment choice) and only
  // runs once on mount (an empty dep array — the constraint doesn't change
  // while this screen is open).
  useEffect(() => {
    if (!requiredContext || editing) return;
    const c = requiredContext.constraint;
    if (c.category === 'weapon') {
      setCategory('weapon');
      if (c.weaponClass) setWeaponClass(c.weaponClass);
      if (c.weaponRange) setWeaponRangeSel(c.weaponRange);
    } else if (c.category === 'armor') {
      setCategory('armor');
      if (c.armorWeight) setArmorCategory(`${c.armorWeight} armor`);
    } else if (c.category === 'shield') {
      setCategory('armor');
      setArmorCategory('shield');
    } else if (c.category === 'tool') {
      setCategory('tool');
    } else if (c.category === 'gear' || c.category === 'ammunition' || c.category === 'focus') {
      setCategory('gear');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function toggleWeaponProp(p: string) {
    setMechanicsTouched(true);
    setWeaponProps(prev => prev.includes(p) ? prev.filter(x => x !== p) : [...prev, p]);
  }
  function addDamageEntry() {
    setMechanicsTouched(true);
    setWeaponDamage(prev => [...prev, { dice: '1d6', damageType: 'slashing' }]);
  }
  function updateDamageEntry(i: number, patch: Partial<DamageEntry>) {
    setMechanicsTouched(true);
    setWeaponDamage(prev => prev.map((d, idx) => idx === i ? { ...d, ...patch } : d));
  }
  function removeDamageEntry(i: number) {
    setMechanicsTouched(true);
    setWeaponDamage(prev => prev.length > 1 ? prev.filter((_, idx) => idx !== i) : prev);
  }

  // What the builder's inputs compile to is in content/homebrewCompile.ts (shared with the desktop app).
  function currentDraft(): ItemDraft {
    return {
      name, origin, cost, weight, description, category, rarity, armorCategory, weaponProps, extraProps, weaponClass, weaponRangeSel,
      weaponDamage, acValue, acAddsDex, trait, imageUri, rulesetId,
    };
  }

  function buildFeature(id: string): Feature | null {
    return compileItemFeature(currentDraft(), id);
  }

  function buildProperties(): string[] {
    return compileItemProperties(currentDraft());
  }

  function buildItem(id: string): Item {
    const feature = buildFeature(id)!;
    const originalDraft = editing ? hydrateItemBuilder(editing).draft : null;
    const draft = { description, category, rarity, armorCategory, weaponProps, extraProps, weaponDamage, weaponClass, weaponRangeSel, acValue, acAddsDex, trait };
    const mechanicsChanged = !editing || mechanicsTouched || (originalDraft !== null && JSON.stringify(draft) !== JSON.stringify({ ...originalDraft, editorFeatureId: undefined }));
    const built = mergeHomebrewDefinition(editing, { id, name: name.trim(), origin: cleanOrigin(origin), weight: parseFloat(weight) || 0, cost: cost.trim() || '-',
      properties: buildProperties(), features: [feature], imageUri, rulesetId, homebrewDraft: draft });
    return withPictures(pictures, serializeItemBuilder(editing, built, draft, mechanicsChanged));
  }

  // Read-only test: equip the draft item onto a disposable level-1 scratch
  // entity and show the same before/after summary the real in-play equip
  // preview shows (EquipmentPreviewModal.tsx) — AC, other derived-stat
  // changes, new/removed weapon attacks, resistance/immunity gained. No
  // save, no real character touched anywhere. The scratch entity needs the
  // draft item pre-loaded into `inventory.carried` since equipItem() (like
  // the real equip flow) only moves an item that's already there.
  function runTest() {
    const id = editing?.id ?? (toId(name) || 'test_item');
    const item = buildItem(id);
    const empty = makeEmptyEntity('homebrew-test');
    const scratch: Entity = {
      ...empty,
      identity: { ...empty.identity, level: 1 },
      inventory: {
        ...empty.inventory,
        carried: [{ itemId: item.id, quantity: 1, attuned: false, features: [] }],
      },
    };
    const { before, after } = simulate(scratch, e => equipItem(e, item.id, item, DEFAULT_RULES), DEFAULT_RULES);
    const rows = buildEquipmentSummaryRows(before, after);
    // Weapon to-hit/damage bonuses are computed by computeWeaponAttackBonuses()
    // (src/engine/pipeline.ts), which resolves the item's definition from
    // itemRepo/homebrewStore by id to read its damage-die feature and
    // properties (finesse/ranged/magic-bonus text) — an unsaved draft item
    // isn't in either catalog, so that lookup finds nothing and the "New
    // attack" row this weapon would otherwise get never appears. AC/
    // resistance/other trait-effect rows are unaffected (they read the
    // already-hydrated feature directly, no catalog lookup needed). Same
    // disclosed-gap pattern feat-builder.tsx uses for ability/skill choices
    // — surface it rather than silently under-report.
    if (category === 'weapon' && weaponDamage.some(d => d.dice.trim())) {
      rows.push({ label: "This weapon's to-hit/damage bonus isn't shown here — save the item first, then check its Attacks entry on a character sheet." });
    }
    setTestRows(rows);
    setTestOpen(true);
  }

  async function handleSave() {
    if (!name.trim() || saving) return;
    setSaving(true);
    const id = editing?.id ?? ('hb_' + (toId(name) || 'item') + '_' + Date.now().toString(36));
    const item = buildItem(id);

    try {
      await saveItem('item', item);
      if (requiredContext) {
        // STARTING-EQUIPMENT-2: ALWAYS save, regardless of eligibility —
        // an item invalid for THIS required choice may still be a
        // exact same authoritative itemMatchesConstraint() every other
        // item-picking surface uses; never a bespoke eligibility check
        // here.
        const entry = toItemIndexEntry(item);
        const eligible = itemMatchesConstraint(entry, requiredContext.constraint);
        useRequiredItemContextStore.getState().setResult(
          eligible
            ? { kind: 'eligible', itemId: item.id, requiredChoiceId: requiredContext.requiredChoiceId }
            : { kind: 'ineligible', itemId: item.id, requiredChoiceId: requiredContext.requiredChoiceId, reason: describeConstraint(requiredContext.constraint) }
        );
      } else {
        // SAVE-AND-ADD-1: lets the "+ Add Additional Item" flow (character
        // creation's Starting Equipment screen), if that's what sent us
        // here, add this item automatically on return instead of making
        // the player find it again. No-op for every other caller (nothing
        // consumes this key elsewhere).
        usePendingSelectionStore.getState().setPending('equipment_additional_item', item.id);
      }
      leave();
      goBack();
    } catch (e) {
      console.error('[item-builder] save failed:', e);
      Alert.alert('Save failed', e instanceof Error ? e.message : 'Something went wrong. Check the console for details.');
    } finally {
      setSaving(false);
    }
  }

  // Leaving with unsaved edits asks first; the save itself does not (src/hooks/useDiscardGuard.ts).
  const edited = useEdited(() => buildItem(editing?.id ?? 'draft'), editing?.id);
  const leave = useLeaveGuard(edited);

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.header}>
        <Pressable style={styles.backBtn} onPress={goBack}>
          <Text style={styles.backTxt}>← Back</Text>
        </Pressable>
        <Text style={styles.title}>{editing ? 'Edit Item' : 'New Item'}</Text>
      </View>

      {requiredContext && (
        <View style={styles.constraintBanner}>
          <Text style={styles.constraintBannerTxt}>
            Creating an item for: {describeConstraint(requiredContext.constraint)}
            {'  ·  '}Remaining: {requiredContext.quantity - requiredContext.alreadySelectedItemIds.length}
          </Text>
        </View>
      )}

      <ScrollView style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.fieldLabel}>Item Name *</Text>
        <TextInput {...NAME_INPUT} style={styles.input} value={name} onChangeText={setName}
          placeholder="e.g. Cloak of the Deep" placeholderTextColor={Colors.textDim} />

        <OriginFields value={origin} onChange={setOrigin} />

        <Text style={styles.fieldLabel}>Game / Ruleset</Text>
        <GameRulesetPicker value={rulesetId} onChange={setRulesetId} defaultGameId={gameIdForRuleset(draftRulesetId)} />

        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.fieldLabel}>Cost</Text>
            <TextInput style={styles.input} value={cost} onChangeText={setCost}
              placeholder="e.g. 500 gp" placeholderTextColor={Colors.textDim} />
          </View>
          <View style={{ width: 110 }}>
            <Text style={styles.fieldLabel}>Weight (lb)</Text>
            <TextInput style={styles.input} value={weight} onChangeText={setWeight}
              placeholder="0" placeholderTextColor={Colors.textDim} keyboardType="numeric" />
          </View>
        </View>

        <Text style={styles.fieldLabel}>Description</Text>
        <TextInput style={[styles.input, styles.textArea]} value={description} onChangeText={value => { setMechanicsTouched(true); setDescription(value); }}
          placeholder="What does this item do?" placeholderTextColor={Colors.textDim}
          multiline textAlignVertical="top" />

        <PictureField value={pictures} onChange={setPictures} />

        <Text style={styles.fieldLabel}>Category</Text>
        <View style={styles.chipWrap}>
          {CATEGORIES.map(c => (
            <Pressable key={c.key} style={[styles.chip, category === c.key && styles.chipActive]} onPress={() => { setMechanicsTouched(true); setCategory(c.key); }}>
              <Text style={[styles.chipTxt, category === c.key && styles.chipTxtActive]}>{c.label}</Text>
            </Pressable>
          ))}
        </View>

        {category === 'weapon' && (
          <View style={styles.effectPanel}>
            <Text style={styles.fieldLabel}>Weapon Properties</Text>
            <View style={styles.chipWrap}>
              {WEAPON_PROPERTY_TAGS.map(p => (
                <Pressable key={p} style={[styles.chip, weaponProps.includes(p) && styles.chipActive]} onPress={() => toggleWeaponProp(p)}>
                  <Text style={[styles.chipTxt, weaponProps.includes(p) && styles.chipTxtActive]}>{p}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={[styles.fieldLabel, { marginTop: Spacing.sm }]}>Weapon Class</Text>
            <Text style={styles.hint}>Used to match "Choose a Martial/Simple Weapon"-style equipment requirements. Leave unset for a weapon that doesn't need to satisfy one of those.</Text>
            <View style={styles.chipWrap}>
              <Pressable style={[styles.chip, weaponClass === null && styles.chipActive]} onPress={() => { setMechanicsTouched(true); setWeaponClass(null); }}>
                <Text style={[styles.chipTxt, weaponClass === null && styles.chipTxtActive]}>Unset</Text>
              </Pressable>
              <Pressable style={[styles.chip, weaponClass === 'simple' && styles.chipActive]} onPress={() => { setMechanicsTouched(true); setWeaponClass('simple'); }}>
                <Text style={[styles.chipTxt, weaponClass === 'simple' && styles.chipTxtActive]}>Simple</Text>
              </Pressable>
              <Pressable style={[styles.chip, weaponClass === 'martial' && styles.chipActive]} onPress={() => { setMechanicsTouched(true); setWeaponClass('martial'); }}>
                <Text style={[styles.chipTxt, weaponClass === 'martial' && styles.chipTxtActive]}>Martial</Text>
              </Pressable>
            </View>

            <Text style={[styles.fieldLabel, { marginTop: Spacing.sm }]}>Weapon Range</Text>
            <View style={styles.chipWrap}>
              <Pressable style={[styles.chip, weaponRangeSel === null && styles.chipActive]} onPress={() => { setMechanicsTouched(true); setWeaponRangeSel(null); }}>
                <Text style={[styles.chipTxt, weaponRangeSel === null && styles.chipTxtActive]}>Unset</Text>
              </Pressable>
              <Pressable style={[styles.chip, weaponRangeSel === 'melee' && styles.chipActive]} onPress={() => { setMechanicsTouched(true); setWeaponRangeSel('melee'); }}>
                <Text style={[styles.chipTxt, weaponRangeSel === 'melee' && styles.chipTxtActive]}>Melee</Text>
              </Pressable>
              <Pressable style={[styles.chip, weaponRangeSel === 'ranged' && styles.chipActive]} onPress={() => { setMechanicsTouched(true); setWeaponRangeSel('ranged'); }}>
                <Text style={[styles.chipTxt, weaponRangeSel === 'ranged' && styles.chipTxtActive]}>Ranged</Text>
              </Pressable>
            </View>

            <Text style={[styles.fieldLabel, { marginTop: Spacing.sm }]}>Weapon Mastery</Text>
            <Text style={styles.hint}>The mastery property of this kind of weapon (2024 rules). Weapon Mastery offers it when a package adds a weapon type of the same name. Kept in Additional Properties as &quot;mastery: …&quot;.</Text>
            <View style={styles.chipWrap}>
              {[null, ...(Object.keys(MASTERY_RULES) as MasteryProperty[])].map(m => {
                const on = masteryInPropertiesText(extraProps) === m;
                return (
                  <Pressable key={m ?? 'unset'} testID={`item-mastery-${m ?? 'unset'}`} style={[styles.chip, on && styles.chipActive]}
                    onPress={() => { setMechanicsTouched(true); setExtraProps(setMasteryInPropertiesText(extraProps, m)); }}>
                    <Text style={[styles.chipTxt, on && styles.chipTxtActive]}>{m ? m[0].toUpperCase() + m.slice(1) : 'Unset'}</Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={[styles.fieldLabel, { marginTop: Spacing.sm }]}>Damage</Text>
            <Text style={styles.hint}>Most weapons have one damage entry; add more for weapons that deal multiple damage types (e.g. a flaming sword: slashing + fire).</Text>
            {weaponDamage.map((d, i) => (
              <View key={i} style={styles.damageRow}>
                <TextInput style={[styles.input, { flex: 1 }]} value={d.dice}
                  onChangeText={v => updateDamageEntry(i, { dice: v })}
                  placeholder="e.g. 1d8" placeholderTextColor={Colors.textDim} />
                <View style={{ flex: 2 }}>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.xs }}>
                    {DAMAGE_TYPES.map(t => (
                      <Pressable key={t} style={[styles.chip, d.damageType === t && styles.chipActive]} onPress={() => updateDamageEntry(i, { damageType: t })}>
                        <Text style={[styles.chipTxt, d.damageType === t && styles.chipTxtActive]}>{t}</Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                </View>
                {weaponDamage.length > 1 && (
                  <Pressable onPress={() => removeDamageEntry(i)} hitSlop={8} style={styles.removeDamageBtn}>
                    <Text style={styles.removeDamageTxt}>X</Text>
                  </Pressable>
                )}
              </View>
            ))}
            <Pressable style={styles.addDamageBtn} onPress={addDamageEntry}>
              <Text style={styles.addDamageTxt}>+ Add another damage type</Text>
            </Pressable>
          </View>
        )}
        {category === 'armor' && (
          <View style={styles.effectPanel}>
            <Text style={styles.fieldLabel}>Armor Category</Text>
            <View style={styles.chipWrap}>
              {ARMOR_CATEGORIES.map(a => (
                <Pressable key={a} style={[styles.chip, armorCategory === a && styles.chipActive]} onPress={() => { setMechanicsTouched(true); setArmorCategory(a); }}>
                  <Text style={[styles.chipTxt, armorCategory === a && styles.chipTxtActive]}>{a}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={[styles.fieldLabel, { marginTop: Spacing.sm }]}>Base AC</Text>
            <TextInput style={styles.input} value={acValue} onChangeText={value => { setMechanicsTouched(true); setAcValue(value); }}
              placeholder="e.g. 14" placeholderTextColor={Colors.textDim} keyboardType="numeric" />
            <Pressable style={[styles.toggle, acAddsDex && styles.toggleActive]} onPress={() => { setMechanicsTouched(true); setAcAddsDex(v => !v); }}>
              <Text style={[styles.toggleTxt, acAddsDex && styles.toggleTxtActive]}>
                {acAddsDex ? 'Adds DEX modifier (light/medium)' : 'Flat AC (heavy)'}
              </Text>
            </Pressable>
            {acAddsDex && armorCategory === 'medium armor' && (
              <Text style={styles.hint}>Dex bonus capped at +2, per medium armor's rule.</Text>
            )}
            <Text style={styles.hint}>Changes AC on the combat sheet while equipped.</Text>
          </View>
        )}

        {category !== 'gear' && category !== 'tool' && (
          <>
            <Text style={styles.fieldLabel}>Rarity</Text>
            <Text style={styles.hint}>Leave on "None" for mundane gear that just happens to be in this category.</Text>
            <View style={styles.chipWrap}>
              <Pressable style={[styles.chip, rarity === null && styles.chipActive]} onPress={() => { setMechanicsTouched(true); setRarity(null); }}>
                <Text style={[styles.chipTxt, rarity === null && styles.chipTxtActive]}>None</Text>
              </Pressable>
              {RARITIES.map(r => (
                <Pressable key={r} style={[styles.chip, rarity === r && styles.chipActive]} onPress={() => { setMechanicsTouched(true); setRarity(r); }}>
                  <Text style={[styles.chipTxt, rarity === r && styles.chipTxtActive]}>{r}</Text>
                </Pressable>
              ))}
            </View>
          </>
        )}

        <Text style={styles.fieldLabel}>Additional Properties (optional, comma-separated)</Text>
        <TextInput style={styles.input} value={extraProps} onChangeText={value => { setMechanicsTouched(true); setExtraProps(value); }}
          placeholder="Anything not covered above" placeholderTextColor={Colors.textDim} />

        <Text style={styles.fieldLabel}>Additional Mechanical Effect (optional)</Text>
        <Text style={styles.hint}>Layers on top of weapon damage / armor AC above — same effect system feats use (stat bonus, sense, resistance, proficiency, etc.). Granted while the item is equipped.</Text>
        <Pressable style={styles.effectCard} onPress={() => setTraitOpen(true)}>
          <Text style={styles.effectCardName}>Edit Effect</Text>
          <Text style={styles.effectCardDesc}>{trait.effectKind === 'none' && trait.mechanicsSummary ? trait.mechanicsSummary : (EFFECT_KIND_LABELS[trait.effectKind] ?? TRAIT_KIND_LABELS[trait.effectKind])}</Text>
        </Pressable>
      </ScrollView>

      <SafeBottomView>
        <View style={styles.footer}>
          <Pressable style={[styles.testBtn, !name.trim() && styles.btnDisabled]} onPress={runTest} disabled={!name.trim()}>
            <Text style={styles.testBtnTxt}>🧪 Test</Text>
          </Pressable>
          <Pressable style={[styles.saveBtn, (!name.trim() || saving) && styles.btnDisabled]} onPress={() => { void handleSave(); }} disabled={!name.trim() || saving}>
            <Text style={styles.saveBtnTxt}>{saving ? 'Saving...' : requiredContext ? 'Save & Select' : 'Save Item'}</Text>
          </Pressable>
        </View>
      </SafeBottomView>

      <TraitEditorModal
        trait={traitOpen ? trait : null}
        visible={traitOpen}
        onChange={value => { setMechanicsTouched(true); setTrait(value); }}
        onDone={() => setTraitOpen(false)}
        onDelete={() => { setMechanicsTouched(true); setTrait(newDraftTrait('Effect')); setTraitOpen(false); }}
        excludeKinds={['resource_ability', 'spell_grant']}
      />

      <HomebrewTestModal
        visible={testOpen}
        title={`Testing: ${name.trim() || 'New Item'}`}
        rows={testRows}
        onClose={() => setTestOpen(false)}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen:  { flex: 1, backgroundColor: Colors.bg },
  header:  { backgroundColor: Colors.surfaceHigh, paddingTop: Spacing.xl+8, paddingBottom: Spacing.md, paddingHorizontal: Spacing.md, borderBottomWidth: 1, borderBottomColor: Colors.border },
  backBtn: { marginBottom: 4 },
  backTxt: { color: Colors.gold, fontSize: FontSize.md, fontWeight: FontWeight.bold },
  title:   { fontSize: FontSize.xl, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  constraintBanner: {
    backgroundColor: Colors.gold + '18', borderBottomWidth: 1, borderBottomColor: Colors.gold + '66',
    paddingVertical: Spacing.sm, paddingHorizontal: Spacing.md,
  },
  constraintBannerTxt: { fontSize: FontSize.sm, fontWeight: FontWeight.bold, color: Colors.gold },
  scroll:  { flex: 1 },
  content: { padding: Spacing.md, gap: Spacing.sm, paddingBottom: Spacing.xxl },
  fieldLabel: { fontSize: FontSize.xs, color: Colors.textSecondary, letterSpacing: 1, fontWeight: FontWeight.bold, marginTop: Spacing.xs },
  input:   { backgroundColor: Colors.surface, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.border, padding: Spacing.sm, color: Colors.textPrimary, fontSize: FontSize.md },
  textArea:{ minHeight: 90 },
  hint:    { fontSize: FontSize.xs, color: Colors.textDim, lineHeight: 16, fontStyle: 'italic' },
  row:     { flexDirection: 'row', gap: Spacing.sm },
  effectPanel: { backgroundColor: Colors.surface, borderRadius: Radius.lg, borderWidth: 1, borderColor: Colors.surface, padding: Spacing.md, gap: Spacing.xs, marginTop: Spacing.xs },
  chip:      { backgroundColor: Colors.surfaceHigh, borderRadius: Radius.sm, paddingHorizontal: Spacing.sm, paddingVertical: 4, borderWidth: 1, borderColor: Colors.surfaceHigh },
  chipActive:{ borderColor: Colors.gold, backgroundColor: Colors.picked },
  chipTxt:   { fontSize: FontSize.xs, color: Colors.textSecondary },
  chipTxtActive: { color: Colors.pickedInk, fontWeight: FontWeight.bold },
  chipWrap:  { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  toggle:  { backgroundColor: Colors.surfaceHigh, borderRadius: Radius.md, padding: Spacing.sm, alignItems: 'center', borderWidth: 1, borderColor: Colors.surfaceHigh, marginTop: Spacing.xs },
  toggleActive: { borderColor: Colors.gold, backgroundColor: Colors.picked },
  toggleTxt:    { color: Colors.textSecondary, fontSize: FontSize.sm },
  toggleTxtActive: { color: Colors.pickedInk, fontWeight: FontWeight.bold },
  effectCard: {
    backgroundColor: Colors.surface, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.surface, padding: Spacing.md,
  },
  effectCardName: { fontSize: FontSize.md, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  effectCardDesc: { fontSize: FontSize.sm, color: Colors.textSecondary, marginTop: 2 },
  btnDisabled: { opacity: 0.4 },
  footer:    { flexDirection: 'row', gap: Spacing.sm, padding: Spacing.sm, backgroundColor: Colors.surfaceHigh, borderTopWidth: 1, borderTopColor: Colors.border },
  testBtn:   { flex: 1, backgroundColor: Colors.surface, borderRadius: Radius.md, borderWidth: 1, borderColor: Colors.surface, padding: Spacing.md, alignItems: 'center' },
  testBtnTxt:{ textAlign: 'center', color: Colors.textSecondary, fontWeight: FontWeight.bold, fontSize: FontSize.md },
  saveBtn:   { flex: 1, backgroundColor: Colors.gold, borderRadius: Radius.md, padding: Spacing.md, alignItems: 'center' },
  saveBtnTxt:{ textAlign: 'center', color: Colors.bg, fontWeight: FontWeight.bold, fontSize: FontSize.md },
  damageRow: { flexDirection: 'row', gap: Spacing.xs, alignItems: 'center', marginBottom: Spacing.xs },
  removeDamageBtn: { padding: Spacing.xs },
  removeDamageTxt: { color: Colors.red, fontSize: FontSize.md, fontWeight: FontWeight.bold },
  addDamageBtn: { alignSelf: 'flex-start', marginTop: 2 },
  addDamageTxt: { color: Colors.gold, fontSize: FontSize.xs, fontWeight: FontWeight.bold },
});
