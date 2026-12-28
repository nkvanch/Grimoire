// src/components/sheet/TabExploration.tsx
// Exploration view — the non-combat half of the character sheet's first tab.
// Surfaces everything a player reaches for OUT of combat, with quick edit
// controls (HP, conditions, senses, notes) so the DM doesn't have to flip back
// to the combat view mid-scene.
//
// Honest scope notes:
//  • "Utility" abilities/spells are NOT auto-detected — the content has no such
//    tag. Instead the player can manually STAR a feature as exploration-relevant
//    (persisted as an explorationTag on the feature); a filter toggle then shows
//    starred-only. Spells show all known, with level + tap-for-description.
//  • Fly/swim/climb come from derived.movement (grant_movement effects). Empty
//    until a race/item/spell grants them.
import { conditionName } from '../../content/conditions/lookup';
import { findBeastForm } from '../../content/runtimeRules';
import { useState, useMemo, memo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { ScrollView } from '../Lists';
import { Pressable, TextInput } from '../AccessibleControls';
import { Modal } from '../AppModal';
import { PopupCard } from '../PopupCard';
import { Entity, Ability, SkillName, CampaignRules, ItemInstance, Spell, DurationTracker } from '../../engine/types';
import { recomputeDerived } from '../../engine/pipeline';
import { hitPointsAtRisk } from '../../engine/formHitPoints';
import { skillCheck } from '../../engine/skillCheck';
import { AsiFeatPicker } from '../AsiFeatPicker';
import { HpModal } from './HpModal';
import { ConcentrationModal } from './ConcentrationModal';
import { useCharacterStore } from '../../store/characterStore';
import { useDiceLogStore } from '../../store/diceLogStore';
import { useHomebrewStore } from '../../store/homebrewStore';
import { resolveSpellById } from '../../content/contentResolution';
import { itemRepo } from '../../content/itemRepo';
import { proficiencyLabel } from '../../content/identityLabels';
import { Colors } from '../../theme';
import { styles } from './exploration/tabExplorationStyles';
import { SensesModal, SENSE_LABELS, MANUAL_SENSES_FEATURE_ID } from './SensesModal';
import { MovementModal, MANUAL_MOVEMENT_FEATURE_ID } from './MovementModal';
import { NotesSection, StructuredNotes } from './exploration/NotesSection';
import { allSkills } from '../../content/vocabulary';

/** Every skill the vocabulary knows, the books' and the packs' (decision 5), read each time the tab draws. */
const sheetSkills = (): { name: SkillName; label: string; ability: Ability }[] =>
  allSkills().map(s => ({ name: s.id as SkillName, label: s.name, ability: s.ability }));

// Structured notes are serialized as pure JSON into entity.explorationNotes
// — its own field, not shared with the Notes tab's entity.notes (see that
// field's own doc comment for why: NOTES-CORRUPT-1). NOTES_MARKER is kept
// only for the one-time backward-compatible read path below, extracting
// exploration data out of entity.notes for a character saved before this
// field existed — never written back there again.
const NOTES_MARKER = '\n<<<GRIMOIRE_NOTES>>>\n';

function structuredFromJson(json: string, scratchFallback: string): StructuredNotes {
  try {
    const parsed = JSON.parse(json);
    return {
      scratch: parsed.scratch ?? scratchFallback,
      objectives: parsed.objectives ?? [],
      npcs: parsed.npcs ?? [],
      clues: parsed.clues ?? [],
      locations: parsed.locations ?? [],
    };
  } catch {
    return { scratch: scratchFallback, objectives: [], npcs: [], clues: [], locations: [] };
  }
}

export function parseNotes(explorationNotes: string | undefined, legacyEntityNotes: string): StructuredNotes {
  if (explorationNotes) return structuredFromJson(explorationNotes, explorationNotes);
  // Backward compatibility only: a character saved before explorationNotes
  // existed may still have exploration data embedded inside entity.notes
  // behind the legacy marker.
  if (legacyEntityNotes?.includes(NOTES_MARKER)) {
    const [scratch, json] = legacyEntityNotes.split(NOTES_MARKER);
    return structuredFromJson(json, scratch ?? '');
  }
  return { scratch: '', objectives: [], npcs: [], clues: [], locations: [] };
}
export function serializeNotes(n: StructuredNotes): string {
  return JSON.stringify(n);
}

interface Props {
  entity: Entity;
  rules: CampaignRules;
  onEntityUpdate: (updated: Entity) => void;
  onDamage: (amount: number, damageType?: string, isNonmagicalAttack?: boolean) => void;
  onHeal: (amount: number) => void;
  onAddCondition: (condId: string, duration: DurationTracker | null) => void;
  onRemoveCondition: (condId: string) => void;
  onSaveExplorationNotes: (notes: string) => void;
}

// Toggle a manual "exploration" star on a feature (persisted via explorationTag).
function toggleExplorationTag(entity: Entity, featureId: string, rules: CampaignRules): Entity {
  const features = entity.features.map(f =>
    f.id === featureId ? { ...f, explorationTag: !f.explorationTag } : f
  );
  return recomputeDerived({ ...entity, features }, rules);
}

function makeAdHocFeatChoice(): import('../../engine/types').ChoiceState {
  const id = `adhoc_feat_${Date.now().toString(36)}`;
  return {
    id, grantedAt: 0, resolved: false, selections: [],
    definition: { id, prompt: 'Take a feat', kind: 'asi', count: 1, pool: 'all', grants: [], required: false, resolved: false },
  };
}

function TabExplorationInner({
  entity, rules, onEntityUpdate, onDamage, onHeal, onAddCondition, onRemoveCondition, onSaveExplorationNotes,
}: Props) {
  const [sensesOpen, setSensesOpen] = useState(false);
  const [movementOpen, setMovementOpen] = useState(false);
  const [addFeatOpen, setAddFeatOpen] = useState(false);
  const [hpOpen, setHpOpen] = useState(false);
  // Concentration-check trigger on damage — TabCharacter.tsx has always had
  // this via its own local handleDamage wrapper; TabExploration's HpModal
  // called the raw onDamage prop directly with no such wrapper, so damage
  // taken while this tab was open never prompted a concentration save
  // (audit finding CONCENTRATION-EXPLORE-1). Same "read fresh state after
  // onDamage, since Zustand updates synchronously" pattern as TabCharacter.
  const [concOpen, setConcOpen] = useState(false);
  const [concDamage, setConcDamage] = useState(0);
  function handleDamage(amount: number, damageType?: string, isNonmagicalAttack?: boolean) {
    onDamage(amount, damageType, isNonmagicalAttack);
    const fresh = useCharacterStore.getState().characters.find(c => c.id === entity.id);
    if (fresh?.spellcasting?.concentrating) {
      setConcDamage(amount);
      setConcOpen(true);
    }
  }
  // Rules-engine blocker RE-AUDIT closure (3A): same visibility rule as
  // TabCharacter.tsx's HpModal — shown only while transformed into a form
  // that actually declares nonmagicalPhysicalResistance.
  const hp = hitPointsAtRisk(entity);
  const activeBeastForm = entity.wildShapeState?.active
    ? findBeastForm(entity.wildShapeState.formId)
    : undefined;
  const showNonmagicalOption = !!activeBeastForm?.nonmagicalPhysicalResistance;
  const [condOpen, setCondOpen] = useState(false);
  const [customCond, setCustomCond] = useState('');
  const [spellDetail, setSpellDetail] = useState<Spell | null>(null);
  // Favorites (starred via explorationTag) are always visible above the fold,
  // with their own collapse toggle; the full feature list is a dropdown,
  // collapsed by default so this section doesn't dominate the scroll.
  const [favoritesCollapsed, setFavoritesCollapsed] = useState(false);
  const [featuresExpanded, setFeaturesExpanded] = useState(false);
  const rollAndLog = useDiceLogStore(s => s.rollAndLog);

  const { derived, skills, proficiencies, inventory, conditions, conditionMonitor, features } = entity;

  // The bonus, the advantage state and the dice are the engine's (engine/skillCheck.ts); this screen shows and rolls them. One
  // answer per skill per character state, so the list does not recompute all of an entity's effects for every row.
  const allConditions = useHomebrewStore(s => s.getMergedContentDB)(entity.rulesetId).conditions;
  const checkFor = useMemo(() => {
    const cache = new Map<SkillName, ReturnType<typeof skillCheck>>();
    return (name: SkillName, ability: Ability) => {
      let c = cache.get(name);
      if (!c) { c = skillCheck(entity, name, ability); cache.set(name, c); }
      return c;
    };
  }, [entity]);
  function rollSkill(name: SkillName, label: string, ability: Ability) {
    const c = checkFor(name, ability);
    const note = c.state === 'advantage' ? ' (advantage)' : c.state === 'disadvantage' ? ' (disadvantage)' : '';
    rollAndLog(c.expression, `${label} check${note}`);
  }

  function itemName(inst: ItemInstance): string {
    return itemRepo.getItemSync(inst.itemId)?.name ?? inst.itemId;
  }
  const allInv = [...inventory.equipped, ...inventory.carried];
  const languages = proficiencies.languages ?? [];
  const tools = proficiencies.tools ?? [];

  // Notes
  const notes = parseNotes(entity.explorationNotes, entity.notes);
  function updateNotes(next: StructuredNotes) { onSaveExplorationNotes(serializeNotes(next)); }

  // Features list — favorites (starred) shown separately from the full list
  const allFeatures = features.filter(f => f.id !== MANUAL_SENSES_FEATURE_ID && f.id !== MANUAL_MOVEMENT_FEATURE_ID);
  const favoriteFeatures = allFeatures.filter(f => f.explorationTag === true);

  // Movement rows
  const move = derived.movement;
  const moveRows = [
    { label: 'Walking', value: derived.speed },
    { label: 'Fly',     value: move.fly },
    { label: 'Swim',    value: move.swim },
    { label: 'Climb',   value: move.climb },
    ...(move.burrow ? [{ label: 'Burrow', value: move.burrow }] : []),
  ];

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>

      {/* Vitals — HP tappable to edit */}
      <View style={styles.vitalsRow}>
        <Pressable style={styles.vitalBox} onPress={() => setHpOpen(true)}>
          <Text style={styles.vitalValue}>{hp.current}/{hp.maximum}</Text>
          <Text style={styles.vitalLabel}>{hp.ofForm ? 'Beast HP  ✎' : 'HP  ✎'}</Text>
        </Pressable>
        <View style={styles.vitalBox}>
          <Text style={styles.vitalValue}>{derived.ac}</Text>
          <Text style={styles.vitalLabel}>AC</Text>
        </View>
        <View style={styles.vitalBox}>
          <Text style={styles.vitalValue}>{derived.speed} ft</Text>
          <Text style={styles.vitalLabel}>Speed</Text>
        </View>
      </View>

      {/* Travel */}
      <Section title="Travel" action={{ label: '✎ Edit', onPress: () => setMovementOpen(true) }}>
        {moveRows.map(r => (
          <View key={r.label} style={styles.travelRow}>
            <Text style={styles.travelLabel}>{r.label}</Text>
            <Text style={[styles.travelVal, !r.value && styles.travelNone]}>
              {r.value ? `${r.value} ft` : '—'}
            </Text>
          </View>
        ))}
      </Section>

      {/* Passives */}
      <Section title="Passive scores">
        <View style={styles.passiveRow}>
          <Passive label="Perception" value={derived.passivePerception} />
          <Passive label="Investigation" value={derived.passiveInvestigation} />
          <Passive label="Insight" value={derived.passiveInsight} />
        </View>
      </Section>

      {/* Vision & senses */}
      <Section title="Vision & senses" action={{ label: '✎ Edit', onPress: () => setSensesOpen(true) }}>
        {derived.senses.length === 0
          ? <Text style={styles.emptyNote}>Normal vision only</Text>
          : <View style={styles.chipWrap}>
              {derived.senses.map(s => (
                <View key={s.type} style={styles.senseChip}>
                  <Text style={styles.senseChipTxt}>{SENSE_LABELS[s.type]} {s.range} ft{s.note ? ` · ${s.note}` : ''}</Text>
                </View>
              ))}
            </View>}
      </Section>

      {/* Skills — tap to roll */}
      <Section title="SKILLS  ·  tap to roll">
        {sheetSkills().map(({ name, label, ability }) => {
          const check = checkFor(name, ability);
          const b = check.bonus;
          const entry = skills.skills[name];
          return (
            <Pressable key={name} style={styles.skillRow} onPress={() => rollSkill(name, label, ability)}
              accessibilityLabel={check.state === 'straight' ? undefined : `${label}, ${check.state}`}>
              <View style={[styles.profDot, entry?.trained && styles.profDotActive, entry?.expertise && styles.profDotExpertise]} />
              <Text style={styles.skillLabel}>{label}</Text>
              <Text style={styles.skillAbility}>{ability.toUpperCase()}{check.state === 'advantage' ? '  ADV' : check.state === 'disadvantage' ? '  DIS' : ''}</Text>
              <Text style={styles.skillVal}>{b >= 0 ? `+${b}` : b}</Text>
            </Pressable>
          );
        })}
      </Section>

      {/* Languages */}
      <Section title="Languages">
        {languages.length === 0 ? <Text style={styles.emptyNote}>None</Text>
          : <View style={styles.chipWrap}>{languages.map(l => <Tag key={l} text={proficiencyLabel(l)} />)}</View>}
      </Section>

      {/* Tools */}
      <Section title="Tools">
        {tools.length === 0 ? <Text style={styles.emptyNote}>None</Text>
          : <View style={styles.chipWrap}>{tools.map(t => <Tag key={t} text={proficiencyLabel(t)} />)}</View>}
      </Section>

      {/* Conditions — add/remove */}
      <Section title="Conditions" action={{ label: '+ Add', onPress: () => setCondOpen(true) }}>
        {conditions.length === 0 && conditionMonitor.exhaustion === 0
          ? <Text style={styles.emptyNote}>None</Text>
          : <View style={styles.chipWrap}>
              {conditions.map(c => (
                <Pressable key={c.id} style={styles.condChip} onPress={() => onRemoveCondition(c.id)}>
                  <Text style={styles.condChipTxt}>{conditionName(c.id, entity.rulesetId)}  ✕</Text>
                </Pressable>
              ))}
              {conditionMonitor.exhaustion > 0 && (
                <View style={styles.condChip}><Text style={styles.condChipTxt}>Exhaustion {conditionMonitor.exhaustion}</Text></View>
              )}
            </View>}
      </Section>

      {/* Features & abilities — favorites always visible (collapsible),
          full list tucked behind a dropdown so this section stays compact. */}
      <Section
        title="Features & abilities"
        action={{ label: '+ Feat', onPress: () => setAddFeatOpen(true) }}
      >
        <Pressable style={styles.subHeader} onPress={() => setFavoritesCollapsed(v => !v)}>
          <Text style={styles.subHeaderTxt}>★ Favorites ({favoriteFeatures.length})</Text>
          <Text style={styles.chevron}>{favoritesCollapsed ? '▸' : '▾'}</Text>
        </Pressable>
        {!favoritesCollapsed && (
          favoriteFeatures.length === 0
            ? <Text style={styles.emptyNote}>No favorites yet — tap a star below to pin a feature here.</Text>
            : favoriteFeatures.map(f => (
                <FeatureRow key={f.id} feature={f}
                  onToggleStar={() => onEntityUpdate(toggleExplorationTag(entity, f.id, rules))} />
              ))
        )}

        <Pressable style={styles.subHeader} onPress={() => setFeaturesExpanded(v => !v)}>
          <Text style={styles.subHeaderTxt}>All features ({allFeatures.length})</Text>
          <Text style={styles.chevron}>{featuresExpanded ? '▾' : '▸'}</Text>
        </Pressable>
        {featuresExpanded && (
          allFeatures.length === 0
            ? <Text style={styles.emptyNote}>None</Text>
            : allFeatures.map(f => (
                <FeatureRow key={f.id} feature={f}
                  onToggleStar={() => onEntityUpdate(toggleExplorationTag(entity, f.id, rules))} />
              ))
        )}
      </Section>

      {/* Spells — grouped by level, tap for description */}
      {entity.spellcasting && (
        <Section title="Spells">
          {/* Slots */}
          <View style={styles.slotsWrap}>
            {Object.entries(entity.spellcasting.slots)
              .filter(([, slot]) => slot.total > 0)
              .map(([tier, slot]) => (
                <View key={tier} style={styles.slotChip}>
                  <Text style={styles.slotChipTxt}>L{tier}: {slot.total - slot.used}/{slot.total}</Text>
                </View>
              ))}
          </View>
          <SpellList
            ids={[...entity.spellcasting.cantrips, ...entity.spellcasting.known]}
            onTap={setSpellDetail}
            rulesetId={entity.rulesetId}
          />
        </Section>
      )}

      {/* Inventory quick view */}
      <Section title="Inventory">
        {allInv.length === 0 ? <Text style={styles.emptyNote}>Empty</Text>
          : allInv.map((inst, idx) => (
              <View key={`${inst.itemId}_${idx}`} style={styles.invRow}>
                <Text style={styles.invName}>{itemName(inst)}</Text>
                {inst.quantity > 1 && <Text style={styles.invQty}>×{inst.quantity}</Text>}
              </View>
            ))}
      </Section>

      {/* Notes & clues */}
      <NotesSection notes={notes} onChange={updateNotes} />

      {/* ── Modals ── */}
      <HpModal
        visible={hpOpen}
        currentHp={hp.current}
        maxHp={hp.maximum}
        onDamage={handleDamage}
        onHeal={(n) => { onHeal(n); }}
        onClose={() => setHpOpen(false)}
        showNonmagicalOption={showNonmagicalOption}
      />

      <ConcentrationModal
        visible={concOpen}
        damageTaken={concDamage}
        entity={useCharacterStore.getState().characters.find(c => c.id === entity.id) ?? entity}
        rules={rules}
        onResolve={updated => { onEntityUpdate(updated); setConcOpen(false); }}
        onClose={() => setConcOpen(false)}
      />

      <SensesModal visible={sensesOpen} entity={entity} rules={rules}
        onClose={() => setSensesOpen(false)} onUpdate={onEntityUpdate} />

      <MovementModal visible={movementOpen} entity={entity} rules={rules}
        onClose={() => setMovementOpen(false)} onUpdate={onEntityUpdate} />

      {/* Condition picker */}
      <Modal visible={condOpen} transparent animationType="slide" onRequestClose={() => setCondOpen(false)}>
        <PopupCard backdrop={styles.backdrop} card={styles.sheet} onClose={() => setCondOpen(false)}>
          <Text style={styles.sheetTitle}>Add Condition</Text>
          <View style={styles.chipWrap}>
            {allConditions.filter(c => !conditions.some(ac => ac.id === c.id)).map(c => (
              <Pressable key={c.id} style={styles.typeChip} onPress={() => { onAddCondition(c.id, null); setCondOpen(false); }}>
                <Text style={styles.typeChipTxt}>{c.name}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.emptyNote}>
            Or track a spell effect / status that isn't a standard condition
            (Silence, magical Darkness, a curse, etc.) — reminder only, no
            mechanical enforcement, same as the ones above beyond what's listed.
          </Text>
          <View style={styles.senseInputRow}>
            <TextInput style={[styles.input, { flex: 1 }]} value={customCond} onChangeText={setCustomCond}
              placeholder="e.g. Silenced (spell)" placeholderTextColor={Colors.textDim} />
            <Pressable
              style={styles.primaryBtn}
              onPress={() => {
                const name = customCond.trim();
                if (!name) return;
                onAddCondition(name, null);
                setCustomCond('');
                setCondOpen(false);
              }}
            >
              <Text style={styles.primaryBtnTxt}>Add</Text>
            </Pressable>
          </View>
          <Pressable style={styles.secondaryBtn} onPress={() => setCondOpen(false)}>
            <Text style={styles.secondaryBtnTxt}>Cancel</Text>
          </Pressable>
        </PopupCard>
      </Modal>

      {/* Spell detail */}
      <Modal visible={!!spellDetail} transparent animationType="slide" onRequestClose={() => setSpellDetail(null)}>
        <View style={styles.backdrop}>
          {/* SCROLL-TOUCH-1: backdrop is a sibling, not an ancestor, of the sheet (see TabInventory AddItemModal) */}
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setSpellDetail(null)} accessible={false} />
          <View style={styles.sheet}>
            {spellDetail && (
              <ScrollView>
                <Text style={styles.spellDetailName}>{spellDetail.name}</Text>
                <Text style={styles.spellDetailMeta}>
                  {spellDetail.level === 0 ? 'Cantrip' : `Level ${spellDetail.level}`} · {spellDetail.school}
                  {spellDetail.concentration ? ' · Concentration' : ''}{spellDetail.ritual ? ' · Ritual' : ''}
                </Text>
                <Text style={styles.spellDetailMeta}>
                  {spellDetail.castingTime} · {spellDetail.range} · {spellDetail.duration}
                </Text>
                <Text style={styles.spellDetailBody}>{spellDetail.description}</Text>
                {spellDetail.upcast && (
                  <Text style={styles.spellDetailUpcast}>At Higher Levels: {spellDetail.upcast}</Text>
                )}
              </ScrollView>
            )}
            <Pressable style={styles.secondaryBtn} onPress={() => setSpellDetail(null)}>
              <Text style={styles.secondaryBtnTxt}>Close</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Add feat */}
      <Modal visible={addFeatOpen} animationType="slide" onRequestClose={() => setAddFeatOpen(false)}>
        <View style={styles.modalRoot}>
          <AsiFeatPicker entity={entity} choice={makeAdHocFeatChoice()} rules={rules} featOnly
            onClose={() => setAddFeatOpen(false)}
            onResolved={(updated) => { onEntityUpdate(updated); setAddFeatOpen(false); }}
            browseStateKey="feat:live" />
        </View>
      </Modal>

    </ScrollView>
  );
}

