import { useState, useRef } from 'react';
import { View, Text } from 'react-native';
import { rollExpression } from '../../engine/dice';
import { recordDeathSave, rollDeathSave } from '../../engine/combatDamage';
import { recomputeDerived } from '../../engine/pipeline';
import { Entity, CampaignRules } from '../../engine/types';
import { Colors } from '../../theme';
import { Pressable } from '../AccessibleControls';
import { styles } from './tabCharacterStyles';

// ── Death Saves Section ───────────────────────────────────────────────────────

// Every write goes through the engine (rollDeathSave, recordDeathSave), as ONE update: the rules are not worked out here
// (audit 2026-12-08, 18), and a second write built from the copy the parent still held once put a revived character back to 0 HP.
export function DeathSavesSection({
  entity, rules, saves, onEntityUpdate,
}: {
  entity: Entity;
  rules: CampaignRules;
  saves: { successes: number; failures: number };
  onEntityUpdate: (u: Entity) => void;
}) {
  const isDead   = saves.failures  >= 3;
  const isStable = saves.successes >= 3;
  const [lastRoll, setLastRoll] = useState<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  function showResult(msg: string) {
    setLastRoll(msg);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setLastRoll(null), 3000);
  }

  // 3 successes = stable at 0 HP (book rule), NOT healed: only a natural 20 heals, to 1 HP.
  function addSuccess() {
    if (isDead || isStable) return;
    const next = recordDeathSave(entity, 'success', rules);
    onEntityUpdate(next);
    const n = next.resources.deathSaves.successes;
    showResult(n >= 3 ? 'Stable at 0 HP' : `Success (${n}/3)`);
  }

  function addFailure() {
    if (isDead || isStable) return;
    const next = recordDeathSave(entity, 'failure', rules);
    onEntityUpdate(next);
    const n = next.resources.deathSaves.failures;
    showResult(n >= 3 ? 'Dead' : `Failure (${n}/3)`);
  }

  function handleRoll() {
    if (isDead || isStable) return;
    const result = rollExpression('1d20').total;
    const next = rollDeathSave(entity, result, rules);
    onEntityUpdate(next);
    const { successes, failures } = next.resources.deathSaves;
    if (result === 20) showResult('Natural 20 — revived!');
    else if (result === 1) showResult(failures >= 3 ? '1 — Dead' : `1 — Two failures! (${failures}/3)`);
    else if (result >= 10) showResult(successes >= 3 ? `${result} — Stable at 0 HP` : `${result} — Success (${successes}/3)`);
    else showResult(failures >= 3 ? `${result} — Dead` : `${result} — Failure (${failures}/3)`);
  }

  const resultColor = !lastRoll ? Colors.textDim
    : (lastRoll.includes('Success') || lastRoll.includes('Stable')) ? Colors.green
    : lastRoll.includes('20') ? Colors.gold
    : Colors.red;
  return (
    <View style={styles.deathSection}>
      <Text style={styles.sectionTitle}>Death saving throws</Text>
      {isDead   && <Text style={styles.deathMsg}>💀 This character has died.</Text>}
      {isStable && <Text style={styles.stableMsg}>✅ Stable at 0 HP</Text>}
      {!isDead && !isStable && (
        <>
          <View style={styles.pipRows}>
            <View style={styles.pipRow}>
              <Text style={styles.pipLabel}>Successes</Text>
              <View style={styles.pips}>
                {[0,1,2].map(i => (
                  <View key={i} style={[styles.pip, i < saves.successes && styles.pipSuccess]} />
                ))}
              </View>
            </View>
            <View style={styles.pipRow}>
              <Text style={styles.pipLabel}>Failures</Text>
              <View style={styles.pips}>
                {[0,1,2].map(i => (
                  <View key={i} style={[styles.pip, i < saves.failures && styles.pipFailure]} />
                ))}
              </View>
            </View>
          </View>
          {/* Failure | Roll | Success */}
          <View style={styles.deathBtnRow}>
            <Pressable style={[styles.deathBtn, styles.deathBtnFail]} onPress={addFailure}>
              <Text style={styles.deathBtnFailTxt}>✖ Failure</Text>
            </Pressable>
            <Pressable style={[styles.deathBtn, styles.deathBtnRoll]} onPress={handleRoll}>
              <Text style={styles.deathBtnRollTxt}>🎲 Roll</Text>
            </Pressable>
            <Pressable style={[styles.deathBtn, styles.deathBtnPass]} onPress={addSuccess}>
              <Text style={styles.deathBtnPassTxt}>✔ Success</Text>
            </Pressable>
          </View>
          {lastRoll && (
            <Text style={[styles.dieResultTxt, { color: resultColor }]}>{lastRoll}</Text>
          )}
        </>
      )}
      {(saves.successes > 0 || saves.failures > 0 || isDead || isStable) && (
        <Pressable style={styles.deathResetBtn} onPress={() => onEntityUpdate(recomputeDerived({ ...entity, resources: { ...entity.resources, deathSaves: { successes: 0, failures: 0, stable: false } } }, rules))}>
          <Text style={styles.deathResetTxt}>↺ Reset Death Saves</Text>
        </Pressable>
      )}
    </View>
  );
}
