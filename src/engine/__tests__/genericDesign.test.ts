// Designing a category on the phone: ids, kinds, and the desktop's check before a save (HomebrewViewModel::defineCategory).
import { blankConstraints, categorySaveProblems, newCategoryId, withKind } from '../genericDesign';
import { categoryProblem } from '../genericCategories';
import type { GenericDefinition } from '../genericDefinitions';

const category = (id: string, fields: unknown[]): GenericDefinition => ({ type: 'schema', id, name: id, record: { id, fields } });

describe('a new category', () => {
  it("gets an id from its label by the desktop's rules, not one already used", () => {
    expect(newCategoryId('Occupation', new Set())).toBe('occupation');
    expect(newCategoryId('Mad Science!', new Set())).toBe('mad_science');
    expect(newCategoryId('Occupation', new Set(['occupation']))).toBe('occupation_2');
    expect(newCategoryId('Spell', new Set())).toBe('my_spell'); // a built-in type
    expect(newCategoryId('Std.Things', new Set())).toBe('my_std.things'); // a reserved namespace
    expect(newCategoryId('!!!', new Set())).toBe('category');
  });
  it('starts each kind with what the kind needs, and a new kind keeps only what is not about the kind', () => {
    expect(blankConstraints('list')).toEqual({ itemKind: 'text' });
    expect(withKind({ id: 'a', kind: 'number', label: 'A', constraints: { min: 1, optional: true }, note: 'kept' }, 'enum')).toEqual({
      id: 'a',
      kind: 'enum',
      label: 'A',
      constraints: { options: [], optional: true },
      note: 'kept',
    });
    expect(withKind({ id: 'a', kind: 'number', constraints: { min: 1 } }, 'text')).toEqual({ id: 'a', kind: 'text' });
    // a fresh enum is not usable until it has options, as on the desktop
    expect(categoryProblem({ id: 'x', fields: [withKind({ id: 'a' }, 'enum')] })).toBe('an enum needs a non-empty options list (x.a)');
  });
});

describe('the check before a save (defineCategory)', () => {
  const pick = category('pick', [{ id: 'skill', kind: 'text' }]);
  const occupation = category('occupation', [{ id: 'skills', kind: 'list', constraints: { itemSchema: 'pick' } }]);
  it('passes a sound category', () => {
    expect(categorySaveProblems(category('kit', [{ id: 'name', kind: 'text' }]), [pick, occupation], true)).toEqual([]);
  });
  it('refuses one that cannot be used, or a new one with an id already taken', () => {
    expect(categorySaveProblems(category('Bad', []), [], true)).toEqual([
      'Bad cannot be used: the id must start with a lowercase letter or digit.',
    ]);
    expect(categorySaveProblems(category('kit', [{ id: 'a', kind: 'enum' }]), [], true)).toEqual([
      'kit cannot be used: an enum needs a non-empty options list (kit.a).',
    ]);
    expect(categorySaveProblems(category('pick', [{ id: 'skill', kind: 'text' }]), [pick], true)).toEqual([
      '"pick" is already the id of another category.',
    ]);
  });
  it('refuses a change that would stop another category from working', () => {
    expect(categorySaveProblems(category('pick', [{ id: 'skill', kind: 'colour' }]), [pick, occupation], false)).toEqual([
      "pick cannot be used: field kind 'colour' is not registered (pick.skill).",
      'It would stop occupation from working: it points at a schema that does not exist.',
    ]);
  });
});
