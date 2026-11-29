import { useState } from 'react';
import { View, Text } from 'react-native';
import { Pressable, TextInput } from '../../AccessibleControls';
import { ALL_CONDITIONS } from '../../../content/conditions/index';
import { crLabel } from '../../../content/monsters/monsterBrowse';
import { PreparedCombatant, PreparedCombatantHpMode } from '../../../engine/types';
import { isValidManualHp } from '../../../engine/monsterFactory';
import { Colors } from '../../../theme';
import { NAME_INPUT } from '../../nameInput';
import { styles } from './encounterBuilderStyles';

const HP_MODE_LABEL: Record<PreparedCombatantHpMode, string> = {
  average: 'Average',
  max: 'Max',
  roll: 'Roll',
  manual: 'Manual',
};

// ── Combatant row ────────────────────────────────────────────────────────────

export function PreparedCombatantRow({
  combatant,
  monsterName,
  monsterCr,
  groups,
  waves,
  onChange,
  onRemove,
  onDuplicate,
}: {
  combatant: PreparedCombatant;
  monsterName: string;
  monsterCr: number | null;
  groups: { id: string; name: string }[];
  waves: { id: string; name: string }[];
  onChange: (patch: Partial<PreparedCombatant>) => void;
  onRemove: () => void;
  onDuplicate: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  // Closure 3: a local raw-text draft, decoupled from combatant.manualHp
  // itself — lets the DM type freely (including a momentarily-invalid
  // in-progress entry like "12a") without the box fighting them, while the
  // committed domain value (combatant.manualHp) only ever becomes a valid
  // positive integer or undefined — never "12" silently truncated from
  // "12abc". Seeded once at mount, which is exactly when this needs to
  // reflect a real persisted/duplicated value (requirement C — a valid
  // value survives closing and reopening the builder, since reopening
  // remounts this row fresh from the saved draft).
  const [manualHpDraft, setManualHpDraft] = useState(combatant.manualHp ? String(combatant.manualHp) : '');
  const manualHpValid = isValidManualHp(manualHpDraft);
  return (
    <View style={styles.combatantCard}>
      <Pressable style={styles.combatantTop} onPress={() => setExpanded(x => !x)}>
        <View style={{ flex: 1 }}>
          <Text style={styles.combatantName}>
            {combatant.displayName?.trim() || monsterName}
            {combatant.quantity > 1 ? ` ×${combatant.quantity}` : ''}
          </Text>
          <Text style={styles.combatantMeta}>
            {monsterCr !== null ? `CR ${crLabel(monsterCr)} · ` : ''}
            HP: {HP_MODE_LABEL[combatant.hpMode]}
            {combatant.hidden ? ' · Hidden' : ''}
            {combatant.waveId ? ` · ${waves.find(w => w.id === combatant.waveId)?.name ?? 'Wave'}` : ''}
          </Text>
        </View>
        <Text style={styles.expandTxt}>{expanded ? '▲' : '▼'}</Text>
      </Pressable>

      {expanded && (
        <View style={styles.combatantBody}>
          <Text style={styles.fieldLabel}>Display name (optional override)</Text>
          <TextInput
            {...NAME_INPUT}
            style={styles.input}
            value={combatant.displayName ?? ''}
            onChangeText={t => onChange({ displayName: t })}
            placeholder={monsterName}
            placeholderTextColor={Colors.textDim}
          />

          <Text style={styles.fieldLabel}>Quantity</Text>
          <View style={styles.stepperRow}>
            <Pressable style={styles.stepperBtn} onPress={() => onChange({ quantity: Math.max(1, combatant.quantity - 1) })}>
              <Text style={styles.stepperBtnTxt}>−</Text>
            </Pressable>
            <Text style={styles.stepperVal}>{combatant.quantity}</Text>
            <Pressable style={styles.stepperBtn} onPress={() => onChange({ quantity: combatant.quantity + 1 })}>
              <Text style={styles.stepperBtnTxt}>+</Text>
            </Pressable>
          </View>

          <Text style={styles.fieldLabel}>HP</Text>
          <View style={styles.chipRow}>
            {(Object.keys(HP_MODE_LABEL) as PreparedCombatantHpMode[]).map(mode => (
              <Pressable
                key={mode}
                style={[styles.chip, combatant.hpMode === mode && styles.chipActive]}
                onPress={() => onChange({ hpMode: mode })}
              >
                <Text style={[styles.chipTxt, combatant.hpMode === mode && styles.chipTxtActive]}>{HP_MODE_LABEL[mode]}</Text>
              </Pressable>
            ))}
          </View>
          {combatant.hpMode === 'manual' && (
            <>
              <TextInput
                style={[styles.input, manualHpDraft.length > 0 && !manualHpValid && styles.inputInvalid]}
                value={manualHpDraft}
                onChangeText={t => {
                  setManualHpDraft(t);
                  // Closure 3: only a complete positive integer ever reaches
                  // the domain model — a partial parse ("12abc" → 12) or an
                  // empty/invalid entry commits `undefined`, never a wrong
                  // number, so Save/Start's hasInvalidManualHp gate (and
                  // spawnPreparedCombatant downstream) can never see stale
                  // junk left over from a still-being-typed value.
                  onChange({ manualHp: isValidManualHp(t) ? parseInt(t.trim(), 10) : undefined });
                }}
                keyboardType="number-pad"
                placeholder="HP amount"
                placeholderTextColor={Colors.textDim}
              />
              {manualHpDraft.length > 0 && !manualHpValid && <Text style={styles.fieldError}>Enter a whole number greater than 0</Text>}
            </>
          )}

          {groups.length > 0 && (
            <>
              <Text style={styles.fieldLabel}>Group</Text>
              <View style={styles.chipRow}>
                <Pressable style={[styles.chip, !combatant.groupId && styles.chipActive]} onPress={() => onChange({ groupId: undefined })}>
                  <Text style={[styles.chipTxt, !combatant.groupId && styles.chipTxtActive]}>None</Text>
                </Pressable>
                {groups.map(g => (
                  <Pressable
                    key={g.id}
                    style={[styles.chip, combatant.groupId === g.id && styles.chipActive]}
                    onPress={() => onChange({ groupId: g.id })}
                  >
                    <Text style={[styles.chipTxt, combatant.groupId === g.id && styles.chipTxtActive]}>{g.name}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          )}

          {waves.length > 0 && (
            <>
              <Text style={styles.fieldLabel}>Deployment</Text>
              <View style={styles.chipRow}>
                <Pressable style={[styles.chip, !combatant.waveId && styles.chipActive]} onPress={() => onChange({ waveId: undefined })}>
                  <Text style={[styles.chipTxt, !combatant.waveId && styles.chipTxtActive]}>Present from start</Text>
                </Pressable>
                {waves.map(w => (
                  <Pressable
                    key={w.id}
                    style={[styles.chip, combatant.waveId === w.id && styles.chipActive]}
                    onPress={() => onChange({ waveId: w.id })}
                  >
                    <Text style={[styles.chipTxt, combatant.waveId === w.id && styles.chipTxtActive]}>{w.name}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          )}

          <Text style={styles.fieldLabel}>Starting conditions</Text>
          <View style={styles.chipRow}>
            {ALL_CONDITIONS.slice(0, 12).map(c => {
              const active = (combatant.startingConditionIds ?? []).includes(c.id);
              return (
                <Pressable
                  key={c.id}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => {
                    const current = combatant.startingConditionIds ?? [];
                    onChange({
                      startingConditionIds: active ? current.filter(id => id !== c.id) : [...current, c.id],
                    });
                  }}
                >
                  <Text style={[styles.chipTxt, active && styles.chipTxtActive]}>{c.name}</Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={styles.fieldLabel}>Notes</Text>
          <TextInput
            style={[styles.input, styles.textArea]}
            value={combatant.notes ?? ''}
            onChangeText={t => onChange({ notes: t })}
            placeholder="Tactics, flavor, anything DM-only…"
            placeholderTextColor={Colors.textDim}
            multiline
          />

          <Pressable style={styles.toggleRow} onPress={() => onChange({ hidden: !combatant.hidden })}>
            <Text style={styles.toggleTxt}>{combatant.hidden ? '☑' : '☐'} Hidden (not yet revealed to players)</Text>
          </Pressable>

          <View style={styles.rowActions}>
            <Pressable style={styles.rowActionBtn} onPress={onDuplicate}>
              <Text style={styles.rowActionTxt}>⧉ Duplicate</Text>
            </Pressable>
            <Pressable style={styles.rowActionBtn} onPress={onRemove}>
              <Text style={[styles.rowActionTxt, { color: Colors.red }]}>🗑 Remove</Text>
            </Pressable>
          </View>
        </View>
      )}
    </View>
  );
}
