// src/components/campaign/PageEditor.tsx
// A page's own form. It keeps what is typed until the screen saves it (app/dm/page/[id].tsx).
import { StyleSheet, Text, View } from 'react-native';
import type { PageEdits } from '../../store/campaignPages';
import { Colors, FontSize, FontWeight, Radius, Spacing } from '../../theme';
import { Pressable, TextInput } from '../AccessibleControls';
import { FilterChipRow } from '../FilterChipRow';
import { NAME_INPUT } from '../nameInput';
import { pickPicture } from '../pickPicture';
import { PAGE_KINDS } from './CampaignHits';
import { FolderChoice } from './PageFolders';
import { FramedPicture, PagePicture } from './PagePicture';

export const PICTURE_SIDE = 2048; // a map is read up close
export const PICTURE_BYTES = 2 * 1024 * 1024;

/** What the form holds: `also` as it is typed, and a picture just picked, which is kept when the page is saved. */
export type PageForm = Omit<PageEdits, 'also'> & { also: string; newPicture?: string };

export const formOf = (page: PageEdits): PageForm => ({ ...page, also: (page.also ?? []).join(', ') });
export const editsOf = ({ newPicture: _picture, also, ...edits }: PageForm): PageEdits => ({
  ...edits,
  also: also
    .split(',')
    .map(name => name.trim())
    .filter(Boolean),
});

export function PageEditor({
  form,
  folders,
  onChange,
}: {
  form: PageForm;
  folders: readonly string[];
  onChange: (form: PageForm) => void;
}) {
  const hasPicture = !!(form.newPicture ?? form.picture);
  const choosePicture = async () => {
    const newPicture = await pickPicture(false, PICTURE_SIDE, PICTURE_BYTES);
    if (newPicture) onChange({ ...form, newPicture });
  };
  return (
    <View style={styles.form}>
      <Text style={styles.label}>Name</Text>
      <TextInput
        {...NAME_INPUT}
        style={styles.input}
        value={form.name}
        onChangeText={name => onChange({ ...form, name })}
        accessibilityLabel="Name"
        testID="page-name"
      />
      <View style={styles.chips}>
        <FilterChipRow options={PAGE_KINDS} value={form.kind} onChange={kind => kind && onChange({ ...form, kind })} />
      </View>
      <Text style={styles.label}>Folder</Text>
      <FolderChoice folders={folders} value={form.folder ?? ''} onChange={folder => onChange({ ...form, folder })} />
      <Text style={styles.label}>Other names, with commas between</Text>
      <TextInput
        {...NAME_INPUT}
        style={styles.input}
        value={form.also}
        onChangeText={also => onChange({ ...form, also })}
        accessibilityLabel="Other names, with commas between"
        testID="page-also"
      />
      <Text style={styles.label}>Your text, only for you</Text>
      <TextInput
        style={[styles.input, styles.long]}
        value={form.text}
        onChangeText={text => onChange({ ...form, text })}
        accessibilityLabel="Your text, only for you"
        multiline
        textAlignVertical="top"
        testID="page-text"
      />
      <Text style={styles.label}>What the players may know</Text>
      <TextInput
        style={[styles.input, styles.short]}
        value={form.forPlayers ?? ''}
        onChangeText={forPlayers => onChange({ ...form, forPlayers })}
        accessibilityLabel="What the players may know"
        multiline
        textAlignVertical="top"
        testID="page-for-players"
      />
      {form.newPicture ? (
        <FramedPicture uri={form.newPicture} label={form.name} />
      ) : form.picture ? (
        <PagePicture name={form.picture} label={form.name} />
      ) : null}
      <View style={styles.links}>
        <Pressable onPress={() => void choosePicture()} hitSlop={8}>
          <Text style={styles.link}>{hasPicture ? 'Change the picture…' : 'Add a picture…'}</Text>
        </Pressable>
        {hasPicture ? (
          <Pressable onPress={() => onChange({ ...form, picture: '', newPicture: undefined })} hitSlop={8}>
            <Text style={styles.link}>Remove the picture</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: Spacing.sm },
  chips: { marginHorizontal: -Spacing.lg }, // the row brings its own side padding
  label: { fontSize: FontSize.sm, color: Colors.textSecondary, marginTop: Spacing.sm },
  input: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: Spacing.sm,
    fontSize: FontSize.md,
    color: Colors.textPrimary,
  },
  long: { minHeight: 220 },
  short: { minHeight: 90 },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.lg, marginTop: Spacing.xs },
  link: { color: Colors.gold, fontSize: FontSize.md, fontWeight: FontWeight.bold, paddingVertical: Spacing.xs },
});
