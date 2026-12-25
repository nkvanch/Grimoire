// src/components/campaign/PageFolders.tsx
// The folders the DM made for a campaign's pages: picking one to look into, making, renaming and deleting one, and putting a page in one.
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { foldersOf } from '../../engine/campaignPages';
import type { Campaign } from '../../engine/types';
import { addPageFolder, removePageFolder, renamePageFolder } from '../../store/campaignPages';
import { Colors, FontSize, FontWeight, Spacing } from '../../theme';
import { Alert, reportFailure } from '../../utils/alert';
import { Pressable } from '../AccessibleControls';
import { FilterChipRow } from '../FilterChipRow';
import { NameModal } from '../NameModal';

function FolderLink({ text, onPress, testID }: { text: string; onPress: () => void; testID: string }) {
  return (
    <Pressable onPress={onPress} hitSlop={8} testID={testID}>
      <Text style={styles.link}>{text}</Text>
    </Pressable>
  );
}

const NAME_IT = { label: 'The name of the folder', name: '', save: 'Create', title: 'New folder' };

/** Above the list of pages; `open` is the folder looked into, '' for every page. */
export function FolderBar({ campaign, open, onOpen }: { campaign: Campaign; open: string; onOpen: (folder: string) => void }) {
  const [naming, setNaming] = useState<'new' | 'rename' | null>(null);
  const folders = foldersOf(campaign);
  const name = (typed: string) =>
    void (naming === 'rename' ? renamePageFolder(campaign.id, open, typed) : addPageFolder(campaign.id, typed)).then(
      onOpen,
      reportFailure(naming === 'rename' ? 'rename the folder' : 'make the folder'),
    );
  const askDelete = () => {
    const inside = (campaign.pages ?? []).filter(p => p.folder === open).length;
    const stays = inside === 1 ? 'The page in it stays, in no folder.' : `The ${inside} pages in it stay, in no folder.`;
    Alert.alert(`Delete the folder “${open}”?`, inside === 0 ? 'There is nothing in it.' : stays, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => void removePageFolder(campaign.id, open).then(() => onOpen(''), reportFailure('delete the folder')),
      },
    ]);
  };
  return (
    <View style={styles.bar}>
      <View style={styles.chips}>
        <FilterChipRow
          options={[{ id: '', label: 'All pages' }, ...folders.map(f => ({ id: f, label: f }))]}
          value={open}
          onChange={f => onOpen(f ?? '')}
        />
      </View>
      <View style={styles.links}>
        <FolderLink text="New folder" onPress={() => setNaming('new')} testID="folder-new" />
        {open ? <FolderLink text="Rename folder" onPress={() => setNaming('rename')} testID="folder-rename" /> : null}
        {open ? <FolderLink text="Delete folder" onPress={askDelete} testID="folder-delete" /> : null}
      </View>
      <NameModal
        {...NAME_IT}
        {...(naming === 'rename' ? { title: 'Rename folder', name: open, save: 'Save' } : {})}
        visible={naming !== null}
        onSave={name}
        onClose={() => setNaming(null)}
      />
    </View>
  );
}

/** In a page's form: which folder it is in. A new one is made when the page is saved. */
export function FolderChoice({
  folders,
  value,
  onChange,
}: {
  folders: readonly string[];
  value: string;
  onChange: (folder: string) => void;
}) {
  const [naming, setNaming] = useState(false);
  const all = value && !folders.includes(value) ? [...folders, value] : folders;
  return (
    <>
      <View style={styles.chips}>
        <FilterChipRow
          options={[{ id: '', label: 'No folder' }, ...all.map(f => ({ id: f, label: f }))]}
          value={value}
          onChange={f => onChange(f ?? '')}
        />
      </View>
      <View style={styles.links}>
        <FolderLink text="New folder" onPress={() => setNaming(true)} testID="page-new-folder" />
      </View>
      <NameModal {...NAME_IT} visible={naming} onSave={onChange} onClose={() => setNaming(false)} />
    </>
  );
}

const styles = StyleSheet.create({
  bar: { paddingBottom: Spacing.sm },
  chips: { marginHorizontal: -Spacing.lg }, // the row brings its own side padding
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.lg },
  link: { color: Colors.gold, fontSize: FontSize.md, fontWeight: FontWeight.bold, paddingVertical: Spacing.xs },
});
