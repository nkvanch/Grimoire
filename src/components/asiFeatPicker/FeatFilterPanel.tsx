import { View } from 'react-native';
import { FilterSection, FilterChipRow, MultiSelectChipRow, OfficialHomebrewChipRow } from '../FilterChipRow';
import { REQUIREMENT_LABELS } from './asiFeatPickerModel';
import type { FeatBrowseState } from './useFeatBrowseState';
import { styles } from './asiFeatPickerStyles';

/** The opened "Filters" panel of the feat list. */
export function FeatFilterPanel({
  browse,
  availableSources,
}: {
  browse: FeatBrowseState;
  availableSources: { id: string; label: string }[];
}) {
  const {
    eligibilityFilter,
    setEligibilityFilter,
    prereqFilter,
    setPrereqFilter,
    officialFilter,
    setOfficialFilter,
    sourceFilter,
    setSourceFilter,
    requirementFilter,
    setRequirementFilter,
    grantsFilter,
    setGrantsFilter,
  } = browse;
  return (
    <View style={styles.filterPanel}>
      <FilterSection label="Eligibility">
        <FilterChipRow
          options={[
            { id: 'eligible' as const, label: 'Eligible' },
            { id: 'ineligible' as const, label: 'Ineligible' },
          ]}
          value={eligibilityFilter === 'all' ? null : eligibilityFilter}
          onChange={v => setEligibilityFilter(v ?? 'all')}
        />
      </FilterSection>
      <FilterSection label="Prerequisite">
        <FilterChipRow
          options={[
            { id: 'none' as const, label: 'No prerequisite' },
            { id: 'has' as const, label: 'Has prerequisite' },
          ]}
          value={prereqFilter === 'all' ? null : prereqFilter}
          onChange={v => setPrereqFilter(v ?? 'all')}
        />
      </FilterSection>
      <FilterSection label="Official / Homebrew">
        <OfficialHomebrewChipRow value={officialFilter} onChange={setOfficialFilter} />
      </FilterSection>
      <FilterSection label="Source">
        <MultiSelectChipRow options={availableSources} values={sourceFilter} onChange={setSourceFilter} scrollable />
      </FilterSection>
      <FilterSection label="Requirement Type">
        <MultiSelectChipRow
          options={Object.keys(REQUIREMENT_LABELS).map(id => ({ id, label: REQUIREMENT_LABELS[id] }))}
          values={requirementFilter}
          onChange={setRequirementFilter}
          scrollable
        />
      </FilterSection>
      <FilterSection label="Grants">
        <MultiSelectChipRow
          options={[
            { id: 'asi' as const, label: 'ASI' },
            { id: 'proficiency' as const, label: 'Proficiency' },
            { id: 'activation' as const, label: 'Action/Activation' },
          ]}
          values={grantsFilter}
          onChange={setGrantsFilter}
        />
      </FilterSection>
    </View>
  );
}
