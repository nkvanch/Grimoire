import { SessionPeer } from '../../../session/peer';
import { describeEffectComponent, parseSignedInt } from '../../../session/prepEdit';
import { describeRewardKind, formatContentId } from '../../../session/roles';
import { ChangeRequest, CharacterChange, Reward, ViewState } from '../../../session/types';
import { dropToZeroChange, vitalsPreview } from '../../../session/liveAwareness';
import { Alert } from '../../../utils/alert';
import { SRD_CONDITIONS } from '../ActiveEncounterPanel';
import { Section, Card, Btn, Chip, Field, Row, Badge, Muted, Body } from '../LiveUi';
import { FastAction, PartyPanelState } from './usePartyPanelState';
import { conditionName } from '../../../content/conditions/lookup';

// The DM screen's Party section: one card per reported character, with fast actions and details.
export function PartySection({
  view,
  peer,
  requests,
  rewards,
  nameOf,
  offline,
  run,
  party,
}: {
  view: ViewState | null;
  peer: SessionPeer;
  requests: ChangeRequest[];
  rewards: Reward[];
  nameOf: (id: string) => string;
  offline: boolean;
  run: (fn: () => unknown) => void;
  party: PartyPanelState;
}) {
  const {
    expandedChar,
    setExpandedChar,
    fastAction,
    setFastAction,
    fastAmount,
    setFastAmount,
    fastType,
    setFastType,
    addingCondition,
    setAddingCondition,
  } = party;
  // Fast-action change requests (DM_SCREEN_SPEC.md item 2) — same consent flow as every other
  // CharacterChange: this sends a request, it does not apply anything unilaterally.
  const openFastAction = (participantId: string, kind: FastAction['kind']) => {
    setFastAction({ participantId, kind });
    setFastAmount('');
  };
  const submitFastAction = () => {
    if (!fastAction) return;
    const n = parseSignedInt(fastAmount);
    if (n === null || n === 0) {
      Alert.alert('Enter a number', 'Type a non-zero amount first.');
      return;
    }
    const target = fastAction.participantId;
    let change: CharacterChange;
    let label: string;
    switch (fastAction.kind) {
      case 'hp_damage': {
        const who = view?.characters[target];
        const type = fastType.trim().toLowerCase();
        const pv = who ? vitalsPreview(who.summary, who.vitals, Math.abs(n), type || undefined) : null;
        const dealt = pv ? pv.dealt : Math.abs(n);
        if (dealt <= 0) {
          Alert.alert('No damage', `${pv?.note ?? 'Defenses'} means this hit does nothing.`);
          return;
        }
        change = { kind: 'hp', delta: -dealt };
        label = `${Math.abs(n)}${type ? ` ${type}` : ''} damage${dealt !== Math.abs(n) ? ` (${dealt} after defenses)` : ''}`;
        break;
      }
      case 'hp_heal':
        change = { kind: 'hp', delta: Math.abs(n) };
        label = `Heal ${Math.abs(n)}`;
        break;
      case 'temp_hp':
        change = { kind: 'temp_hp', amount: Math.abs(n) };
        label = `${Math.abs(n)} temp HP`;
        break;
      case 'max_hp':
        change = { kind: 'max_hp', delta: n };
        label = `Max HP ${n > 0 ? '+' : ''}${n}`;
        break;
    }
    run(() => peer.requestChange(target, label, [change]));
    setFastAction(null);
    setFastAmount('');
    setFastType('');
  };
  const quickKill = (participantId: string) => {
    const who = view?.characters[participantId];
    if (!who) return;
    Alert.alert('Set to 0 HP?', `${nameOf(participantId)} will be sent a request to drop to 0 HP.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Send request',
        style: 'destructive',
        onPress: () => {
          run(() => peer.requestChange(participantId, 'Set to 0 HP', [dropToZeroChange(who.summary, who.vitals)]));
        },
      },
    ]);
  };
  const exhaustionStep = (participantId: string, delta: number) => {
    run(() => peer.requestChange(participantId, `Exhaustion ${delta > 0 ? '+1' : '-1'}`, [{ kind: 'exhaustion', delta }]));
  };

  return (
    <Section title="Party">
      {Object.values(view?.characters ?? {}).map(c => {
        const expanded = expandedChar === c.participantId;
        const theirRequests = requests.filter(r => r.targetId === c.participantId);
        const theirEffects = peer
          .dmEffects()
          .filter(({ effect }) => Object.values(effect.applications).some(a => a.targetId === c.participantId && a.state !== 'ENDED'));
        const theirRewards = rewards.filter(r => r.targetId === c.participantId);
        return (
          <Card key={c.participantId} testID={`dm-party-${c.summary.name}`}>
            <Row wrap>
              <Body bold>{c.summary.name}</Body>
              <Badge
                label={view?.participants[c.participantId]?.connected ? 'online' : 'offline'}
                tone={view?.participants[c.participantId]?.connected ? 'good' : 'bad'}
              />
            </Row>
            <Muted>
              {nameOf(c.participantId)} · HP {c.summary.hp}/{c.summary.maxHp} · AC {c.summary.ac}
            </Muted>
            {!!c.notAllowed?.length && <Muted>Not allowed in this campaign: {c.notAllowed.map(r => r.name).join(', ')}</Muted>}
            {c.vitals && (
              <>
                <Muted>
                  Speed {c.vitals.speed}
                  {c.vitals.tempHp > 0 ? ` · ${c.vitals.tempHp} temp HP` : ''}
                  {c.vitals.exhaustion > 0 ? ` · Exhaustion ${c.vitals.exhaustion}` : ''}
                  {c.vitals.concentration ? ` · Concentrating: ${formatContentId(c.vitals.concentration)}` : ''}
                </Muted>
                {(c.vitals.deathSaves.successes > 0 || c.vitals.deathSaves.failures > 0 || c.vitals.deathSaves.stable) && (
                  <Muted>
                    Death saves: {c.vitals.deathSaves.successes}✓ {c.vitals.deathSaves.failures}✗
                    {c.vitals.deathSaves.stable ? ' (stable)' : ''}
                  </Muted>
                )}
                {c.vitals.passives && (
                  <Muted>
                    Passive: Perception {c.vitals.passives.perception} · Investigation {c.vitals.passives.investigation} · Insight{' '}
                    {c.vitals.passives.insight}
                  </Muted>
                )}
                {c.vitals.defenses &&
                  (c.vitals.defenses.resistances.length +
                    c.vitals.defenses.immunities.length +
                    c.vitals.defenses.vulnerabilities.length +
                    c.vitals.defenses.conditionImmunities.length >
                    0 ||
                    c.vitals.defenses.critsNegated) && (
                    <Muted>
                      {[
                        c.vitals.defenses.resistances.length ? `Resists ${c.vitals.defenses.resistances.join(', ')}` : '',
                        c.vitals.defenses.immunities.length ? `Immune ${c.vitals.defenses.immunities.join(', ')}` : '',
                        c.vitals.defenses.vulnerabilities.length ? `Vulnerable ${c.vitals.defenses.vulnerabilities.join(', ')}` : '',
                        c.vitals.defenses.conditionImmunities.length ? `Cannot be ${c.vitals.defenses.conditionImmunities.join(', ')}` : '',
                        c.vitals.defenses.critsNegated ? 'Crits are normal hits' : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </Muted>
                  )}
                {!!c.vitals.effects?.length && <Muted>Running: {c.vitals.effects.join(' · ')}</Muted>}
                {c.vitals.resources.length > 0 && (
                  <Muted>{c.vitals.resources.map(r => `${r.name} ${r.current}/${r.maximum}`).join(' · ')}</Muted>
                )}
                {c.vitals.spellSlots && (
                  <Muted>
                    Slots:{' '}
                    {Object.entries(c.vitals.spellSlots)
                      .map(([lvl, s]) => `${lvl}:${s.total - s.used}/${s.total}`)
                      .join(' ')}
                  </Muted>
                )}
                {c.vitals.conditions.length > 0 && (
                  <Row wrap>
                    {c.vitals.conditions.map(cond => (
                      <Chip
                        key={cond}
                        label={conditionName(cond)}
                        active
                        onPress={() =>
                          run(() =>
                            peer.requestChange(c.participantId, `Remove condition: ${conditionName(cond)}`, [
                              { kind: 'condition_remove', conditionId: cond },
                            ]),
                          )
                        }
                        testID={`dm-condition-${c.summary.name}-${cond}`}
                      />
                    ))}
                  </Row>
                )}
              </>
            )}
            {c.persona?.enabled && (
              <Row wrap>
                <Badge label="Cover identity active" tone="secret" />
                <Muted>
                  Table sees: {c.persona.name} · HP {c.persona.hp}/{c.persona.maxHp} · AC {c.persona.ac}
                </Muted>
              </Row>
            )}

            {fastAction?.participantId === c.participantId ? (
              <Row wrap>
                {fastAction.kind === 'hp_damage' && (
                  <Field
                    label="Damage type (optional)"
                    value={fastType}
                    onChangeText={setFastType}
                    testID={`dm-fast-type-${c.summary.name}`}
                  />
                )}
                {fastAction.kind === 'hp_damage' &&
                  (() => {
                    const n = parseSignedInt(fastAmount);
                    if (n === null || n === 0) return null;
                    const pv = vitalsPreview(c.summary, c.vitals, Math.abs(n), fastType.trim() || undefined);
                    return <Muted>{pv.line}</Muted>;
                  })()}
                <Field
                  label="Amount"
                  value={fastAmount}
                  onChangeText={setFastAmount}
                  keyboardType="numbers-and-punctuation"
                  testID={`dm-fast-amount-${c.summary.name}`}
                />
                <Btn small label="Send" disabled={offline} onPress={submitFastAction} testID={`dm-fast-submit-${c.summary.name}`} />
                <Btn small kind="ghost" label="Cancel" onPress={() => setFastAction(null)} />
              </Row>
            ) : addingCondition === c.participantId ? (
              <Row wrap>
                {SRD_CONDITIONS.filter(cond => !c.vitals?.conditions.includes(cond)).map(cond => (
                  <Chip
                    key={cond}
                    label={conditionName(cond)}
                    onPress={() => {
                      run(() =>
                        peer.requestChange(c.participantId, `Add condition: ${conditionName(cond)}`, [
                          { kind: 'condition_add', conditionId: cond },
                        ]),
                      );
                      setAddingCondition(null);
                    }}
                    testID={`dm-addcondition-${c.summary.name}-${cond}`}
                  />
                ))}
                <Btn small kind="ghost" label="Cancel" onPress={() => setAddingCondition(null)} />
              </Row>
            ) : (
              <Row wrap>
                <Btn
                  small
                  kind="danger"
                  label="Damage"
                  disabled={offline}
                  onPress={() => openFastAction(c.participantId, 'hp_damage')}
                  testID={`dm-damage-${c.summary.name}`}
                />
                <Btn
                  small
                  label="Heal"
                  disabled={offline}
                  onPress={() => openFastAction(c.participantId, 'hp_heal')}
                  testID={`dm-heal-${c.summary.name}`}
                />
                <Btn
                  small
                  kind="ghost"
                  label="Temp HP"
                  disabled={offline}
                  onPress={() => openFastAction(c.participantId, 'temp_hp')}
                  testID={`dm-temphp-${c.summary.name}`}
                />
                <Btn
                  small
                  kind="ghost"
                  label="Max HP"
                  disabled={offline}
                  onPress={() => openFastAction(c.participantId, 'max_hp')}
                  testID={`dm-maxhp-${c.summary.name}`}
                />
                <Btn
                  small
                  kind="ghost"
                  label="Exh. +1"
                  disabled={offline}
                  onPress={() => exhaustionStep(c.participantId, 1)}
                  testID={`dm-exh-up-${c.summary.name}`}
                />
                <Btn
                  small
                  kind="ghost"
                  label="Exh. -1"
                  disabled={offline}
                  onPress={() => exhaustionStep(c.participantId, -1)}
                  testID={`dm-exh-down-${c.summary.name}`}
                />
                <Btn
                  small
                  kind="danger"
                  label="0 HP"
                  disabled={offline}
                  onPress={() => quickKill(c.participantId)}
                  testID={`dm-kill-${c.summary.name}`}
                />
                <Btn
                  small
                  kind="ghost"
                  label="Stabilize"
                  disabled={offline}
                  onPress={() => run(() => peer.requestChange(c.participantId, 'Stabilize', [{ kind: 'stabilize' }]))}
                  testID={`dm-stabilize-${c.summary.name}`}
                />
                <Btn
                  small
                  kind="ghost"
                  label="Inspiration"
                  disabled={offline}
                  onPress={() => run(() => peer.requestChange(c.participantId, 'Heroic Inspiration', [{ kind: 'heroic_inspiration' }]))}
                  testID={`dm-inspiration-${c.summary.name}`}
                />
                <Btn
                  small
                  kind="ghost"
                  label="+ Condition"
                  disabled={offline}
                  onPress={() => setAddingCondition(c.participantId)}
                  testID={`dm-addcondition-open-${c.summary.name}`}
                />
                {!!c.vitals?.concentration && (
                  <Btn
                    small
                    kind="ghost"
                    label="Break Concentration"
                    disabled={offline}
                    onPress={() => run(() => peer.requestChange(c.participantId, 'Break concentration', [{ kind: 'concentration_break' }]))}
                    testID={`dm-concbreak-${c.summary.name}`}
                  />
                )}
              </Row>
            )}

            <Btn
              small
              kind="ghost"
              label={expanded ? 'Hide details ▴' : 'Details ▾'}
              onPress={() => setExpandedChar(expanded ? null : c.participantId)}
              testID={`dm-expand-${c.summary.name}`}
            />
            {expanded && (
              <>
                <Muted>
                  Only what this player's device reports is visible here — name/HP/AC plus the vitals above, if reported. The full character
                  sheet stays on their device.
                </Muted>
                {theirEffects.length === 0 && theirRequests.length === 0 && theirRewards.length === 0 && (
                  <Muted>No active effects, requests, or rewards.</Muted>
                )}
                {theirEffects.map(({ effectId, displayName, effect }) => (
                  <Muted key={effectId}>
                    Effect: {displayName} ({effect.definition.components.map(describeEffectComponent).join(', ') || 'no numeric change'})
                  </Muted>
                ))}
                {theirRequests.map(r => (
                  <Muted key={r.id}>
                    Request: {r.label} — {r.status.toLowerCase()}
                  </Muted>
                ))}
                {theirRewards.map(r => (
                  <Muted key={r.id}>
                    Reward: {r.label} ({describeRewardKind(r.kind)}) — {r.status.toLowerCase()}
                  </Muted>
                ))}
              </>
            )}
          </Card>
        );
      })}
      {Object.keys(view?.characters ?? {}).length === 0 && <Muted>No character has reported in yet.</Muted>}
    </Section>
  );
}
