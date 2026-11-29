import { Dispatch, SetStateAction } from 'react';
import { View, Text } from 'react-native';
import { Pressable } from '../../AccessibleControls';
import { CharClass } from '../../../engine/types';
import { classMeta, featuresByLevel, progressionTable, abilityFullName } from '../../../content/classes/classBrowse';
import { Colors, Spacing } from '../../../theme';
import { styles } from './classDetailStyles';

export type BrowseLayer = 'summary' | 'progression' | 'features';

/** Three-layer class browser: Summary / Progression / Features. */
export function ClassBrowser({
  cls,
  browseLayer,
  setBrowseLayer,
  expandedFeature,
  setExpandedFeature,
}: {
  cls: CharClass;
  browseLayer: BrowseLayer;
  setBrowseLayer: Dispatch<SetStateAction<BrowseLayer>>;
  expandedFeature: string | null;
  setExpandedFeature: Dispatch<SetStateAction<string | null>>;
}) {
  // Jump from a progression row to the Features tab, expanding that feature.
  function goToFeature(featureId: string) {
    setExpandedFeature(featureId);
    setBrowseLayer('features');
  }

  return (
    <>
      {/* ── Three-layer class browser (Summary / Features / Progression) ── */}
      <View style={styles.layerTabs}>
        {(
          [
            ['summary', 'Summary'],
            ['progression', 'Progression'],
            ['features', 'Features'],
          ] as const
        ).map(([key, label]) => (
          <Pressable key={key} style={[styles.layerTab, browseLayer === key && styles.layerTabActive]} onPress={() => setBrowseLayer(key)}>
            <Text style={[styles.layerTabTxt, browseLayer === key && styles.layerTabTxtActive]}>{label}</Text>
          </Pressable>
        ))}
      </View>

      {/* Layer 1 — Summary */}
      {browseLayer === 'summary' &&
        (() => {
          const meta = classMeta(cls);
          return (
            <View style={styles.summaryCard}>
              <View style={styles.summaryGrid}>
                <View style={styles.summaryCell}>
                  <Text style={styles.summaryCellLabel}>ROLE</Text>
                  <Text style={styles.summaryCellValue}>{meta.role}</Text>
                </View>
                <View style={styles.summaryCell}>
                  <Text style={styles.summaryCellLabel}>PRIMARY</Text>
                  <Text style={styles.summaryCellValue}>{abilityFullName(meta.primaryAbility)}</Text>
                </View>
                <View style={styles.summaryCell}>
                  <Text style={styles.summaryCellLabel}>HIT DIE</Text>
                  <Text style={styles.summaryCellValue}>d{cls.hitDie}</Text>
                </View>
                <View style={styles.summaryCell}>
                  <Text style={styles.summaryCellLabel}>COMPLEXITY</Text>
                  <Text
                    style={[
                      styles.summaryCellValue,
                      {
                        color: meta.complexity === 'Easy' ? Colors.green : meta.complexity === 'Complex' ? Colors.red : Colors.gold,
                      },
                    ]}
                  >
                    {meta.complexity}
                  </Text>
                </View>
              </View>

              <Text style={styles.summaryDesc}>{meta.shortDescription}</Text>

              {meta.keyMechanics.length > 0 && (
                <>
                  <Text style={styles.summarySectionLabel}>KEY MECHANICS</Text>
                  <View style={styles.mechanicsRow}>
                    {meta.keyMechanics.map((m, i) => (
                      <View key={i} style={styles.mechanicChip}>
                        <Text style={styles.mechanicChipTxt}>{m}</Text>
                      </View>
                    ))}
                  </View>
                </>
              )}

              <Text style={styles.summarySectionLabel}>PLAYSTYLE</Text>
              <Text style={styles.summaryDesc}>{meta.playstyle}</Text>

              {meta.recommendation && (
                <View style={styles.recBox}>
                  <Text style={styles.recLabel}>💡 RECOMMENDED BUILD</Text>
                  <Text style={styles.recTxt}>{meta.recommendation}</Text>
                </View>
              )}
            </View>
          );
        })()}

      {/* Layer 2 — Feature database (descriptions collapse behind names) */}
      {browseLayer === 'features' &&
        (() => {
          const feats = featuresByLevel(cls);
          if (feats.length === 0) {
            return <Text style={styles.emptyNote}>No features defined for this class yet.</Text>;
          }
          return (
            <View style={{ gap: Spacing.sm }}>
              {feats.map(({ feature, level }) => {
                const open = expandedFeature === feature.id;
                return (
                  <View key={feature.id} style={styles.featCard}>
                    <Pressable style={styles.featCardHead} onPress={() => setExpandedFeature(open ? null : feature.id)}>
                      <Text style={styles.featCardName}>{feature.name}</Text>
                      <View style={styles.featLevelBadge}>
                        <Text style={styles.featLevelTxt}>Lv {level}</Text>
                      </View>
                      <Text style={styles.featCaret}>{open ? '▲' : '▼'}</Text>
                    </Pressable>
                    {open && (
                      <>
                        {feature.activation && (
                          <Text style={styles.featTag}>
                            {feature.activation.actionType === 'bonus_action'
                              ? 'Bonus Action'
                              : feature.activation.actionType === 'reaction'
                                ? 'Reaction'
                                : feature.activation.actionType === 'action'
                                  ? 'Action'
                                  : 'Passive'}
                          </Text>
                        )}
                        <Text style={styles.featDesc}>{feature.description}</Text>
                      </>
                    )}
                  </View>
                );
              })}
            </View>
          );
        })()}

      {/* Layer 3 — Progression table (tap a feature → Features tab) */}
      {browseLayer === 'progression' &&
        (() => {
          const rows = progressionTable(cls);
          return (
            <>
              <Text style={styles.progHint}>Tap a feature to read its description.</Text>
              <View style={styles.progTable}>
                <View style={[styles.progRow, styles.progHeaderRow]}>
                  <Text style={[styles.progLevelCell, styles.progHeaderTxt]}>Lv</Text>
                  <Text style={[styles.progFeatCell, styles.progHeaderTxt]}>Features</Text>
                  <Text style={[styles.progSlotCell, styles.progHeaderTxt]}>Slots</Text>
                </View>
                {rows.map(row => (
                  <View key={row.level} style={styles.progRow}>
                    <Text style={styles.progLevelCell}>{row.level}</Text>
                    <View style={styles.progFeatCell}>
                      {row.features.length === 0 && !row.hasASI ? (
                        <Text style={styles.progFeatNone}>—</Text>
                      ) : (
                        <View style={styles.progFeatWrap}>
                          {row.features.map((f, i) => (
                            <Pressable key={f.id} onPress={() => goToFeature(f.id)}>
                              <Text style={styles.progFeatLink}>
                                {f.name}
                                {i < row.features.length - 1 || row.hasASI ? ',' : ''}
                              </Text>
                            </Pressable>
                          ))}
                          {row.hasASI && <Text style={styles.progFeatAsi}>Ability Score Improvement</Text>}
                        </View>
                      )}
                    </View>
                    <Text style={styles.progSlotCell}>{row.slotSummary ?? ''}</Text>
                  </View>
                ))}
              </View>
            </>
          );
        })()}
    </>
  );
}
