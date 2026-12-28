// app/sheet/TabFeatures.tsx
// Tab 4 — Features grouped by source, plus spells if applicable.
import { useState, memo } from 'react';
import { View, Text } from 'react-native';
import { ScrollView } from '../Lists';
import { Pressable } from '../AccessibleControls';
import { Modal } from '../AppModal';
import { Entity, FeatureInstance, ActionCard, CampaignRules, RulesetId } from '../../engine/types';
import { recomputeDerived, OBSERVED_SITUATIONALS } from '../../engine/pipeline';
import { AsiFeatPicker } from '../AsiFeatPicker';
import { RemoveFeatureModal } from './RemoveFeatureModal';
import { AddCustomFeatureModal } from './AddCustomFeatureModal';
import { GrantRewardModal } from './GrantRewardModal';
import { ModeGroupPanel } from './ModeGroupPanel';
import { WeaponMasteryPanel } from './WeaponMasteryPanel';
import { ReplaceChoicePanel } from './ReplaceChoicePanel';
import { ReplaceSpellPanel } from './ReplaceSpellPanel';
import { ChangeBackgroundModal } from './ChangeBackgroundModal';
import { resolveItemById, resolveSpellById } from '../../content/contentResolution';
import { knownInfusions } from '../../engine/knownInfusions';
import { InfusionText } from '../InfusionText';
import { useHomebrewStore } from '../../store/homebrewStore';
import { groupPendingSpellChoices } from '../../content/creationProgress';
import { DEFAULT_RULES } from '../../engine/defaults';
import { ModeSwitch } from './ModeSwitch';
import { setFeatureMode } from '../../engine/featureModes';
import { styles } from './tabFeaturesStyles';
import { CollapsibleGroup } from './features/CollapsibleGroup';
import { BackgroundMisses } from './features/BackgroundMisses';
import { PendingChoicesSection } from './features/PendingChoicesSection';
import { ChoiceResolutionModals } from './features/ChoiceResolutionModals';
import { useChoicePickers } from './features/useChoicePickers';

const SOURCE_ORDER = ['race','class','subclass','background','feat','item','spell','condition','campaign','manual'] as const;
const SOURCE_LABELS: Record<string, string> = {
  race: 'Race', class: 'Class', subclass: 'Subclass',
  background: 'Background', feat: 'Feat', item: 'Item',
  spell: 'Spell', condition: 'Condition', campaign: 'Campaign',
  // Deliberately its own group, distinct from 'campaign' — 'campaign' stays
  // reserved for the two existing single-slot manual-senses/manual-movement
  // features (TabCharacter.tsx), which are always-overwritten single slots,
  // not many independently-removable entries like 'manual' features are.
  manual: 'Manual',
};

// Copied from TabExploration.tsx's own "+Feat" flow (Phase 2 of the live
// feature/background editing track) — a throwaway ChoiceState fabricated
// fresh each time, never inserted into entity.choices, so it can't pollute
// state (applyFeatToEntity's scan over updated.choices simply finds no
// match). AsiFeatPicker already has its own internal FeatPreviewModal
// preview step, so no new preview code is needed here.
function makeAdHocFeatChoice(): import('../../engine/types').ChoiceState {
  const id = `adhoc_feat_${Date.now().toString(36)}`;
  return {
    id, grantedAt: 0, resolved: false, selections: [],
    definition: { id, prompt: 'Take a feat', kind: 'asi', count: 1, pool: 'all', grants: [], required: false, resolved: false },
  };
}

function FeatureRow({ feature, onRemove }: { feature: FeatureInstance; onRemove?: (id: string) => void }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <Pressable style={styles.featureRow} onPress={() => setExpanded(e => !e)}>
      <View style={styles.featureHeader}>
        <Text style={styles.featureName}>{feature.name}</Text>
        {onRemove && (
          <Pressable hitSlop={8} onPress={() => onRemove(feature.id)}>
            <Text style={styles.featureRemoveBtn}>✕</Text>
          </Pressable>
        )}
        <Text style={styles.featureChevron}>{expanded ? '▲' : '▼'}</Text>
      </View>
      {expanded && (
        <Text style={styles.featureDesc}>{feature.description}</Text>
      )}
    </Pressable>
  );
}

