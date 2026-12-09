// The packs-only test project (jest.config.js): every built-in catalog module resolves to its empty stand-in, as Metro builds the app
// (metro.config.js), so these tests see only what the app ships: content from the installed packs (audit 2026-12-08, finding 19).
// The list must match metro.config.js; src/content/__tests__/packsOnlyProject.test.ts checks that it does.
const path = require('path');

const MODULES = [
  ['spells/index.ts', 'spells.ts'], ['items/index.ts', 'items.ts'], ['classes/index.ts', 'classes.ts'], ['races/index.ts', 'races.ts'],
  ['backgrounds/index.ts', 'backgrounds.ts'], ['feats/index.ts', 'feats.ts'], ['subclasses/index.ts', 'subclasses.ts'],
  ['monsters/srd.ts', 'monsters.ts'], ['beastforms/index.ts', 'beastforms.ts'], ['infusions/index.ts', 'infusions.ts'],
  ['companions/index.ts', 'companions.ts'], ['conditions/index.ts', 'conditions.ts'], ['conditions/conditions2024.ts', 'conditions2024.ts'],
  ['spells/spellVersions2024.ts', 'spellVersions2024.ts'], ['feats/origin2024.ts', 'origin2024.ts'],
  ['rules/rulesReference2024Data.ts', 'rulesReference2024Data.ts'], ['builtinHomebrew.ts', 'builtinHomebrew.ts'],
];
const content = path.resolve(__dirname, '../../src/content');
const SWAP = new Map(MODULES.map(([from, to]) => [path.join(content, from), path.join(content, 'empty', to)]));

module.exports = (request, options) => {
  const resolved = options.defaultResolver(request, options);
  return SWAP.get(path.normalize(resolved)) ?? resolved;
};
module.exports.MODULES = MODULES;
