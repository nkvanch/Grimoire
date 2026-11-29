// The import review's part for records of your own categories: a record whose category is being imported as a copy goes with the
// copy whatever is chosen for it (backlog 2/03), so it is not asked about and not counted as skipped.
import React from 'react';
import { Text } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import { GenericImportSection } from '../GenericImportSection';
import { genericKey, sortGenericImport, type GenericDefinition } from '../../engine/genericDefinitions';

const boon = (label: string): GenericDefinition => ({
  type: 'schema',
  id: 'house.boon',
  name: 'house.boon',
  record: { id: 'house.boon', label, fields: [{ id: 'name', kind: 'text' }] },
});
const rec = (id: string, name: string): GenericDefinition => ({ type: 'house.boon', id, name, record: { id, name } });
const local = [boon('Boon'), rec('oath', 'Oath'), rec('star', 'Star')];
const sort = sortGenericImport([boon('Boon (revised)'), rec('oath', 'Oath (revised)'), rec('star', 'Star')], local);
const texts = (r: TestRenderer.ReactTestRenderer) => r.root.findAllByType(Text).map(t => [].concat(t.props.children).join(''));
const render = (resolutions: Map<string, 'keep_local' | 'replace' | 'copy'>) => {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(<GenericImportSection sort={sort} known={local} resolutions={resolutions} onResolve={() => {}} />);
  });
  return texts(r);
};

it('asks about each conflict while the category is kept', () => {
  const shown = render(new Map());
  expect(shown.filter(t => t === 'Import As Copy')).toHaveLength(2); // the category and the changed record
  expect(shown).toContain('1 already on this device, exactly the same: skipped.');
  expect(shown).not.toContain('Goes with the copy of its category. Yours stays as it is.');
});

it('stops asking about the records of a category imported as a copy, and does not count them as skipped', () => {
  const shown = render(new Map([[genericKey({ type: 'schema', id: 'house.boon' }), 'copy']]));
  expect(shown.filter(t => t === 'Import As Copy')).toHaveLength(1); // the category's own choice only
  expect(shown).toContain('Goes with the copy of its category. Yours stays as it is.');
  expect(shown.some(t => /already on this device/.test(t))).toBe(false);
});
