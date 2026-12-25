// src/components/campaign/ImportPages.tsx
// Markdown or text files taken in as pages: say where a page starts, see the pages, leave out what is not wanted.
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { headingCounts, pagesFromMarkdown, type ImportedPage } from '../../engine/campaignMarkdown';
import type { PickedCampaignFiles } from '../../io/campaignFiles';
import type { CampaignPage } from '../../engine/types';
import { importPages } from '../../store/campaignPages';
import { Colors, Fonts, FontSize, FontWeight, Radius, Spacing } from '../../theme';
import { reportFailure } from '../../utils/alert';
import { Pressable } from '../AccessibleControls';
import { Modal } from '../AppModal';
import { FilterChipRow } from '../FilterChipRow';
import { FlatList } from '../Lists';
import { shrinkPicture } from '../pickPicture';
import { pageAbout } from './CampaignHits';
import { PICTURE_BYTES, PICTURE_SIDE } from './PageEditor';

type Level = '0' | '1' | '2' | '3';
type Row = { page: ImportedPage; here: boolean };

/** Several files are already in pieces; one long one starts at the heading it uses most. */
function firstLevel(documents: PickedCampaignFiles['documents'], counts: readonly number[]): Level {
  const most = Math.max(...counts);
  return documents.length > 1 || most === 0 ? '0' : (String(counts.indexOf(most) + 1) as Level);
}

export function ImportPages({
  campaignId,
  pages,
  picked,
  into,
  onClose,
}: {
  campaignId: string;
  pages: readonly CampaignPage[];
  picked: PickedCampaignFiles;
  /** The folder for the pages that name none themselves, '' for no folder. */
  into: string;
  onClose: (added?: number) => void;
}) {
  const { documents } = picked;
  const counts = useMemo(() => [0, 1, 2].map(i => documents.reduce((sum, d) => sum + headingCounts(d.text)[i], 0)), [documents]);
  const [level, setLevel] = useState<Level>(() => firstLevel(documents, counts));
  const [leftOut, setLeftOut] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const rows = useMemo(() => {
    const here = new Set(pages.map(p => p.name.toLowerCase()));
    return documents
      .flatMap(d => pagesFromMarkdown(d.text, Number(level), d.title))
      .map((page): Row => {
        const known = here.has(page.name.toLowerCase());
        here.add(page.name.toLowerCase()); // a name in two files: the first one is taken
        return { page, here: known };
      });
  }, [documents, pages, level]);
  const coming = rows.filter(r => !r.here && !leftOut.has(r.page.name)).map(r => r.page);

  const toggle = (name: string) => {
    const next = new Set(leftOut);
    if (!next.delete(name)) next.add(name);
    setLeftOut(next);
  };
  const bringIn = async () => {
    setBusy(true);
    try {
      const pictures = new Map<string, string>();
      for (const { name, uri } of picked.pictures) {
        if (!coming.some(p => p.picture === name)) continue;
        const small = await shrinkPicture({ uri }, PICTURE_SIDE, PICTURE_BYTES);
        if (small) pictures.set(name, small);
      }
      onClose(await importPages(campaignId, coming, pictures, into));
    } catch (e) {
      reportFailure('bring the pages in')(e);
      setBusy(false);
    }
  };

  const levels = [
    { id: '0' as const, label: documents.length > 1 ? `Each file (${documents.length})` : 'The whole file' },
    ...(['1', '2', '3'] as const).filter((_, i) => counts[i] > 0).map(id => ({ id, label: `Heading ${id} (${counts[Number(id) - 1]})` })),
  ];
  return (
    <Modal visible transparent animationType="slide" onRequestClose={() => onClose()}>
      <View style={styles.backdrop}>
        <View style={styles.sheet} testID="import-pages">
          <Text style={styles.title}>Bring in pages</Text>
          {levels.length > 1 ? <Text style={styles.small}>A page starts at</Text> : null}
          <View style={styles.chips}>
            <FilterChipRow options={levels} value={level} onChange={next => next && setLevel(next)} />
          </View>
          <FlatList
            style={styles.list}
            data={rows}
            keyExtractor={(_, i) => String(i)}
            renderItem={({ item: { page, here } }) => {
              const taken = !here && !leftOut.has(page.name);
              return (
                <Pressable
                  style={styles.row}
                  disabled={here}
                  onPress={() => toggle(page.name)}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: taken, disabled: here }}
                >
                  <Text style={[styles.mark, taken && styles.markTaken]}>{taken ? '☑' : '☐'}</Text>
                  <View style={styles.words}>
                    <Text style={[styles.name, !taken && styles.nameOut]}>{page.name}</Text>
                    <Text style={styles.small}>
                      {here ? 'Here already, left as it is' : pageAbout({ ...page, folder: page.folder || into })}
                    </Text>
                  </View>
                </Pressable>
              );
            }}
          />
          <View style={styles.buttons}>
            <Pressable style={styles.cancel} onPress={() => onClose()} disabled={busy}>
              <Text style={styles.cancelTxt}>Cancel</Text>
            </Pressable>
            <Pressable
              style={[styles.go, (busy || coming.length === 0) && styles.off]}
              onPress={() => void bringIn()}
              disabled={busy || coming.length === 0}
              testID="import-go"
            >
              <Text style={styles.goTxt}>{coming.length === 1 ? 'Bring in 1 page' : `Bring in ${coming.length} pages`}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: '#000000bb', justifyContent: 'flex-end' },
  chips: { marginHorizontal: -Spacing.lg }, // the row brings its own side padding
  sheet: {
    height: '88%',
    backgroundColor: Colors.surfaceHigh,
    borderTopLeftRadius: Radius.lg,
    borderTopRightRadius: Radius.lg,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  title: { fontSize: FontSize.xl, fontFamily: Fonts.display, color: Colors.textPrimary },
  small: { fontSize: FontSize.sm, color: Colors.textDim },
  list: { flex: 1 },
  row: {
    flexDirection: 'row',
    gap: Spacing.sm,
    paddingVertical: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  mark: { fontSize: FontSize.lg, color: Colors.textDim },
  markTaken: { color: Colors.gold },
  words: { flex: 1 },
  name: { fontSize: FontSize.md, color: Colors.textPrimary },
  nameOut: { color: Colors.textDim },
  buttons: { flexDirection: 'row', gap: Spacing.sm },
  cancel: { flex: 1, padding: Spacing.md, alignItems: 'center' },
  cancelTxt: { fontSize: FontSize.md, color: Colors.textSecondary },
  go: { flex: 2, padding: Spacing.md, alignItems: 'center', backgroundColor: Colors.gold, borderRadius: Radius.md },
  goTxt: { fontSize: FontSize.md, fontWeight: FontWeight.bold, color: Colors.bg },
  off: { opacity: 0.4 },
});
