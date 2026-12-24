// Saved data the screens read or change that no zustand store holds in memory: small app settings, a character's history,
// the installed homebrew packages, the saved character list. Screens and components reach the database only through the store
// layer (LAYER-3), so a check or a history entry added here covers every caller.
export { getMeta, setMeta } from '../db/appMetaRepo';
export { loadTimeline } from '../db/timelineRepo';
export type { TimelineCategory, TimelineEntry } from '../db/timelineRepo';
export { loadInstalledPacks, recordInstalledPack, deleteInstalledPack, buildPackOwnershipIndex } from '../db/packRegistryRepo';
export { loadAllEntityMeta } from '../db/entityRepo';
export { loadCampaignPicture } from '../db/campaignPictureRepo';
export type { ContentVersionEntry } from '../db/contentCacheRepo';
