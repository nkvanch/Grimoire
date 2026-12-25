// app/dm/pages.tsx
// The open campaign's pages: a list by name, a search through everything written in the campaign, and Markdown files in and out.
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Pressable, TextInput } from '../../src/components/AccessibleControls';
import { CampaignHitRow, pageAbout, PAGE_KINDS, useCampaignFights } from '../../src/components/campaign/CampaignHits';
import { ImportPages } from '../../src/components/campaign/ImportPages';
import { FolderBar } from '../../src/components/campaign/PageFolders';
import { useOpenPage } from '../../src/components/campaign/PageText';
import { FilterChipRow } from '../../src/components/FilterChipRow';
import { FlatList } from '../../src/components/Lists';
import { NameModal } from '../../src/components/NameModal';
import { campaignMarkdownFiles, safeFileName } from '../../src/engine/campaignMarkdown';
import { foldersOf, searchCampaign } from '../../src/engine/campaignPages';
import type { Campaign, CampaignPage } from '../../src/engine/types';
import { useSafeGoBack } from '../../src/hooks/useSafeGoBack';
import { CAN_EXPORT_FOLDER, exportCampaignFolder, pickCampaignFiles, type PickedCampaignFiles } from '../../src/io/campaignFiles';
import { useCampaignStore } from '../../src/store/campaignStore';
import { loadCampaignPicture } from '../../src/store/savedData';
import { Colors, FontSize, FontWeight, Radius, scrollBottomPadding, Spacing } from '../../src/theme';
import { Alert, reportFailure } from '../../src/utils/alert';

const KIND_CHIPS = PAGE_KINDS.map(({ id, label }) => ({ id, label: id === 'person' ? 'People' : `${label}s` }));

/** Writes the campaign into a new folder where the person picks, and says so, and which pictures this device does not have. */
async function exportCampaign(campaign: Campaign, folderName: string): Promise<void> {
  const files = campaignMarkdownFiles(campaign);
  const names = [...new Set((campaign.pages ?? []).flatMap(p => (p.picture ? [p.picture] : [])))];
  const pictures: { name: string; dataUri: string }[] = [];
  for (const name of names) {
    const dataUri = await loadCampaignPicture(name);
    if (dataUri) pictures.push({ name, dataUri });
  }
  const folder = await exportCampaignFolder(folderName, files, pictures);
  if (folder === null) return;
  const missing = names.length - pictures.length;
  Alert.alert(
    'Exported',
    `${files.length === 1 ? '1 file is' : `${files.length} files are`} in the folder “${folder}”.${
      missing > 0 ? ` ${missing === 1 ? '1 picture is' : `${missing} pictures are`} not on this device.` : ''
    }`,
  );
}

