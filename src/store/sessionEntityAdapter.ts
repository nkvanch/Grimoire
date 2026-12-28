// ============================================================================
// FILE: src/store/sessionEntityAdapter.ts
// Connects the session layer's CharacterAdapter contract to the real character store. "Revision" here is deliberately the
// *material* state a DM change request depends on (max HP, ability scores, exhaustion, level): it advances only when one of
// those actually changes, so ordinary play (spending a slot, taking damage) does not make a DM's pending request stale.
// ============================================================================
import { Entity } from '../engine/types';
import { defenseSummary } from '../engine/defenses';
import { hitPointsAtRisk } from '../engine/formHitPoints';
import { applyChangesToEntity, materialFingerprint, type ConditionFeatures } from '../session/entityAdapter';
import { CharacterAdapter, CharacterChange, CharacterSummary, CharacterVitals } from '../session/types';
import { KeyValueStore } from '../session/kv';
import { useCharacterStore } from './characterStore';
import { useHomebrewStore } from './homebrewStore';
import { loadInstalledPacks } from '../db/packRegistryRepo';
import { notAllowedRows, type CampaignPolicy, type NotAllowedRow } from '../engine/campaignCompatibility';
import { resolveRef } from '../engine/packDiagnostics';
import type { InstalledPack, PackItemRef } from '../engine/contentRecords';

/** A condition's features from the merged official and homebrew content, as the sheet's own condition toggle uses. */
export const conditionFeaturesFromContent: ConditionFeatures = (rulesetId, conditionId) =>
  useHomebrewStore
    .getState()
    .getMergedContentDB(rulesetId)
    .conditions.find(x => x.id === conditionId)?.features;

type RevState = { fingerprint: string; counter: number };

export class EntityAdapter implements CharacterAdapter {
  private state: RevState | null = null;
  /** This device's installed packs, read once when the adapter loads: what a campaign's banned packs are matched against. */
  private packs: InstalledPack[] = [];

  constructor(
    readonly characterId: string,
    private readonly kv?: KeyValueStore,
  ) {}

  private key(): string {
    return `session.charrev.${this.characterId}`;
  }

  /** Loads the persisted revision counter so revisions stay monotonic across app restarts. */
  async load(): Promise<void> {
    this.packs = await loadInstalledPacks().catch(() => []);
    if (!this.kv) return;
    this.state = await this.kv.get<RevState>(this.key());
  }

  private entity(): Entity | undefined {
    return useCharacterStore.getState().characters.find(c => c.id === this.characterId);
  }

  getRevision(): number {
    const e = this.entity();
    if (!e) return this.state?.counter ?? 0;
    const fp = materialFingerprint(e);
    if (!this.state) {
      this.state = { fingerprint: fp, counter: 1 };
      void this.kv?.set(this.key(), this.state);
    } else if (this.state.fingerprint !== fp) {
      this.state = { fingerprint: fp, counter: this.state.counter + 1 };
      void this.kv?.set(this.key(), this.state);
    }
    return this.state.counter;
  }

  summary(): CharacterSummary {
    const e = this.entity();
    if (!e) return { name: 'Unknown', hp: 0, maxHp: 0, ac: 0 };
    const hp = hitPointsAtRisk(e); // in a beast form the form's, which a hit reaches
    return { name: e.identity.name || 'Unnamed', hp: hp.current, maxHp: hp.maximum, ac: e.derived.ac };
  }

  rulesetId(): string | undefined {
    return this.entity()?.rulesetId;
  }

  /** What the character holds that the room's campaign does not allow (decision 8 of 2026-11-25), named as this device knows it. */
  notAllowed(policy: CampaignPolicy | null): NotAllowedRow[] {
    const e = this.entity();
    if (!e || !policy) return [];
    const homebrew = useHomebrewStore.getState();
    const nameOf = (type: string, id: string) => (resolveRef({ type, id } as PackItemRef, homebrew) as { name?: string } | undefined)?.name;
    return notAllowedRows(e, policy, this.packs, nameOf);
  }

  /** DM_SCREEN_SPEC.md item 2's Party Dashboard fields — see CharacterVitals's own doc comment. */
  vitals(): CharacterVitals {
    const e = this.entity();
    if (!e) {
      return {
        tempHp: 0,
        speed: 0,
        exhaustion: 0,
        conditions: [],
        concentration: null,
        deathSaves: { successes: 0, failures: 0, stable: false },
        resources: [],
        spellSlots: null,
      };
    }
    return {
      tempHp: e.resources.hp.temp,
      speed: e.derived.speed,
      exhaustion: e.conditionMonitor.exhaustion,
      conditions: e.conditionMonitor.active.map(c => c.id),
      concentration: e.spellcasting?.concentrating ?? null,
      deathSaves: { ...e.resources.deathSaves },
      resources: e.resources.custom.map(r => ({ id: r.id, name: r.name, current: r.current, maximum: r.maximum })),
      spellSlots: e.spellcasting ? Object.fromEntries(Object.entries(e.spellcasting.slots).filter(([, s]) => s.total > 0)) : null,
      passives: {
        perception: e.derived.passivePerception,
        investigation: e.derived.passiveInvestigation,
        insight: e.derived.passiveInsight,
      },
      defenses: (() => {
        const d = defenseSummary(e);
        return {
          resistances: d.resistances,
          immunities: d.immunities,
          vulnerabilities: d.vulnerabilities,
          conditionImmunities: d.conditionImmunities,
          critsNegated: d.critsNegated,
        };
      })(),
      effects: [
        ...Object.entries(e.conditionMonitor.flags)
          .filter(([k, v]) => v === true && k !== 'concentrating')
          .map(([k]) => k.replace(/_active$/, '').replace(/_/g, ' ')),
        ...(e.trackedEffects ?? []).map(x => `${x.name}${x.targetName ? ` on ${x.targetName}` : ''}`),
        ...(e.receivedAuras ?? []).map(a => a.label),
      ],
    };
  }

  applyChanges(changes: CharacterChange[], requestId: string): number {
    const store = useCharacterStore.getState();
    store.updateCharacter(
      this.characterId,
      e => applyChangesToEntity(e, changes, store.rules, conditionFeaturesFromContent),
      `DM request accepted (${requestId})`,
      'other',
    );
    return this.getRevision();
  }
}

/** Calls `cb` when something the DM reads of this character changed: everything the report carries, not only hit points and AC. A burst counts once. */
export function watchCharacterReport(characterId: string, cb: () => void): () => void {
  const adapter = new EntityAdapter(characterId);
  const report = () => JSON.stringify([adapter.summary(), adapter.vitals()]);
  let last = report();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const unsubscribe = useCharacterStore.subscribe((state, prev) => {
    const own = (characters: Entity[]) => characters.find(c => c.id === characterId);
    if (own(state.characters) === own(prev.characters)) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      const now = report();
      if (now === last) return;
      last = now;
      cb();
    }, 600);
  });
  return () => {
    clearTimeout(timer);
    unsubscribe();
  };
}
