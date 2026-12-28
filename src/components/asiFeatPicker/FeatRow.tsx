import type { Dispatch, SetStateAction } from 'react';
import { View, Text } from 'react-native';
import { Pressable } from '../AccessibleControls';
import { evaluatePrerequisite } from '../../engine/featPrereq';
import { Entity, Ability, SkillName, Feat } from '../../engine/types';
import { NonSrdBadge, isNonSrd } from '../NonSrdBadge';
import { skillAbilityTag } from '../../content/vocabulary';
import { ABILITIES, skillList } from './asiFeatPickerModel';
import { styles } from './asiFeatPickerStyles';
import { CampaignRefusalNote } from '../CampaignRefusalNote';
import { SourceLine } from '../SourceLine';
import { useCampaignRefusal } from '../../store/campaignPackPolicy';

/** One feat in the list; when selected it opens its ability/skill choices and the inline "Take" button. */
export function FeatRow({
  f,
  selected,
  prereq,
  homebrewFeatIds,
  entity,
  featAbility,
  setFeatAbility,
  featSkills,
  setFeatSkills,
  effectiveStats,
  maxScore,
  canApply,
  onFeatTap,
  commitFeat,
}: {
  f: Feat;
  selected: boolean;
  prereq: ReturnType<typeof evaluatePrerequisite> | undefined;
  homebrewFeatIds: Set<string>;
  entity: Entity;
  featAbility: Ability | null;
  setFeatAbility: (a: Ability | null) => void;
  featSkills: Record<string, SkillName>;
  setFeatSkills: Dispatch<SetStateAction<Record<string, SkillName>>>;
  effectiveStats: Entity['stats'];
  maxScore: number;
  canApply: () => boolean;
  onFeatTap: (id: string) => void;
  commitFeat: (id: string) => void;
}) {
  const unmet = prereq && !prereq.met;
  const refusal = useCampaignRefusal(entity.id)('feat', f.id);
  return (
    <Pressable style={[styles.featRow, selected && styles.featRowSelected, unmet && styles.featRowUnmet]} onPress={() => onFeatTap(f.id)}>
      <View style={styles.featHeader}>
        <Text style={styles.featName}>{f.name}</Text>
        {!homebrewFeatIds.has(f.id) && isNonSrd(f.srd, f.rulesetId) && <NonSrdBadge />}
        {selected && <Text style={styles.featCheck}>✓</Text>}
        {unmet && !selected && <Text style={styles.featLock}>⚠</Text>}
      </View>
      {f.prerequisite && (
        <Text style={[styles.featPrereq, unmet && styles.featPrereqUnmet]}>
          Prerequisite: {f.prerequisite}
          {unmet ? ' — not met' : ' ✓'}
        </Text>
      )}
      <CampaignRefusalNote reason={refusal} />
      <Text style={styles.featDesc} numberOfLines={selected ? undefined : 2}>
        {f.description}
      </Text>
      {selected && f.abilityChoice && (
        <View style={styles.featChoiceBox}>
          <Text style={styles.featChoiceLabel}>Choose which ability gets +{f.abilityChoice.amount}:</Text>
          <View style={styles.featChoiceRow}>
            {f.abilityChoice.options.map(ab => {
              const picked = featAbility === ab;
              const abLabel = ABILITIES.find(a => a.key === ab)?.label ?? ab;
              // ABILITY-CAP-1: an ability already at (or past) the
              // effective cap can't take this bonus — same
              // headroom rule the ASI grid above already applies,
              // now consistent across every ability-mutating path.
              const atCap = effectiveStats[ab] >= maxScore;
              return (
                <Pressable
                  key={ab}
                  style={[styles.featChoiceChip, picked && styles.featChoiceChipActive, atCap && styles.featChoiceChipDisabled]}
                  disabled={atCap}
                  onPress={() => setFeatAbility(picked ? null : ab)}
                >
                  <Text style={[styles.featChoiceTxt, picked && styles.featChoiceTxtActive]}>
                    {abLabel}
                    {atCap ? ' (Max)' : ''}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}
      {selected &&
        f.skillChoice &&
        f.skillChoice.picks.map(pick => {
          // Proficiency picks offer skills the character isn't yet
          // trained in; expertise picks offer only trained skills.
          const eligible = skillList().filter(s => {
            const trained = entity.skills.skills[s.key]?.trained === true;
            // Don't offer a skill already taken by the OTHER pick.
            const takenByOther = Object.entries(featSkills).some(([pid, sk]) => pid !== pick.id && sk === s.key);
            if (takenByOther) return false;
            return pick.from === 'proficient' ? trained : !trained;
          });
          return (
            <View key={pick.id} style={styles.featChoiceBox}>
              <Text style={styles.featChoiceLabel}>{pick.label}:</Text>
              {eligible.length === 0 ? (
                <Text style={styles.featSkillEmpty}>
                  {pick.from === 'proficient' ? 'No proficient skills available for expertise.' : 'No untrained skills available.'}
                </Text>
              ) : (
                <View style={styles.featChoiceRow}>
                  {eligible.map(s => {
                    const picked = featSkills[pick.id] === s.key;
                    return (
                      <Pressable
                        key={s.key}
                        style={[styles.featChoiceChip, picked && styles.featChoiceChipActive]}
                        onPress={() =>
                          setFeatSkills(prev => {
                            const next = { ...prev };
                            if (picked) delete next[pick.id];
                            else next[pick.id] = s.key;
                            return next;
                          })
                        }
                      >
                        <Text style={[styles.featChoiceTxt, picked && styles.featChoiceTxtActive]}>
                          {s.label} ({skillAbilityTag(s.key)})
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}
            </View>
          );
        })}
      <Text style={[styles.featSource, f.source === 'Homebrew' && styles.featSourceHomebrew]}>{f.source}</Text>
      {selected && <SourceLine item={f} />}
      {/* Inline confirm — commit right here so there's no need to
          scroll to a button at the bottom of a long feat list. */}
      {selected && (
        <Pressable
          style={[styles.inlineTakeBtn, !canApply() && styles.inlineTakeBtnDisabled]}
          disabled={!canApply()}
          onPress={() => commitFeat(f.id)}
        >
          <Text style={styles.inlineTakeTxt}>{!canApply() ? 'Complete the choices above' : `Take ${f.name} →`}</Text>
        </Pressable>
      )}
    </Pressable>
  );
}
