// The SRD packs the app ships (assets/packs), for tests that need real content: read from the bundled files, they hold in both jest
// projects (the packs-only one has no catalog to build a pack from) and test what users get. bundledPacks.test.ts checks these files
// are the build of the catalog now.
import type { InstalledPack } from '../../content/provider/contentProvider';
import { BUNDLED_PACKS } from '../bundledPacks';

const shipped = (id: string): InstalledPack => JSON.parse(JSON.stringify(BUNDLED_PACKS.find(p => p.id === id)!.load())) as InstalledPack;

/** A fresh copy each call, so a test may change what it gets. */
export const shippedSrd51 = () => shipped('grimoire.srd.5.1');
export const shippedSrd521 = () => shipped('grimoire.srd.5.2.1');
