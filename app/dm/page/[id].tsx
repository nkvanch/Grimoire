// app/dm/page/[id].tsx
// One page of the open campaign: read it, follow its links, write it, or hold the phone up to the players. The id "new" is one not saved yet.
import { useMemo, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Pressable } from '../../../src/components/AccessibleControls';
import { CampaignHitRow, pageAbout, PAGE_KINDS, useCampaignFights } from '../../../src/components/campaign/CampaignHits';
import { editsOf, formOf, PageEditor, type PageForm } from '../../../src/components/campaign/PageEditor';
import { PagePicture } from '../../../src/components/campaign/PagePicture';
import { PageText } from '../../../src/components/campaign/PageText';
import { ShowToPlayers } from '../../../src/components/campaign/ShowToPlayers';
import { ScrollView } from '../../../src/components/Lists';
import { foldersOf, mentionsOf, pagesNamed } from '../../../src/engine/campaignPages';
import type { Campaign, CampaignPage } from '../../../src/engine/types';
import { closeAsking } from '../../../src/hooks/useDiscardGuard';
import { useLeaveGuard } from '../../../src/hooks/useLeaveGuard';
import { useSafeGoBack } from '../../../src/hooks/useSafeGoBack';
import { removePage, savePage } from '../../../src/store/campaignPages';
import { useCampaignStore } from '../../../src/store/campaignStore';
import { Colors, Fonts, FontSize, FontWeight, Radius, scrollBottomPadding, Spacing } from '../../../src/theme';
import { Alert, reportFailure } from '../../../src/utils/alert';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View>
      <Text style={styles.section} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

/** The page as the DM reads it. */
function PageRead({ campaign, page }: { campaign: Campaign; page: CampaignPage }) {
  const fights = useCampaignFights(campaign.id);
  const pages = campaign.pages ?? [];
  const mentions = useMemo(() => mentionsOf(campaign, page.id, fights), [campaign, page.id, fights]);
  const named = useMemo(
    () => pagesNamed(`${page.text}\n${page.forPlayers ?? ''}`, campaign.pages ?? []).filter(p => p.id !== page.id),
    [campaign, page],
  );
  const [shown, setShown] = useState<'page' | 'picture' | null>(null);
  const about = [pageAbout(page), ...(page.also?.length ? [`also ${page.also.join(', ')}`] : [])].join(', ');
  return (
    <>
      <Text style={styles.name} accessibilityRole="header">
        {page.name}
      </Text>
      <Text style={styles.small}>{about}</Text>
      <View style={styles.buttons}>
        <Pressable style={styles.show} onPress={() => setShown('page')} testID="page-show">
          <Text style={styles.showTxt}>Show to the players</Text>
        </Pressable>
        {page.picture ? (
          <Pressable style={styles.quiet} onPress={() => setShown('picture')} testID="page-show-picture">
            <Text style={styles.quietTxt}>Only the picture</Text>
          </Pressable>
        ) : null}
      </View>
      {page.picture ? <PagePicture name={page.picture} label={page.name} /> : null}
      {page.text ? <PageText text={page.text} pages={pages} selfId={page.id} /> : <Text style={styles.small}>Nothing written yet.</Text>}
      <Section title="What the players may know">
        {page.forPlayers ? (
          <PageText text={page.forPlayers} pages={pages} selfId={page.id} />
        ) : (
          <Text style={styles.small}>{page.picture ? 'Only the name and the picture.' : 'Only the name.'}</Text>
        )}
      </Section>
      {mentions.length > 0 ? (
        <Section title="Mentioned in">
          {mentions.map(hit => (
            <CampaignHitRow key={hit.kind + hit.id} hit={hit} />
          ))}
        </Section>
      ) : null}
      {named.length > 0 ? (
        <Section title="Named here">
          {named.map(p => (
            <CampaignHitRow key={p.id} hit={{ kind: 'page', id: p.id, title: p.name }} />
          ))}
        </Section>
      ) : null}
      <ShowToPlayers
        shown={shown && { name: page.name, picture: page.picture, forPlayers: page.forPlayers }}
        pictureOnly={shown === 'picture'}
        onClose={() => setShown(null)}
      />
    </>
  );
}

/** The router may keep the screen and only change its id (a new page once it is saved), so what a form holds is thrown away with the id. */
export default function CampaignPageScreen() {
  const { id, kind, folder } = useLocalSearchParams<{ id: string; kind?: string; folder?: string }>();
  return <PageScreen key={id} id={id} kind={kind} folder={folder} />;
}

