import type { Background, ChoiceDefinition, Feature } from '../types';
import { newDraftTrait } from '../../content/traitCompiler';
import { hydrateLosslessChoices, serializeBackgroundFeatures, serializeDraftTraits, serializeLosslessChoices } from '../homebrewNestedSerializers';

const hiddenFeature = (id: string, sourceKind: Feature['source']['kind'] = 'race'): Feature => ({
  id, name: 'Old name', description: 'Old text', source: { kind: sourceKind, refId: 'owner' }, level: null, passive: false,
  effects: [{ type: 'stat_modifier', target: 'ac', operation: 'add', value: 1, condition: null }, { type: 'future_effect', extension: true } as any],
  actions: [{ id: 'hidden-action' } as any], choices: [{ id: 'hidden-choice' } as any], activation: { actionType: 'bonus_action', resourceCost: null, range: 'self', target: 'self', requiresSave: null },
  extension: { keep: true }, provenance: { keep: true },
} as any);
const choice = (id: string, kind: ChoiceDefinition['kind'] = 'tool'): ChoiceDefinition => ({ id, prompt: 'Old', kind, count: 1,
  pool: [{ id: 'a', label: 'A', value: 'a', extension: true } as any], grants: [{ kind: 'language', value: 'Elvish', provenance: true } as any], extension: { keep: true } } as any);

describe('production nested builder serializers', () => {
  it('Race trait represented edit preserves hidden compiled mechanics and supports deletion', () => {
    const oldDraft = { ...newDraftTrait('Old name'), localId: 'trait-1', description: 'Old text', effectKind: 'ac_bonus' as const, acBonusAmount: '1' };
    const original = hiddenFeature('race_old_name');
    const edited = { ...oldDraft, name: 'New name', description: 'New text' };
    const result = serializeDraftTraits({ originalFeatures: [original, hiddenFeature('sibling')], originalDrafts: [oldDraft], editedDrafts: [edited], idPrefix: 'race', sourceKind: 'race', sourceRefId: 'race' });
    const changed = result.features.find(f => f.name === 'New name')!;
    expect(changed).toMatchObject({ description: 'New text', actions: original.actions, activation: original.activation, choices: original.choices, extension: { keep: true }, provenance: { keep: true } });
    expect(changed.effects).toContainEqual({ type: 'future_effect', extension: true });
    expect(result.features.find(f => f.id === 'sibling')).toBeDefined();
    const deleted = serializeDraftTraits({ originalFeatures: [original], originalDrafts: [oldDraft], editedDrafts: [], idPrefix: 'race', sourceKind: 'race', sourceRefId: 'race' });
    expect(deleted.features).toEqual([]);
  });

  it('Subrace trait and supported choice edits preserve hidden data and unsupported siblings', () => {
    const oldDraft = { ...newDraftTrait('Old name'), localId: 'trait-1', description: 'Old text' };
    const original = hiddenFeature('sub_old_name');
    const traits = serializeDraftTraits({ originalFeatures: [original], originalDrafts: [oldDraft], editedDrafts: [{ ...oldDraft, description: 'Edited' }], idPrefix: 'sub', sourceKind: 'race', sourceRefId: 'sub' });
    expect(traits.features[0]).toMatchObject({ description: 'Edited', actions: original.actions, extension: { keep: true } });
    const supported = choice('sub_choice'); const unsupported = choice('custom', 'custom');
    const drafts = hydrateLosslessChoices([supported, unsupported], 'sub_').map(d => ({ ...d, prompt: 'Edited prompt' }));
    expect(serializeLosslessChoices([supported, unsupported], drafts, 'sub_')).toEqual([{ ...supported, prompt: 'Edited prompt' }, unsupported]);
  });

  it('Background feature text edit preserves hidden mechanics and choices remain lossless', () => {
    const draft = { localId: 'f1', name: 'Old name', description: 'Old text' };
    const originalFeature = { ...hiddenFeature('bg_old_name', 'background'), source: { kind: 'background' as const, refId: 'bg' } };
    const bg = { id: 'bg', name: 'BG', features: [originalFeature], homebrewDraft: { features: [draft] } } as Background;
    const result = serializeBackgroundFeatures(bg, [draft], [{ ...draft, name: 'New name' }], 'bg', [], []);
    expect(result.features[0]).toMatchObject({ name: 'New name', effects: originalFeature.effects, actions: originalFeature.actions, activation: originalFeature.activation, extension: { keep: true } });
    const c = choice('bg_choice'); const drafts = hydrateLosslessChoices([c], 'bg_').map(d => ({ ...d, prompt: 'New' }));
    expect(serializeLosslessChoices([c], drafts, 'bg_')![0]).toEqual({ ...c, prompt: 'New' });
  });
});
