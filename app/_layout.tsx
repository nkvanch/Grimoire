// app/_layout.tsx
// Root layout — initializes SQLite DB + loads characters + hydrates session
// on startup, then renders the navigation stack.
import { ensureBundledPacks } from '../src/packs/firstRunPacks';
import { refreshBundledPacks } from '../src/packs/bundledPacks';
import { bootOfficialPacks, installedOfficialPacks } from '../src/packs/officialPackService';
import { AboveKeyboard } from '../src/components/AppModal';
import { ContentPacksPrompt } from '../src/components/ContentPacksPrompt';
import { sqlitePackStore } from '../src/packs/officialPackStore';
import { useEffect, useState } from 'react';
import { Stack, useRouter, ThemeProvider, DarkTheme, DefaultTheme } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useScreenStaysOn } from '../src/platform/keepAwake';
import { View, Text, StyleSheet, ActivityIndicator, Platform } from 'react-native';
import { Pressable } from '../src/components/AccessibleControls';
import { useLayout } from '../src/platform/layout';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Colors, isLight } from '../src/theme';
import { ErrorBoundary } from '../src/components/ErrorBoundary';
import { initDb, webStorageProblem } from '../src/db/db';
import { spellRepo } from '../src/content/spellRepo';
import { itemRepo } from '../src/content/itemRepo';
import { getMeta, setMeta } from '../src/db/appMetaRepo';
import { clearStaleSessionEffects } from '../src/session/effectBridge';
import { useCharacterStore } from '../src/store/characterStore';
import { useDeviceStore }   from '../src/store/deviceStore';
import { useCampaignStore }  from '../src/store/campaignStore';
import { rememberPartyFromLiveSessions } from '../src/store/partyMemory';
import { useEncounterStore } from '../src/store/encounterStore';
import { useHomebrewStore }  from '../src/store/homebrewStore';
import { hydrateCombatStateOnBoot } from '../src/store/combatStore';
import { useCustomRuleProfileStore } from '../src/store/customRuleProfileStore';
import { loadDraftState } from '../src/db/draftRepo';
import { openRevisionStore } from '../src/store/pinningService';

/** Shown on the web when the database file stays locked: Grimoire is open in another tab or window. */
function StorageBlockedScreen({ problem }: { problem: 'locked' | 'unavailable' }) {
  return (
    <View style={styles.boot}>
      {problem === 'locked' ? (<>
        <Text style={styles.blockedTitle}>Grimoire is open somewhere else</Text>
        <Text style={styles.bootTxt}>
          Its storage can only be used by one tab or window at a time. Close the other Grimoire tab or window, then reload this page.
        </Text>
      </>) : (<>
        <Text style={styles.blockedTitle}>This browser cannot keep your characters</Text>
        <Text style={styles.bootTxt}>
          Grimoire needs a full browser such as Chrome, Safari, Firefox or Edge. If you opened this link inside Instagram, Facebook or
          another app, open its menu (the three dots) and choose Open in browser.
        </Text>
      </>)}
      <Pressable style={styles.blockedBtn} onPress={() => { if (typeof window !== 'undefined') window.location.reload(); }}>
        <Text style={styles.blockedBtnTxt}>Reload</Text>
      </Pressable>
    </View>
  );
}

// The navigator paints its own background behind the screens (a light grey by default). On a wide window, where the screens are a
// centred column, that showed as pale bars on either side of the app.
const NAV_THEME = {
  ...(isLight ? DefaultTheme : DarkTheme),
  colors: { ...(isLight ? DefaultTheme : DarkTheme).colors, background: Colors.bg, card: Colors.surfaceHigh, primary: Colors.gold, text: Colors.textPrimary, border: Colors.border },
};

function BootScreen() {
  return (
    <View style={styles.boot}>
      <ActivityIndicator size="large" color={Colors.gold} />
      <Text style={styles.bootTxt}>Loading…</Text>
    </View>
  );
}