function SpellCardRow({ card, rulesetId }: { card: ActionCard; rulesetId?: RulesetId | null }) {
  const [expanded, setExpanded] = useState(false);
  const spell = resolveSpellById(card.featureId, useHomebrewStore(s => s.spells), rulesetId ?? undefined);
  return (
    <Pressable style={styles.spellCard} onPress={() => setExpanded(e => !e)}>
      <View style={styles.spellHeader}>
        <View style={styles.spellInfo}>
          <Text style={styles.spellName}>{card.name}</Text>
          <Text style={styles.spellL1}>{card.layer1}</Text>
          <Text style={styles.spellL2}>{card.layer2}</Text>
          {card.layer3 ? <Text style={styles.spellL3}>{card.layer3}</Text> : null}
        </View>
        <Text style={styles.featureChevron}>{expanded ? '▲' : '▼'}</Text>
      </View>
      {expanded && spell && (
        <View style={styles.spellExpanded}>
          <Text style={styles.spellDesc}>{spell.description}</Text>
          {spell.upcast && <Text style={styles.spellUpcast}>At Higher Levels: {spell.upcast}</Text>}
          <Text style={styles.spellMeta}>
            {spell.castingTime}  ·  {spell.range}  ·  {spell.duration}
          </Text>
          <Text style={styles.spellComponents}>Components: {spell.components.join(', ')}</Text>
        </View>
      )}
    </Pressable>
  );
}

