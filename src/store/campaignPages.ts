// src/store/campaignPages.ts
// Changing the pages of a campaign. The pages are part of the campaign, so every change goes through campaignStore's updateCampaign (which
// also deletes a picture no page has any more); the pictures are kept beside it, and are saved first, so a page never names one that is not here.
import { folderNamed, foldersOf, renamedPage } from '../engine/campaignPages';
import { newId } from '../engine/ids';
import type { ImportedPage } from '../engine/campaignMarkdown';
import type { Campaign, CampaignPage } from '../engine/types';
import { saveCampaignPicture } from '../db/campaignPictureRepo';
import { useCampaignStore } from './campaignStore';

async function keepPicture(dataUri: string): Promise<string> {
  const name = `${newId('pic')}${dataUri.startsWith('data:image/png') ? '.png' : '.jpg'}`;
  await saveCampaignPicture(name, dataUri);
  return name;
}

/** Runs the change on the campaign as it is when its turn comes, and fails when the campaign is gone. */
async function changeCampaign(campaignId: string, how: (c: Campaign) => Campaign): Promise<void> {
  if (!useCampaignStore.getState().campaigns.some(c => c.id === campaignId)) throw new Error('That campaign is not on this device.');
  await useCampaignStore.getState().updateCampaign(campaignId, how);
}

/** A folder a page names is a folder from then on: it stays when its last page leaves. */
const change = (campaignId: string, how: (c: Campaign, pages: CampaignPage[]) => CampaignPage[]): Promise<void> =>
  changeCampaign(campaignId, c => {
    const pages = how(c, c.pages ?? []);
    return { ...c, pages, pageFolders: foldersOf({ pages, pageFolders: c.pageFolders }) };
  });

/** A page keeps its time in seconds, as Grimoire Desktop does: a backup carries it as it is. */
const now = () => Math.floor(Date.now() / 1000);

/** What the editor holds; without an id it is a new page. */
export type PageEdits = Omit<CampaignPage, 'id' | 'updatedAt'> & { id?: string };

/** Adds the page or puts it in the place of the one with its id, and returns the id. `newPicture` is one just picked. */
export async function savePage(campaignId: string, edits: PageEdits, newPicture?: string): Promise<string> {
  if (!edits.name.trim()) throw new Error('A page needs a name: the name is what links to it.');
  const id = edits.id ?? newId('page');
  const picture = newPicture ? await keepPicture(newPicture) : edits.picture;
  await change(campaignId, (c, pages) => {
    const old = pages.find(p => p.id === id);
    const folder = folderNamed(foldersOf(c), edits.folder ?? old?.folder ?? '');
    const page: CampaignPage = { ...old, ...edits, id, name: edits.name.trim(), picture, folder, updatedAt: now() };
    if (!old) return [...pages, page];
    // the new name goes on after the edits, so that the old name stays a link to it while something is written with it
    const named = renamedPage(c, { ...page, name: old.name }, page.name);
    return pages.map(p => (p.id === id ? named : p));
  });
  return id;
}

export const removePage = (campaignId: string, pageId: string): Promise<void> =>
  change(campaignId, (_c, pages) => pages.filter(p => p.id !== pageId));

/** Makes a folder for pages, and returns its name: that of the one already there when the name differs only in capitals. */
export async function addPageFolder(campaignId: string, name: string): Promise<string> {
  if (!name.trim()) throw new Error('A folder needs a name.');
  let made = '';
  await changeCampaign(campaignId, c => {
    made = folderNamed(foldersOf(c), name);
    return { ...c, pageFolders: foldersOf({ pages: c.pages, pageFolders: [...(c.pageFolders ?? []), made] }) };
  });
  return made;
}

/** The folder and its pages under a new name, which is returned. Refused when another folder has that name. */
export async function renamePageFolder(campaignId: string, from: string, to: string): Promise<string> {
  const name = to.trim();
  if (!name) throw new Error('A folder needs a name.');
  await changeCampaign(campaignId, c => {
    const others = foldersOf(c).filter(f => f !== from);
    const taken = folderNamed(others, name);
    if (others.includes(taken)) throw new Error(`There is a folder “${taken}” already.`);
    return { ...c, pages: c.pages?.map(p => (p.folder === from ? { ...p, folder: name } : p)), pageFolders: [...others, name] };
  });
  return name;
}

/** The folder goes; its pages stay, in no folder. */
export const removePageFolder = (campaignId: string, name: string): Promise<void> =>
  changeCampaign(campaignId, c => ({
    ...c,
    pages: c.pages?.map(p => (p.folder === name ? { ...p, folder: '' } : p)),
    pageFolders: foldersOf(c).filter(f => f !== name),
  }));

/**
 * The pages of a document into the campaign; `pictures` are those picked with it, by file name. A name already here is left as it is. A page
 * that names no folder goes into `into`.
 */
export async function importPages(
  campaignId: string,
  incoming: readonly ImportedPage[],
  pictures: ReadonlyMap<string, string>,
  into = '',
): Promise<number> {
  const names = (pages: readonly CampaignPage[] = []) => new Set(pages.map(p => p.name.toLowerCase()));
  const before = names(useCampaignStore.getState().campaigns.find(c => c.id === campaignId)?.pages);
  const kept = new Map<string, string>();
  for (const [file, dataUri] of pictures)
    if (incoming.some(p => p.picture === file && !before.has(p.name.toLowerCase()))) kept.set(file, await keepPicture(dataUri));
  let count = 0;
  await change(campaignId, (c, pages) => {
    const here = names(pages);
    const folders = foldersOf(c);
    const added = incoming.flatMap((p): CampaignPage[] => {
      if (here.has(p.name.toLowerCase())) return [];
      here.add(p.name.toLowerCase());
      const folder = folderNamed(folders, p.folder || into);
      if (folder) folders.push(folder);
      return [{ ...p, id: newId('page'), picture: kept.get(p.picture) ?? '', folder, updatedAt: now() }];
    });
    count = added.length;
    return [...pages, ...added];
  });
  return count;
}