export default function RootLayout() {
  const { isWide } = useLayout();
  useScreenStaysOn();

  const [dbReady, setDbReady] = useState(false);
  const [storageProblem, setStorageProblem] = useState<'locked' | 'unavailable' | null>(null);
  const router = useRouter();

  const loadCharacters = useCharacterStore(s => s.loadCharacters);
  const initSession    = useDeviceStore(s => s.initSession);
  const loadHomebrew   = useHomebrewStore(s => s.loadHomebrew);

  useEffect(() => {
    // Each step below is isolated in its own try/catch and degrades
    // gracefully on failure instead of aborting every step after it — the
    // same pattern homebrewStore.loadHomebrew() already uses internally.
    // A hiccup in, say, the content DB must not cost the player their whole
    // character list: a character should still open (possibly with missing
    // spell/item data) rather than the app showing "no characters" because
    // an unrelated step upstream threw.
    async function boot() {
      try {
        // 1. Open / migrate the character database (idempotent). Nothing
        //    downstream can do much without this, but a throw here still
        //    shouldn't prevent the content DB / homebrew steps from
        //    at least attempting to run.
        try {
          await initDb();
        } catch (e) {
          console.error('[_layout] initDb failed — character storage unavailable this session:', e);
          // On the web the app cannot run without its store (another tab holds it, or the browser has no storage): say so instead of
          // running on a dead store that fails later with "Database not initialized".
          if (Platform.OS === 'web') setStorageProblem(webStorageProblem(e));
        }

        // 1b. The revisions characters are pinned to (LIFE-004). Without it they are kept for this session only.
        try {
          await openRevisionStore();
        } catch (e) {
          console.error('[_layout] revision store unavailable — pinned versions are kept for this session only:', e);
        }

        // 2. Start the spell and item repos (no-ops today: both serve the installed packs from memory).
        try {
          await Promise.all([spellRepo.init(), itemRepo.init()]);
        } catch (e) {
          console.error('[_layout] spell/item repo init failed — spells/items unavailable this session:', e);
        }

        // 3. Hydrate homebrew. loadHomebrew() already catches its own
        //    errors internally and never rethrows (see homebrewStore.ts),
        //    so no try/catch is needed here — it's called directly so
        //    loadCharacters() below still waits for it to resolve (or
        //    degrade) first, same ordering rationale as before: it
        //    synchronously re-hydrates every equipped/carried item's
        //    features, which falls back to homebrewStore for any item
        //    itemRepo (official-only) doesn't have.
        await loadHomebrew();

        // 3b. Restore installed official content packs (the SRD packs): they become the official catalog before
        //     characters load. Never blocks boot; with none installed (or any problem) the built-in catalog stays.
        await bootOfficialPacks(sqlitePackStore);
        // With no built-in catalog the app needs packs: the first run with none installed installs the ones that ship with it.
        await ensureBundledPacks(sqlitePackStore, { get: getMeta, set: setMeta });
        // An installed SRD pack older than the copy this app ships is replaced by it, so content fixes reach phones that installed
        // the packs on an earlier version. A problem is logged and the stored copy stays in use.
        const refresh = await refreshBundledPacks(sqlitePackStore);
        if (!refresh.ok) console.error('[officialPacks] Could not update a bundled pack:', refresh.problems);

        // 4. Load characters + session. Runs regardless of whether steps
        //    1-3 fully succeeded — a character can still open in a
        //    degraded state (missing spell/item data) per the app's own
        //    "a character always opens" invariant; it must not be starved
        //    entirely by an unrelated upstream failure.
        try {
          await Promise.all([
            loadCharacters(),
            initSession(),
          ]);
        } catch (e) {
          console.error('[_layout] loadCharacters/initSession failed:', e);
        }

        // 5. Restore combat state (an active encounter, or a pre-combat
        // setup roster — Closure 2E) if one existed before the app was
        // killed. See hydrateCombatStateOnBoot's own doc comment
        // (combatStore.ts) for the full restore rules.
        //
        // Closure fix (active-combat hydration race): this used to be a
        // fire-and-forget `.then(...)` — `setDbReady(true)` (in `finally`,
        // below) could run BEFORE it resolved, releasing the boot screen
        // and letting app/dm/encounter.tsx mount and read useCombatStore's
        // still-default (inactive, empty) state. Its own `setupMode` local
        // state is captured ONCE from `combat.active` at mount (see its own
        // doc comment) — a late-arriving hydration after that point left
        // the screen stuck showing Setup even though a real active
        // encounter had just been restored underneath it. Awaiting here
        // guarantees useCombatStore already reflects the persisted combat
        // state before the boot screen ever releases, so every screen —
        // not just encounter.tsx — mounts with the real state already in
        // place.
        await hydrateCombatStateOnBoot();

        // 5b. Restore an in-progress character creation draft, if one was
        // left mid-flow when the app was last killed (re-audit A09, item
        // 11). Populating useCharacterStore's `draft` field directly here
        // means every creation screen (hub.tsx etc.) sees it as if the
        // player had simply navigated back into an already-started build —
        // no special "restore" UI needed there. Non-critical: a failure to
        // load just means creation starts fresh, same as today.
        loadDraftState().then(draft => {
          if (draft) useCharacterStore.setState({ draft });
        }).catch(() => { /* non-critical */ });

        // 5b. Named custom rule profiles are independent local configuration.
        try { await useCustomRuleProfileStore.getState().load(); }
        catch (e) { console.error('[_layout] Custom rule profiles failed to load:', e); }

        // 5c. Live-session effects only exist while a session is running. If the app was killed mid-session
        // (or the Host vanished), nothing has told the sheet the effects ended: clear any leftover session
        // overrides so a stale AC penalty can never outlive the session it came from.
        try {
          const cs = useCharacterStore.getState();
          for (const c of cs.characters) {
            if (c.dmOverrides.some(o => o.id.startsWith('session:'))) {
              cs.updateCharacter(c.id, e => clearStaleSessionEffects(e, cs.rules), 'Session effects cleared', 'other');
            }
          }
        } catch (e) { console.error('[_layout] clearing stale session effects failed:', e); }

        // 6. Keep characterStore.rules synchronized with the active
        // campaign's own rules — every engine call in the app reads
        // characterStore.rules, but Campaign.rules used to be written once
        // and never read by anything (audit finding CAMPAIGN-RULES-1), so
        // two devices in the same campaign could silently run under
        // different house rules. Subscribed here (not scattered across
        // every campaignStore call site that can set activeCampaign) so
        // it's one choke point regardless of HOW activeCampaign changed —
        // create, switch, or boot restore. Leaving a
        // campaign (activeCampaign becomes null) intentionally leaves
        // characterStore.rules as-is — solo play keeps whatever the device's
        // own default already was, same as before this existed.
        useCampaignStore.subscribe((state, prevState) => {
          if (state.activeCampaign && state.activeCampaign.rules !== prevState.activeCampaign?.rules) {
            useCharacterStore.getState().setRules(state.activeCampaign.rules);
          }
        });

        // 6c. Players add their own characters to a campaign by joining a Live Session its DM runs.
        rememberPartyFromLiveSessions();

        // 7. Restore campaign state if a campaign was active before the app was
        //    last closed. loadCampaigns sets isDm and activeCampaign from the
        //    persisted session.
        try {
          await useCampaignStore.getState().loadCampaigns();
        } catch (e) {
          console.error('[_layout] Campaign restore failed:', e);
        }

        // 8. Prepared-encounter library (DM planning data) — independent of
        //    campaign restore above, so a failure here can't block it
        //    (same isolated-per-step pattern the rest of this sequence uses).
        try {
          await useEncounterStore.getState().loadEncounters();
        } catch (e) {
          console.error('[_layout] Encounter library load failed:', e);
        }
      } catch (e) {
        // Defense in depth — every step above already catches its own
        // errors, so this only fires on something genuinely unforeseen.
        console.error('[_layout] Boot sequence failed:', e);
      } finally {
        setDbReady(true);
      }
    }
    void boot();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // First-launch onboarding redirect — fires once, right after boot finishes.
  // See app/onboarding.tsx and docs/ROADMAP_1.0.md Phase 3.3.
  useEffect(() => {
    if (!dbReady) return;
    getMeta('onboarding_complete').then(v => {
      if (v !== 'true') router.replace('/onboarding');
    }).catch(() => { /* if the check fails, just skip onboarding rather than block startup */ });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dbReady]);

  // First launch with no content packs installed: offer the SRD packs once (the choice is remembered, and skipping is fine).
  const [packsPromptOpen, setPacksPromptOpen] = useState(false);
  useEffect(() => {
    if (!dbReady) return;
    let cancelled = false;
    void (async () => {
      try {
        if (installedOfficialPacks().length > 0) return;
        if ((await getMeta('content_packs_prompt_seen')) === '1') return;
        if (!cancelled) setPacksPromptOpen(true);
      } catch (e) { console.error('[_layout] content packs prompt check failed:', e); }
    })();
    return () => { cancelled = true; };
  }, [dbReady]);

  if (storageProblem) return <StorageBlockedScreen problem={storageProblem} />;
  if (!dbReady) return <BootScreen />;

  return (
    <SafeAreaProvider>
    <ErrorBoundary>
    <View style={styles.root}>
      <StatusBar style={isLight ? 'dark' : 'light'} />
      <ThemeProvider value={NAV_THEME}>
      <AboveKeyboard>
      <Stack
        screenOptions={{
          headerStyle:      { backgroundColor: Colors.surfaceHigh },
          headerTintColor:  Colors.gold,
          headerTitleStyle: { color: Colors.textPrimary, fontWeight: '700' },
          // Forms, wizards and the live screens keep a readable width in a wide window; the tab screens and the sheet override this.
          contentStyle:     isWide ? { backgroundColor: Colors.bg, width: '100%', maxWidth: 1040, alignSelf: 'center' } : { backgroundColor: Colors.bg },
          animation:        'slide_from_right',
        }}
      >
        <Stack.Screen name="(tabs)"              options={{ headerShown: false, contentStyle: { backgroundColor: Colors.bg } }} />
        <Stack.Screen name="creation"            options={{ headerShown: false }} />
        <Stack.Screen name="sheet/[id]"          options={{ headerShown: false, contentStyle: { backgroundColor: Colors.bg } }} />
        <Stack.Screen name="rules-reference"     options={{ headerShown: false }} />
        {/* Every app/dm/* screen (including ones with no explicit entry
            here before, like encounter-builder/encounters — expo-router
            auto-discovers them regardless) is now gated by
            app/dm/_layout.tsx's own isDm check, which also sets
            headerShown:false for the whole group — see its own header
            comment (audit finding ROUTE-GUARD-1). */}
        <Stack.Screen name="dm"                  options={{ headerShown: false }} />
        <Stack.Screen name="live"                options={{ headerShown: false }} />
        <Stack.Screen name="homebrew/package-builder"    options={{ headerShown: false }} />
        <Stack.Screen name="homebrew/spell-builder"      options={{ headerShown: false }} />
        <Stack.Screen name="homebrew/class-builder"      options={{ headerShown: false }} />
        <Stack.Screen name="homebrew/race-builder"       options={{ headerShown: false }} />
        <Stack.Screen name="homebrew/background-builder" options={{ headerShown: false }} />
        <Stack.Screen name="homebrew/feature-editor"     options={{ headerShown: false }} />
        <Stack.Screen name="homebrew/item-builder"       options={{ headerShown: false }} />
        <Stack.Screen name="homebrew/rare-items"         options={{ headerShown: false }} />
        <Stack.Screen name="homebrew/subrace-builder"    options={{ headerShown: false }} />
        <Stack.Screen name="homebrew/subclass-builder"   options={{ headerShown: false }} />
        {/* DUPLICATE-HEADER-1: these 4 were missing from this list, so
            expo-router fell back to its own default native header (filename-
            derived title, styled via screenOptions above) stacked ON TOP OF
            each screen's own in-JSX header — the "duplicate header" bug. */}
        <Stack.Screen name="homebrew/feat-builder"       options={{ headerShown: false }} />
        <Stack.Screen name="homebrew/option-builder"     options={{ headerShown: false }} />
        <Stack.Screen name="homebrew/monster-builder"    options={{ headerShown: false }} />
        <Stack.Screen name="homebrew/monster-import"     options={{ headerShown: false }} />
        <Stack.Screen name="homebrew/condition-builder"  options={{ headerShown: false }} />
        <Stack.Screen name="homebrew/import-package"     options={{ headerShown: false }} />
        {/* Same DUPLICATE-HEADER-1 fix: this screen draws its own header, so the native one must be off. */}
        <Stack.Screen name="homebrew/spell-list-builder" options={{ headerShown: false }} />
        <Stack.Screen name="homebrew/rule-profile"       options={{ title: 'Custom rules' }} />
        <Stack.Screen name="settings"                      options={{ headerShown: false }} />
        <Stack.Screen name="about"                         options={{ headerShown: false }} />
        <Stack.Screen name="backup"                        options={{ headerShown: false }} />
        <Stack.Screen name="onboarding"                    options={{ headerShown: false }} />
        <Stack.Screen name="import-character"                options={{ headerShown: false }} />
      </Stack>
      </AboveKeyboard>
      </ThemeProvider>
      <ContentPacksPrompt
        visible={packsPromptOpen}
        onClose={() => { setPacksPromptOpen(false); void setMeta('content_packs_prompt_seen', '1').catch(() => undefined); }}
      />
    </View>
    </ErrorBoundary>
    </SafeAreaProvider>
  );
}

if (Platform.OS === 'web' && typeof document !== 'undefined') document.body.style.backgroundColor = Colors.bg;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.bg },
  boot: {
    flex: 1, backgroundColor: Colors.bg,
    alignItems: 'center', justifyContent: 'center', gap: 12,
  },
  bootTxt: { color: Colors.textSecondary, fontSize: 14, textAlign: 'center', maxWidth: 420, paddingHorizontal: 24 },
  blockedTitle: { color: Colors.textPrimary, fontSize: 18, fontWeight: '700' },
  blockedBtn: { backgroundColor: Colors.gold, borderRadius: 8, paddingHorizontal: 20, paddingVertical: 10, marginTop: 8 },
  blockedBtnTxt: { color: Colors.bg, fontWeight: '700' },
});
