// src/components/campaign/PageText.tsx
// Writing with the campaign's pages linked in it: a page's Markdown drawn (engine/pageText.ts), or one plain text (a quest, a log entry).
import { useMemo } from 'react';
import { StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';
import { useRouter } from 'expo-router';
import { linkParts } from '../../engine/campaignPages';
import { textBlocks, type Span, type TextBlock } from '../../engine/pageText';
import type { CampaignPage } from '../../engine/types';
import { Colors, Fonts, FontSize, FontWeight, Radius, Spacing } from '../../theme';
import { ScrollView } from '../Lists';

const NO_PAGES: readonly CampaignPage[] = [];

/** Opens a page of the open campaign. */
export function useOpenPage(): (id: string) => void {
  const router = useRouter();
  return id => router.push({ pathname: '/dm/page/[id]', params: { id } });
}

/** A text as it was typed, on one Text, with the names of pages as links. */
export function LinkedText({
  text,
  pages,
  style,
  lines,
}: {
  text: string;
  pages?: readonly CampaignPage[];
  style?: StyleProp<TextStyle>;
  lines?: number;
}) {
  const open = useOpenPage();
  const parts = useMemo(() => linkParts(text, pages ?? NO_PAGES), [text, pages]);
  return (
    <Text style={style} numberOfLines={lines}>
      {parts.map(({ text: words, pageId }, i) =>
        pageId ? (
          <Text key={i} style={styles.link} accessibilityRole="link" onPress={() => open(pageId)}>
            {words}
          </Text>
        ) : (
          words
        ),
      )}
    </Text>
  );
}

function Spans({ spans }: { spans: readonly Span[] }) {
  const open = useOpenPage();
  return spans.map(({ text, bold, italic, pageId }, i) => (
    <Text
      key={i}
      style={[bold && styles.bold, italic && styles.italic, !!pageId && styles.link]}
      accessibilityRole={pageId ? 'link' : undefined}
      onPress={pageId ? () => open(pageId) : undefined}
    >
      {text}
    </Text>
  ));
}

/** The rows of one table; one of more columns than a phone has room for scrolls sideways. */
function Table({ rows, large }: { rows: readonly TextBlock[]; large: boolean }) {
  const columns = Math.max(...rows.map(r => r.cells.length));
  const wide = columns > 3;
  const table = (
    <View style={styles.table}>
      {rows.map((row, r) => (
        <View key={r} style={[styles.row, r > 0 && styles.rowLine]}>
          {Array.from({ length: columns }, (_, c) => (
            <Text key={c} style={[styles.cell, large && styles.cellLarge, wide ? styles.cellWide : styles.cellShared]}>
              <Spans spans={row.cells[c] ?? []} />
            </Text>
          ))}
        </View>
      ))}
    </View>
  );
  return wide ? <ScrollView horizontal>{table}</ScrollView> : table;
}

function Block({ block, large }: { block: TextBlock; large: boolean }) {
  const words = [styles.words, large && styles.wordsLarge];
  const spans = <Spans spans={block.cells[0] ?? []} />;
  if (block.kind === 'rule') return <View style={styles.rule} />;
  if (block.kind === 'heading')
    return (
      <Text style={[styles.heading, large ? styles.headingLarge : block.level > 2 && styles.headingSmall]} accessibilityRole="header">
        {spans}
      </Text>
    );
  if (block.kind === 'item')
    return (
      <View style={[styles.item, { paddingLeft: block.level * Spacing.md }]}>
        <Text style={[words, styles.mark]}>{block.mark}</Text>
        <Text style={[words, styles.itemWords]}>{spans}</Text>
      </View>
    );
  return <Text style={[words, block.kind === 'quote' && styles.quote, block.kind === 'code' && styles.code]}>{spans}</Text>;
}

/** A page's own text. Without `pages` nothing in it is a link, as on the screen the players see, where it is `large` to be read across a table. */
export function PageText({
  text,
  pages = NO_PAGES,
  selfId,
  large = false,
}: {
  text: string;
  pages?: readonly CampaignPage[];
  selfId?: string;
  large?: boolean;
}) {
  // rows that follow each other are one table, whose columns share their widths
  const groups = useMemo(() => {
    const out: TextBlock[][] = [];
    for (const block of textBlocks(text, pages, selfId)) {
      const last = out[out.length - 1];
      if (last && !block.gap && block.kind === 'row' && last[0].kind === 'row') last.push(block);
      else out.push([block]);
    }
    return out;
  }, [text, pages, selfId]);
  return (
    <View>
      {groups.map((group, i) => (
        <View key={i} style={i > 0 && (group[0].gap || group[0].kind === 'heading') ? styles.gap : i > 0 && styles.close}>
          {group[0].kind === 'row' ? <Table rows={group} large={large} /> : <Block block={group[0]} large={large} />}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  link: { color: Colors.gold },
  bold: { fontWeight: FontWeight.bold },
  italic: { fontStyle: 'italic' },
  gap: { marginTop: Spacing.md },
  close: { marginTop: Spacing.xs },
  words: { fontSize: FontSize.md, lineHeight: 23, color: Colors.textPrimary },
  wordsLarge: { fontSize: FontSize.xl, lineHeight: 32, fontFamily: Fonts.text }, // this size is a title's elsewhere
  heading: { fontSize: FontSize.xl, fontFamily: Fonts.display, color: Colors.textPrimary },
  headingLarge: { fontSize: FontSize.xxl },
  headingSmall: { fontSize: FontSize.lg },
  item: { flexDirection: 'row', gap: Spacing.sm },
  mark: { minWidth: Spacing.md, color: Colors.textDim },
  itemWords: { flex: 1 },
  quote: { paddingLeft: Spacing.md, fontStyle: 'italic', color: Colors.textSecondary },
  code: { fontSize: FontSize.sm, color: Colors.textSecondary },
  rule: { height: 1, backgroundColor: Colors.border, marginVertical: Spacing.sm },
  table: { backgroundColor: Colors.surface, borderRadius: Radius.md },
  row: { flexDirection: 'row', paddingHorizontal: Spacing.sm },
  rowLine: { borderTopWidth: 1, borderTopColor: Colors.border },
  cell: { fontSize: FontSize.sm, lineHeight: 19, color: Colors.textPrimary, paddingVertical: Spacing.sm, paddingRight: Spacing.sm },
  cellLarge: { fontSize: FontSize.lg, lineHeight: 26 },
  cellShared: { flex: 1 },
  cellWide: { width: 130 },
});
