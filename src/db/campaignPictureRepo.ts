// src/db/campaignPictureRepo.ts
// The pictures of campaign pages (Campaign.pages[].picture is the name). A kept picture is never changed: another one gets another name.
import { getDb } from './db';

/** Keeps a picture (a data:image URI) under its name; one already here by that name stays as it is. */
export async function saveCampaignPicture(name: string, dataUri: string): Promise<void> {
  await getDb().runAsync('INSERT OR IGNORE INTO campaign_pictures (name, data) VALUES (?, ?)', [name, dataUri]);
}

export async function loadCampaignPicture(name: string): Promise<string | null> {
  const row = await getDb().getFirstAsync<{ data: string }>('SELECT data FROM campaign_pictures WHERE name = ?', [name]);
  return row?.data ?? null;
}

export async function deleteCampaignPicture(name: string): Promise<void> {
  await getDb().runAsync('DELETE FROM campaign_pictures WHERE name = ?', [name]);
}
