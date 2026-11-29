import { View, Text } from 'react-native';
import { Pressable, TextInput } from '../../AccessibleControls';
import { DraftTrait } from '../../../engine/types';
import { ABILITIES, RECHARGE_TYPES } from '../../../content/traitCompiler';
import { Colors, Spacing } from '../../../theme';
import { newId } from '../../../engine/ids';
import { styles } from '../traitEditorStyles';
import { RechargeHint } from '../TraitFieldEditors';
import type { SpellGrantSearch } from './useSpellGrantSearch';

/** Panel for "Grants spells": an at-will cantrip and a list of leveled spell grants. */
export function SpellGrantPanel({
  trait,
  set,
  search,
}: {
  trait: DraftTrait;
  set: (patch: Partial<DraftTrait>) => void;
  search: SpellGrantSearch;
}) {
  if (trait.effectKind !== 'spell_grant') return null;
  const { allSpells, cantripSearch, setCantripSearch, leveledSearch, setLeveledSearch } = search;
  function updateGrant(localId: string, patch: Partial<DraftTrait['spellGrants'][number]>) {
    set({ spellGrants: trait.spellGrants.map(x => (x.localId === localId ? { ...x, ...patch } : x)) });
  }

  return (
    <View style={styles.effectPanel}>
      <Text style={styles.inlineLabel}>At-will cantrip (optional)</Text>
      {trait.spellGrantCantripId ? (
        <Pressable style={styles.selectedSpellRow} onPress={() => set({ spellGrantCantripId: '' })}>
          <Text style={styles.selectedSpellTxt}>
            {allSpells.find(s => s.id === trait.spellGrantCantripId)?.name ?? trait.spellGrantCantripId}
          </Text>
          <Text style={styles.selectedSpellChange}>Clear</Text>
        </Pressable>
      ) : (
        <>
          <TextInput
            style={styles.input}
            value={cantripSearch}
            onChangeText={setCantripSearch}
            placeholder="Search cantrips…"
            placeholderTextColor={Colors.textDim}
          />
          {cantripSearch.trim().length >= 2 && (
            <View style={styles.searchResults}>
              {allSpells
                .filter(s => s.level === 0 && s.name.toLowerCase().includes(cantripSearch.trim().toLowerCase()))
                .slice(0, 8)
                .map(s => (
                  <Pressable
                    key={s.id}
                    style={styles.searchResultRow}
                    onPress={() => {
                      set({ spellGrantCantripId: s.id });
                      setCantripSearch('');
                    }}
                  >
                    <Text style={styles.searchResultTxt}>{s.name}</Text>
                    <Text style={styles.searchResultAdd}>Use</Text>
                  </Pressable>
                ))}
            </View>
          )}
        </>
      )}
      {!!trait.spellGrantCantripId && (
        <>
          <Text style={styles.inlineLabel}>Casting ability</Text>
          <View style={styles.chipWrap}>
            {ABILITIES.map(a => (
              <Pressable
                key={a}
                style={[styles.chip, trait.spellGrantAbility === a && styles.chipActive]}
                onPress={() => set({ spellGrantAbility: a })}
              >
                <Text style={[styles.chipTxt, trait.spellGrantAbility === a && styles.chipTxtActive]}>{a.toUpperCase()}</Text>
              </Pressable>
            ))}
          </View>
        </>
      )}

      <Text style={[styles.inlineLabel, { marginTop: Spacing.sm }]}>Leveled spell grants</Text>
      {trait.spellGrants.map(g => (
        <View key={g.localId} style={styles.spellGrantCard}>
          <View style={styles.rowInline}>
            <Text style={styles.spellGrantName}>{g.spellName}</Text>
            <Pressable onPress={() => set({ spellGrants: trait.spellGrants.filter(x => x.localId !== g.localId) })} hitSlop={8}>
              <Text style={styles.traitDeleteTxt}>✕</Text>
            </Pressable>
          </View>
          <View style={styles.rowInline}>
            <Text style={styles.inlineLabel}>Unlocks at level:</Text>
            <TextInput
              style={[styles.input, styles.smallInput]}
              value={g.unlockLevel}
              onChangeText={v => updateGrant(g.localId, { unlockLevel: v })}
              keyboardType="number-pad"
            />
          </View>
          <View style={styles.chipWrap}>
            <Pressable
              style={[styles.chip, g.mode === 'resource' && styles.chipActive]}
              onPress={() => updateGrant(g.localId, { mode: 'resource' })}
            >
              <Text style={[styles.chipTxt, g.mode === 'resource' && styles.chipTxtActive]}>Resource pool</Text>
            </Pressable>
            <Pressable
              style={[styles.chip, g.mode === 'slot' && styles.chipActive]}
              onPress={() => updateGrant(g.localId, { mode: 'slot' })}
            >
              <Text style={[styles.chipTxt, g.mode === 'slot' && styles.chipTxtActive]}>Spell slot</Text>
            </Pressable>
          </View>
          {g.mode === 'resource' ? (
            <>
              <View style={styles.chipWrap}>
                {RECHARGE_TYPES.map(r => (
                  <Pressable
                    key={r.key}
                    style={[styles.chip, g.recharge === r.key && styles.chipActive]}
                    onPress={() => updateGrant(g.localId, { recharge: r.key })}
                  >
                    <Text style={[styles.chipTxt, g.recharge === r.key && styles.chipTxtActive]}>{r.label}</Text>
                  </Pressable>
                ))}
              </View>
              {g.recharge === 'other' && (
                <TextInput
                  style={styles.input}
                  value={g.rechargeOther}
                  onChangeText={v => updateGrant(g.localId, { rechargeOther: v })}
                  placeholder="e.g. once per encounter"
                  placeholderTextColor={Colors.textDim}
                />
              )}
              <RechargeHint recharge={g.recharge} />
              <View style={styles.rowInline}>
                <Text style={styles.inlineLabel}>Uses:</Text>
                <TextInput
                  style={[styles.input, styles.smallInput]}
                  value={g.uses}
                  onChangeText={v => updateGrant(g.localId, { uses: v })}
                  keyboardType="number-pad"
                />
              </View>
            </>
          ) : (
            <View style={styles.rowInline}>
              <Text style={styles.inlineLabel}>Minimum slot level:</Text>
              <TextInput
                style={[styles.input, styles.smallInput]}
                value={g.minSlotLevel}
                onChangeText={v => updateGrant(g.localId, { minSlotLevel: v })}
                keyboardType="number-pad"
              />
            </View>
          )}
        </View>
      ))}

      <TextInput
        style={styles.input}
        value={leveledSearch}
        onChangeText={setLeveledSearch}
        placeholder="Search a spell to add…"
        placeholderTextColor={Colors.textDim}
      />
      {leveledSearch.trim().length >= 2 && (
        <View style={styles.searchResults}>
          {allSpells
            .filter(s => s.level > 0 && s.name.toLowerCase().includes(leveledSearch.trim().toLowerCase()))
            .slice(0, 8)
            .map(s => (
              <Pressable
                key={s.id}
                style={styles.searchResultRow}
                onPress={() => {
                  const ct = s.castingTime.toLowerCase();
                  const actionType: 'action' | 'bonus_action' | 'reaction' = ct.includes('bonus')
                    ? 'bonus_action'
                    : ct.includes('reaction')
                      ? 'reaction'
                      : 'action';
                  set({
                    spellGrants: [
                      ...trait.spellGrants,
                      {
                        localId: newId('sg'),
                        spellId: s.id,
                        spellName: s.name,
                        actionType,
                        unlockLevel: '3',
                        mode: 'resource',
                        recharge: 'long_rest',
                        rechargeOther: '',
                        uses: '1',
                        minSlotLevel: String(s.level),
                      },
                    ],
                  });
                  setLeveledSearch('');
                }}
              >
                <Text style={styles.searchResultTxt}>
                  {s.name} (Lv {s.level})
                </Text>
                <Text style={styles.searchResultAdd}>Add</Text>
              </Pressable>
            ))}
        </View>
      )}
      <Text style={styles.effectNote}>
        Resource pool: spends a dedicated limited-use charge, like a racial "1/long rest" spell. Spell slot: spends one of the character's
        own spell slots at or above the minimum level -- only meaningful if they end up with real spellcasting from their class.
      </Text>
    </View>
  );
}
