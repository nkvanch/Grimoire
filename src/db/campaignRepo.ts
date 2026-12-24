// ============================================================================
// FILE: src/db/campaignRepo.ts
// CRUD operations for Campaign objects.
// ============================================================================
import { Campaign } from '../engine/types';
import { getDb } from './db';

type CampaignRow = {
  id:        string;
  data:      string;
  updatedAt: number;
};

/** Upsert a Campaign. */
export async function saveCampaign(campaign: Campaign): Promise<void> {
  const db = getDb();
  await db.runAsync(
    `INSERT INTO campaigns (id, data, updatedAt)
     VALUES (?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       data      = excluded.data,
       updatedAt = excluded.updatedAt`,
    [campaign.id, JSON.stringify(campaign), Date.now()]
  );
}

/** Load a single Campaign by id. Returns null if not found. */
export async function loadCampaign(id: string): Promise<Campaign | null> {
  const db  = getDb();
  const row = await db.getFirstAsync<CampaignRow>(
    'SELECT * FROM campaigns WHERE id = ?',
    [id]
  );
  if (!row) return null;
  return JSON.parse(row.data) as Campaign;
}

/** Load all saved campaigns, the last changed first. A malformed row is left out (and logged) rather than hiding the others (audit
 *  finding PERSIST-4); `onSkipped` hears of it, so the caller can say so on screen. */
export async function loadAllCampaigns(onSkipped?: (id: string) => void): Promise<Campaign[]> {
  const rows = await getDb().getAllAsync<CampaignRow>('SELECT * FROM campaigns ORDER BY updatedAt DESC');
  return rows.flatMap(r => {
    try {
      return [JSON.parse(r.data) as Campaign];
    } catch (e) {
      console.error(`[campaignRepo] skipping malformed row id=${r.id}:`, e);
      onSkipped?.(r.id);
      return [];
    }
  });
}

/** Permanently delete a campaign by id. */
export async function deleteCampaign(id: string): Promise<void> {
  const db = getDb();
  await db.runAsync('DELETE FROM campaigns WHERE id = ?', [id]);
}