function PageScreen({ id, kind, folder }: { id: string; kind?: string; folder?: string }) {
  const router = useRouter();
  const goBack = useSafeGoBack('/dm/pages');
  const insets = useSafeAreaInsets();
  const campaign = useCampaignStore(s => s.activeCampaign);
  const page = campaign?.pages?.find(p => p.id === id);
  const isNew = id === 'new';
  const [start, setStart] = useState<PageForm | null>(() =>
    isNew ? formOf({ kind: PAGE_KINDS.find(k => k.id === kind)?.id ?? 'person', name: '', text: '', folder }) : null,
  );
  const [form, setForm] = useState(start);
  const [busy, setBusy] = useState(false);
  const edited = form !== null && JSON.stringify(form) !== JSON.stringify(start);
  const leave = useLeaveGuard(edited);

  const edit = (next: PageForm | null) => {
    setStart(next);
    setForm(next);
  };
  const save = async () => {
    if (!campaign || !form || busy) return;
    setBusy(true);
    try {
      const saved = await savePage(campaign.id, editsOf(form), form.newPicture);
      if (isNew) {
        leave();
        router.replace({ pathname: '/dm/page/[id]', params: { id: saved } });
      } else edit(null);
    } catch (e) {
      reportFailure('save the page')(e);
    } finally {
      setBusy(false);
    }
  };
  const askDelete = () =>
    Alert.alert('Delete this page?', `“${page?.name}” goes for good. Its name stays wherever it is written, as plain words.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          if (!campaign || !page) return;
          leave();
          void removePage(campaign.id, page.id).then(goBack, reportFailure('delete the page'));
        },
      },
    ]);

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Pressable onPress={goBack} hitSlop={8}>
          <Text style={styles.action}>← Back</Text>
        </Pressable>
        <View style={styles.space} />
        {form && !isNew ? (
          <Pressable onPress={closeAsking(edited, () => edit(null))} hitSlop={8}>
            <Text style={styles.action}>Cancel</Text>
          </Pressable>
        ) : null}
        {form ? (
          <Pressable
            style={[styles.save, (busy || !form.name.trim()) && styles.off]}
            onPress={() => void save()}
            disabled={busy || !form.name.trim()}
            testID="page-save"
          >
            <Text style={styles.saveTxt}>Save</Text>
          </Pressable>
        ) : page ? (
          <Pressable onPress={() => edit(formOf(page))} hitSlop={8} testID="page-edit">
            <Text style={styles.action}>Edit</Text>
          </Pressable>
        ) : null}
      </View>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {/* reading and editing each start at the top: a place in the one is no place in the other */}
        <ScrollView
          key={form ? 'edit' : 'read'}
          contentContainerStyle={[styles.content, { paddingBottom: scrollBottomPadding(insets.bottom, Spacing.xl) }]}
        >
          {form ? (
            <>
              <PageEditor form={form} folders={campaign ? foldersOf(campaign) : []} onChange={setForm} />
              {page ? (
                <Pressable style={styles.delete} onPress={askDelete} testID="page-delete">
                  <Text style={styles.deleteTxt}>Delete the page</Text>
                </Pressable>
              ) : null}
            </>
          ) : campaign && page ? (
            <PageRead campaign={campaign} page={page} />
          ) : (
            <Text style={styles.small}>This page is not in the open campaign any more.</Text>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  fill: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Colors.surfaceHigh,
    paddingTop: Spacing.xl + 8,
    paddingBottom: Spacing.md,
    paddingHorizontal: Spacing.md,
  },
  space: { flex: 1 },
  action: { color: Colors.gold, fontSize: FontSize.md, paddingVertical: 6 },
  save: { backgroundColor: Colors.gold, borderRadius: Radius.md, paddingHorizontal: Spacing.md, paddingVertical: 6 },
  saveTxt: { color: Colors.bg, fontSize: FontSize.md, fontWeight: FontWeight.bold },
  off: { opacity: 0.4 },
  content: { padding: Spacing.md, gap: Spacing.md, width: '100%', maxWidth: 720, alignSelf: 'center' },
  name: { fontSize: FontSize.xxl, fontFamily: Fonts.display, color: Colors.textPrimary },
  small: { fontSize: FontSize.sm, color: Colors.textDim },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  show: { backgroundColor: Colors.gold, borderRadius: Radius.md, paddingHorizontal: Spacing.md, paddingVertical: 10 },
  showTxt: { color: Colors.bg, fontSize: FontSize.md, fontWeight: FontWeight.bold },
  quiet: { backgroundColor: Colors.surfaceHigh, borderRadius: Radius.md, paddingHorizontal: Spacing.md, paddingVertical: 10 },
  quietTxt: { color: Colors.textPrimary, fontSize: FontSize.md, fontWeight: FontWeight.bold },
  section: { fontSize: FontSize.xl, fontFamily: Fonts.display, color: Colors.textPrimary, marginTop: Spacing.sm, marginBottom: Spacing.xs },
  delete: { alignSelf: 'flex-start', paddingVertical: Spacing.md },
  deleteTxt: { color: Colors.red, fontSize: FontSize.md, fontWeight: FontWeight.bold },
});