export default function CampaignPagesScreen() {
  const router = useRouter();
  const goBack = useSafeGoBack('/(tabs)/campaigns');
  const openPage = useOpenPage();
  const insets = useSafeAreaInsets();
  const campaign = useCampaignStore(s => s.activeCampaign);
  const fights = useCampaignFights(campaign?.id);
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<CampaignPage['kind'] | null>(null);
  const [folder, setFolder] = useState('');
  const [exporting, setExporting] = useState(false);
  const [picked, setPicked] = useState<PickedCampaignFiles | null>(null);

  const open = campaign && foldersOf(campaign).includes(folder) ? folder : ''; // deleted, or another campaign's
  const pages = useMemo(
    () =>
      (campaign?.pages ?? [])
        .filter(p => (!kind || p.kind === kind) && (!open || p.folder === open))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [campaign, kind, open],
  );
  const hits = useMemo(() => (campaign ? searchCampaign(campaign, query, fights) : []), [campaign, query, fights]);
  if (!campaign) return null;

  const searching = query.trim() !== '';
  const none = (campaign.pages ?? []).length === 0;
  const list = { contentContainerStyle: [styles.list, { paddingBottom: scrollBottomPadding(insets.bottom, Spacing.lg) }] };
  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Pressable onPress={goBack} hitSlop={8}>
          <Text style={styles.action}>← Back</Text>
        </Pressable>
        <Text style={styles.title} numberOfLines={1}>
          Pages
        </Text>
        <Pressable
          onPress={() => void pickCampaignFiles().then(setPicked).catch(reportFailure('read the files'))}
          hitSlop={8}
          testID="pages-import"
        >
          <Text style={styles.action}>Import</Text>
        </Pressable>
        {CAN_EXPORT_FOLDER ? (
          <Pressable
            onPress={() =>
              campaignMarkdownFiles(campaign).length > 0
                ? setExporting(true)
                : Alert.alert('Nothing to export yet', 'Write a page, a quest or a note first.')
            }
            hitSlop={8}
            testID="pages-export"
          >
            <Text style={styles.action}>Export</Text>
          </Pressable>
        ) : null}
        <Pressable
          style={styles.new}
          onPress={() =>
            router.push({ pathname: '/dm/page/[id]', params: { id: 'new', ...(kind ? { kind } : {}), ...(open ? { folder: open } : {}) } })
          }
          testID="pages-new"
        >
          <Text style={styles.newTxt}>New</Text>
        </Pressable>
      </View>
      <View style={styles.tools}>
        <TextInput
          style={styles.search}
          value={query}
          onChangeText={setQuery}
          placeholder="Search the campaign…"
          placeholderTextColor={Colors.textDim}
          testID="pages-search"
        />
        {searching || none ? null : (
          <View style={styles.chips}>
            <FilterChipRow options={KIND_CHIPS} value={kind} onChange={setKind} />
          </View>
        )}
      </View>
      {searching ? (
        <FlatList
          {...list}
          data={hits}
          keyExtractor={hit => hit.kind + hit.id}
          renderItem={({ item }) => <CampaignHitRow hit={item} />}
          ListEmptyComponent={<Text style={styles.empty}>Nothing in this campaign says so.</Text>}
        />
      ) : (
        <FlatList
          {...list}
          data={pages}
          ListHeaderComponent={<FolderBar campaign={campaign} open={open} onOpen={setFolder} />}
          keyExtractor={page => page.id}
          renderItem={({ item }) => (
            <Pressable style={styles.row} onPress={() => openPage(item.id)}>
              <Text style={styles.name} numberOfLines={2}>
                {item.name}
              </Text>
              <Text style={[styles.small, styles.about]} numberOfLines={2}>
                {pageAbout(open ? { kind: item.kind } : item)}
              </Text>
            </Pressable>
          )}
          ListEmptyComponent={
            <Text style={styles.empty}>
              {open
                ? kind
                  ? 'No pages of this kind in this folder.'
                  : 'Nothing in this folder yet.'
                : none
                  ? 'A page for each person, place and thing. Write its name in a quest, the session log or another page, and the name is a link by itself. Only you see pages, until you show one.'
                  : 'No pages of this kind.'}
            </Text>
          }
        />
      )}
      <NameModal
        visible={exporting}
        title="Export to a new folder"
        label="The name of the new folder"
        name={safeFileName(campaign.name)}
        save="Choose where…"
        asItIs
        onSave={name => void exportCampaign(campaign, name).catch(reportFailure('export the campaign'))}
        onClose={() => setExporting(false)}
      />
      {picked ? (
        <ImportPages
          campaignId={campaign.id}
          pages={campaign.pages ?? []}
          picked={picked}
          into={open}
          onClose={added => {
            setPicked(null);
            if (added !== undefined) Alert.alert('Pages', added === 1 ? '1 page came in.' : `${added} pages came in.`);
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.bg },
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Colors.surfaceHigh,
    paddingTop: Spacing.xl + 8,
    paddingBottom: Spacing.md,
    paddingHorizontal: Spacing.md,
  },
  title: { flexGrow: 1, fontSize: FontSize.lg, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  action: { color: Colors.gold, fontSize: FontSize.md },
  new: { backgroundColor: Colors.gold, borderRadius: Radius.md, paddingHorizontal: Spacing.md, paddingVertical: 6 },
  newTxt: { color: Colors.bg, fontSize: FontSize.md, fontWeight: FontWeight.bold },
  tools: { paddingHorizontal: Spacing.md, paddingTop: Spacing.sm, gap: Spacing.sm },
  chips: { marginHorizontal: -Spacing.lg }, // the row brings its own side padding
  search: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.sm,
    fontSize: FontSize.md,
    color: Colors.textPrimary,
  },
  list: { paddingHorizontal: Spacing.md, paddingTop: Spacing.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  name: { flex: 1, fontSize: FontSize.md, fontWeight: FontWeight.bold, color: Colors.textPrimary },
  small: { fontSize: FontSize.sm, color: Colors.textDim },
  about: { maxWidth: '45%', textAlign: 'right' }, // a long folder's name leaves room for the page's
  empty: { fontSize: FontSize.md, lineHeight: 23, color: Colors.textDim, marginTop: Spacing.lg },
});