// EDIT-PERF-1: see TabCharacter.tsx's identical comment.
export const TabExploration = memo(TabExplorationInner);

// ── Feature row (favorite star + name/description) ──────────────────────────
function FeatureRow({ feature, onToggleStar }: {
  feature: Entity['features'][number]; onToggleStar: () => void;
}) {
  const tagged = feature.explorationTag === true;
  return (
    <View style={styles.featRow}>
      <Pressable hitSlop={8} onPress={onToggleStar}>
        <Text style={[styles.star, tagged && styles.starActive]}>{tagged ? '★' : '☆'}</Text>
      </Pressable>
      <View style={{ flex: 1 }}>
        <Text style={styles.featName}>{feature.name}</Text>
        {!!feature.description && <Text style={styles.featDesc} numberOfLines={2}>{feature.description}</Text>}
      </View>
    </View>
  );
}

// ── Spell list grouped by level ──────────────────────────────────────────────
function SpellList({ ids, onTap, rulesetId }: { ids: string[]; onTap: (s: Spell) => void; rulesetId?: Entity["rulesetId"] }) {
  const homebrewSpells = useHomebrewStore(s => s.spells);
  const resolved = ids
    .map(id => resolveSpellById(id, homebrewSpells, rulesetId))
    .filter((s): s is Spell => !!s)
    .sort((a, b) => a.level - b.level || a.name.localeCompare(b.name));
  const unknown = ids.filter(id => !resolveSpellById(id, homebrewSpells, rulesetId));

  if (resolved.length === 0 && unknown.length === 0) {
    return <Text style={styles.emptyNote}>None known</Text>;
  }
  return (
    <View style={{ gap: 4 }}>
      {resolved.map(s => (
        <Pressable key={s.id} style={styles.spellRow} onPress={() => onTap(s)}>
          <View style={styles.spellLevelBadge}>
            <Text style={styles.spellLevelTxt}>{s.level === 0 ? 'C' : s.level}</Text>
          </View>
          <Text style={styles.spellName}>{s.name}</Text>
          {s.concentration && <Text style={styles.spellConc}>C</Text>}
        </Pressable>
      ))}
      {unknown.map(id => (
        <View key={id} style={styles.spellRow}>
          <View style={styles.spellLevelBadge}><Text style={styles.spellLevelTxt}>?</Text></View>
          <Text style={styles.spellName}>{id}</Text>
        </View>
      ))}
    </View>
  );
}

// ── Small presentational helpers ─────────────────────────────────────────────
function Passive({ label, value }: { label: string; value: number }) {
  return (
    <View style={styles.passiveBox}>
      <Text style={styles.passiveValue}>{value}</Text>
      <Text style={styles.passiveLabel}>{label}</Text>
    </View>
  );
}
function Tag({ text }: { text: string }) {
  return <View style={styles.tag}><Text style={styles.tagTxt}>{text}</Text></View>;
}
function Section({ title, action, children }: {
  title: string; action?: { label: string; onPress: () => void }; children: React.ReactNode;
}) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {action && (
          <Pressable style={styles.sectionAction} onPress={action.onPress}>
            <Text style={styles.sectionActionTxt}>{action.label}</Text>
          </Pressable>
        )}
      </View>
      {children}
    </View>
  );
}
