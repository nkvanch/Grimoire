// The gold OFFICIAL badge is for a pack a trusted key signed. A pack that only says it is first-party does not get it, and once
// installed it is marked in the list (audit 2026-12-08, finding 13).
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { OfficialPackImportCard } from '../OfficialPackImportCard';
import { OfficialPacksSection } from '../compendium/OfficialPacksSection';
import { BUNDLED_PACKS } from '../../packs/bundledPacks';
import { previewOfficialPack, installOfficialPack, resetOfficialPackService, PackStore } from '../../packs/officialPackService';
import { clearOfficialPacks } from '../../content/officialPacks';

const signed = () => BUNDLED_PACKS.find(p => p.id === 'grimoire.srd.5.1')!.load() as { manifest: Record<string, unknown> };
const unsigned = () => {
  const { signature: _signature, ...manifest } = signed().manifest;
  void _signature;
  return { ...signed(), manifest };
};
const store: PackStore = { save: async () => {}, load: async () => [], remove: async () => {} };
const text = (r: TestRenderer.ReactTestRenderer) => JSON.stringify(r.toJSON());

beforeEach(() => {
  resetOfficialPackService();
  clearOfficialPacks();
});
afterAll(() => {
  resetOfficialPackService();
  clearOfficialPacks();
});

it('the import card calls a pack official only when its signature is valid', () => {
  const card = (data: unknown) => {
    let r!: TestRenderer.ReactTestRenderer;
    act(() => {
      r = TestRenderer.create(
        <OfficialPackImportCard preview={previewOfficialPack(data)} busy={false} onInstall={() => {}} onCancel={() => {}} />,
      );
    });
    return text(r);
  };
  expect(card(signed())).toContain('Official content pack');
  expect(card(unsigned())).not.toContain('Official content pack');
  expect(card(unsigned())).toContain('not verified');
});

it('an installed pack that is not signed is marked in the list, a signed one is not', async () => {
  expect((await installOfficialPack(unsigned(), store)).ok).toBe(true);
  let r!: TestRenderer.ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(<OfficialPacksSection />);
  });
  expect(text(r)).toContain('Not signed');
  act(() => r.unmount());

  resetOfficialPackService();
  clearOfficialPacks();
  expect((await installOfficialPack(signed(), store, { signed: 'require' })).ok).toBe(true);
  act(() => {
    r = TestRenderer.create(<OfficialPacksSection />);
  });
  expect(text(r)).not.toContain('Not signed');
  act(() => r.unmount());
});