function TabFeaturesInner({ entity, rules, onEntityUpdate }: {
  entity: Entity;
  /** Optional — when provided, pending choices become resolvable in this tab. */
  rules?: CampaignRules;
  onEntityUpdate?: (updated: Entity, label?: string) => void;
}) {
  const { features, spellcasting, derived } = entity;
  const pickers = useChoicePickers();
  const [removingFeatureId, setRemovingFeatureId] = useState<string | null>(null);
  const [addFeatOpen, setAddFeatOpen] = useState(false);
  const [addCustomFeatureOpen, setAddCustomFeatureOpen] = useState(false);
  const [grantRewardOpen, setGrantRewardOpen] = useState(false);
  const [changeBackgroundOpen, setChangeBackgroundOpen] = useState(false);

  const pendingChoices = entity.choices.filter(c => !c.resolved);
  const canResolve     = !!rules && !!onEntityUpdate;
  const spellGroups = groupPendingSpellChoices(pendingChoices);

  // Group features by source kind
  const groups = new Map<string, FeatureInstance[]>();
  for (const f of features) {
    if (!f.isActive) continue;
    const kind = f.source.kind;
    if (!groups.has(kind)) groups.set(kind, []);
    groups.get(kind)!.push(f);
  }

  // Situational effects (item 9 — context-dependent/three-state mechanics):
  // every distinct real-world fact a currently-held effect (feature or
  // equipped-item) asks about, deduped by situational.id so a fact shared
  // by several entries (e.g. every copy of the same racial trait) only
  // needs answering once. See Effect.situational's own doc comment and
  // pipeline.ts's collectAllEffects gating.
  const situationalById = new Map<string, { question: string; sourceName: string }>();
  for (const f of features) {
    if (!f.isActive) continue;
    for (const effect of f.effects) {
      if (effect.situational && !situationalById.has(effect.situational.id)) {
        situationalById.set(effect.situational.id, { question: effect.situational.question, sourceName: f.name });
      }
    }
  }
  for (const item of entity.inventory.equipped) {
    for (const f of item.features) {
      for (const effect of f.effects) {
        if (effect.situational && !situationalById.has(effect.situational.id)) {
          situationalById.set(effect.situational.id, { question: effect.situational.question, sourceName: f.name });
        }
      }
    }
  }
  const situationalItems = Array.from(situationalById.entries())
    .filter(([id]) => !OBSERVED_SITUATIONALS[id])   // the engine answers these itself (worn armor for Defense)
    .map(([id, v]) => ({ id, ...v }));

  function answerSituational(id: string, value: boolean | undefined) {
    if (!rules || !onEntityUpdate) return;
    const next = { ...(entity.situationalAnswers ?? {}) };
    if (value === undefined) delete next[id]; else next[id] = value;
    onEntityUpdate(recomputeDerived({ ...entity, situationalAnswers: next }, rules));
  }

  // Spell cards (prepared + known + cantrips)
  const homebrewSpells = useHomebrewStore(s => s.spells);
  const homebrewItems = useHomebrewStore(s => s.items);
  const infusionsKnown = knownInfusions(entity);
  const spellCards = spellcasting
    ? (entity.actionCards ?? []).filter(c => c.tabs.includes('spellcasting'))
    : [];

  const cantrips = spellCards.filter(c => {
    const sp = resolveSpellById(c.featureId, homebrewSpells, entity.rulesetId);
    return sp?.level === 0;
  });
  const leveled = spellCards.filter(c => {
    const sp = resolveSpellById(c.featureId, homebrewSpells, entity.rulesetId);
    return sp && sp.level > 0;
  });

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>

      {/* Mode Groups : the active option and its change flow. */}
      {canResolve && onEntityUpdate && (
        <ModeGroupPanel entity={entity} rules={rules ?? DEFAULT_RULES} onEntityUpdate={onEntityUpdate} />
      )}

      {/* Weapon Mastery (2024): the mastered weapon kinds and what their properties do. Hidden without the feature. */}
      {canResolve && onEntityUpdate && (
        <WeaponMasteryPanel entity={entity} onEntityUpdate={onEntityUpdate} />
      )}

      {/* Swappable choices (Fighting Style, Metamagic, Eldritch Invocations, Hunter's Prey, ...): replace one held option. */}
      {canResolve && onEntityUpdate && (
        <>
          <ReplaceChoicePanel entity={entity} rules={rules ?? DEFAULT_RULES} onEntityUpdate={onEntityUpdate} />
          <ReplaceSpellPanel entity={entity} rules={rules ?? DEFAULT_RULES} onEntityUpdate={onEntityUpdate} />
        </>
      )}

      {/* Header-level identity action — changes the whole background, not
          one feature, so it's kept visually separate from the feature-list
          actions below (Phase 4 of live editing). */}
      {canResolve && (
        <Pressable style={styles.changeBgBtn} onPress={() => setChangeBackgroundOpen(true)}>
          <Text style={styles.changeBgBtnTxt}>⇄ Change Background</Text>
        </Pressable>
      )}

      {/* Add an existing feat, or author a one-off feature, live mid-session
          (Phases 2/3 of live editing) */}
      {canResolve && (
        <View style={styles.addFeatRow}>
          <Pressable style={[styles.addFeatBtn, styles.addFeatBtnHalf]} onPress={() => setAddFeatOpen(true)}>
            <Text style={styles.addFeatBtnTxt}>+ Add Feat</Text>
          </Pressable>
          <Pressable style={[styles.addFeatBtn, styles.addFeatBtnHalf]} onPress={() => setAddCustomFeatureOpen(true)}>
            <Text style={styles.addFeatBtnTxt}>+ Custom Feature</Text>
          </Pressable>
          <Pressable style={[styles.addFeatBtn, styles.addFeatBtnHalf]} onPress={() => setGrantRewardOpen(true)}>
            <Text style={styles.addFeatBtnTxt}>+ Reward</Text>
          </Pressable>
        </View>
      )}

      {rules && onEntityUpdate && <BackgroundMisses entity={entity} rules={rules} onEntityUpdate={onEntityUpdate} />}

      {/* Pending level-up / creation choices */}
      <PendingChoicesSection entity={entity} rules={rules} onEntityUpdate={onEntityUpdate} pendingChoices={pendingChoices}
        canResolve={canResolve} spellGroups={spellGroups} pickers={pickers} />

      {/* Situational effects (item 9) — a fact the app can't observe
          (positioning, "an ally within 5 feet", etc.), so it's surfaced as
          an explicit question rather than silently assumed true or false.
          Unanswered defaults to "doesn't apply" — see answerSituational. */}
      {situationalItems.length > 0 && (
        <CollapsibleGroup title={`SITUATIONAL (${situationalItems.length})`}>
          {situationalItems.map(s => {
            const current = entity.situationalAnswers?.[s.id]; // undefined | true | false
            return (
              <View key={s.id} style={styles.situationalRow}>
                <Text style={styles.situationalSource}>{s.sourceName}</Text>
                <Text style={styles.situationalQuestion}>{s.question}</Text>
                <View style={styles.situationalBtns}>
                  <Pressable
                    style={[styles.situationalBtn, current === true && styles.situationalBtnYesActive]}
                    disabled={!canResolve}
                    onPress={() => answerSituational(s.id, current === true ? undefined : true)}
                  >
                    <Text style={[styles.situationalBtnTxt, current === true && styles.situationalBtnTxtActive]}>Yes</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.situationalBtn, current === false && styles.situationalBtnNoActive]}
                    disabled={!canResolve}
                    onPress={() => answerSituational(s.id, current === false ? undefined : false)}
                  >
                    <Text style={[styles.situationalBtnTxt, current === false && styles.situationalBtnTxtActive]}>No</Text>
                  </Pressable>
                  {current === undefined && <Text style={styles.situationalUnset}>Unset — treated as No</Text>}
                </View>
              </View>
            );
          })}
        </CollapsibleGroup>
      )}

      {/* Feature groups */}
      {SOURCE_ORDER.filter(k => groups.has(k)).map(kind => (
        <CollapsibleGroup key={kind} title={SOURCE_LABELS[kind] ?? kind}>
          {groups.get(kind)!.map(f => (
            <View key={f.id}>
              <FeatureRow
                feature={f}
                onRemove={canResolve ? setRemovingFeatureId : undefined}
              />
              {canResolve && rules && onEntityUpdate && (
                <ModeSwitch feature={f} entity={entity} modeKey={f.id}
                  onSet={(key, modeId) => onEntityUpdate(recomputeDerived(setFeatureMode(entity, key, modeId), rules))} />
              )}
            </View>
          ))}
        </CollapsibleGroup>
      ))}

      {infusionsKnown.length > 0 && (
        <CollapsibleGroup title={`Infusions Known (${infusionsKnown.length})`}>
          {infusionsKnown.map(k => (
            <View key={k.id} style={styles.featureRow}>
              <InfusionText infusion={k} place={k.on ? `on ${resolveItemById(k.on.itemId, homebrewItems)?.name ?? k.on.itemId}` : undefined} />
            </View>
          ))}
        </CollapsibleGroup>
      )}

      {/* Spellcasting section */}
      {spellcasting && (
        <CollapsibleGroup title="Spells">
          <View style={styles.spellMeta2}>
            <View style={styles.spellMetaPill}>
              <Text style={styles.spellMetaLabel}>Spell DC</Text>
              <Text style={styles.spellMetaValue}>{derived.spellSaveDC ?? '—'}</Text>
            </View>
            <View style={styles.spellMetaPill}>
              <Text style={styles.spellMetaLabel}>Attack</Text>
              <Text style={styles.spellMetaValue}>
                {derived.spellAttackBonus != null
                  ? (derived.spellAttackBonus >= 0 ? `+${derived.spellAttackBonus}` : String(derived.spellAttackBonus))
                  : '—'}
              </Text>
            </View>
            <View style={styles.spellMetaPill}>
              <Text style={styles.spellMetaLabel}>Ability</Text>
              <Text style={styles.spellMetaValue}>{spellcasting.ability.toUpperCase()}</Text>
            </View>
          </View>

          {/* Spell slots — all tiers that have slots, not just level 1 */}
          {(['1','2','3','4','5','6','7','8','9'] as const).some(t => spellcasting.slots[t]?.total > 0) && (
            <View style={styles.slotGrid}>
              {(['1','2','3','4','5','6','7','8','9'] as const).map(tier => {
                const slot = spellcasting.slots[tier];
                if (!slot || slot.total === 0) return null;
                return (
                  <View key={tier} style={styles.slotBlock}>
                    <Text style={styles.slotTier}>Lv {tier}</Text>
                    <View style={styles.slotPips}>
                      {Array.from({ length: slot.total }).map((_, i) => (
                        <View key={i} style={[styles.slotPip, i < slot.used && styles.slotPipUsed]} />
                      ))}
                    </View>
                    <Text style={styles.slotCount}>{slot.total - slot.used}/{slot.total}</Text>
                  </View>
                );
              })}
            </View>
          )}

          {cantrips.length > 0 && (
            <View style={styles.spellSubGroup}>
              <Text style={styles.spellSubTitle}>Cantrips</Text>
              {cantrips.map(c => <SpellCardRow key={c.featureId} card={c} rulesetId={entity.rulesetId} />)}
            </View>
          )}
          {leveled.length > 0 && (
            <View style={styles.spellSubGroup}>
              <Text style={styles.spellSubTitle}>Spells</Text>
              {leveled.map(c => <SpellCardRow key={c.featureId} card={c} rulesetId={entity.rulesetId} />)}
            </View>
          )}
          {spellCards.length === 0 && (
            <Text style={styles.emptyNote}>No spells prepared.</Text>
          )}
        </CollapsibleGroup>
      )}

      {features.filter(f => f.isActive).length === 0 && !spellcasting && (
        <View style={styles.empty}>
          <Text style={styles.emptyIcon}>📜</Text>
          <Text style={styles.emptyTxt}>No features yet.</Text>
        </View>
      )}

      <ChoiceResolutionModals entity={entity} rules={rules} onEntityUpdate={onEntityUpdate} pendingChoices={pendingChoices}
        spellGroups={spellGroups} pickers={pickers} />

      {/* Add an existing feat live (Phase 2) */}
      <Modal visible={addFeatOpen} animationType="slide" onRequestClose={() => setAddFeatOpen(false)}>
        <View style={styles.asiModalRoot}>
          {rules && onEntityUpdate ? (
            <AsiFeatPicker entity={entity} choice={makeAdHocFeatChoice()} rules={rules} featOnly
              onClose={() => setAddFeatOpen(false)}
              onResolved={(updated) => { onEntityUpdate(updated); setAddFeatOpen(false); }}
              browseStateKey="feat:live" />
          ) : (
            <View style={styles.asiDone}>
              <Text style={styles.asiDoneTxt}>Nothing to resolve.</Text>
              <Pressable style={styles.resolveBtn} onPress={() => setAddFeatOpen(false)}>
                <Text style={styles.resolveBtnTxt}>Close</Text>
              </Pressable>
            </View>
          )}
        </View>
      </Modal>

      {/* EDIT-PERF-1: gated like every other sheet-level modal
          (FREEEDIT-PERF-1's precedent in app/sheet/[id].tsx) — these three
          used to be unconditionally mounted, so their component bodies
          (state, effects, any data derivation) ran on every render of this
          tab regardless of whether they were open. */}
      {removingFeatureId !== null && (
        <RemoveFeatureModal
          visible
          entity={entity}
          rules={rules ?? DEFAULT_RULES}
          featureId={removingFeatureId}
          onConfirm={(updated) => { onEntityUpdate?.(updated); setRemovingFeatureId(null); }}
          onCancel={() => setRemovingFeatureId(null)}
        />
      )}

      {addCustomFeatureOpen && (
        <AddCustomFeatureModal
          visible
          entity={entity}
          rules={rules ?? DEFAULT_RULES}
          onConfirm={(updated) => { onEntityUpdate?.(updated); setAddCustomFeatureOpen(false); }}
          onCancel={() => setAddCustomFeatureOpen(false)}
        />
      )}

      {grantRewardOpen && (
        <GrantRewardModal
          visible
          entity={entity}
          rules={rules ?? DEFAULT_RULES}
          onConfirm={(updated) => { onEntityUpdate?.(updated); setGrantRewardOpen(false); }}
          onCancel={() => setGrantRewardOpen(false)}
        />
      )}

      {changeBackgroundOpen && (
        <ChangeBackgroundModal
          visible
          entity={entity}
          rules={rules ?? DEFAULT_RULES}
          onConfirm={(updated) => { onEntityUpdate?.(updated); setChangeBackgroundOpen(false); }}
          onCancel={() => setChangeBackgroundOpen(false)}
        />
      )}
    </ScrollView>
  );
}

// EDIT-PERF-1: see TabCharacter.tsx's identical comment.
export const TabFeatures = memo(TabFeaturesInner);
