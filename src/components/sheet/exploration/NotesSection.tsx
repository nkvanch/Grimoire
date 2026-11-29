import { useState } from 'react';
import { View, Text } from 'react-native';
import { Pressable, TextInput } from '../../AccessibleControls';
import { Colors } from '../../../theme';
import { styles } from './tabExplorationStyles';

type NoteCategory = 'objectives' | 'npcs' | 'clues' | 'locations';
export type StructuredNotes = { scratch: string; objectives: string[]; npcs: string[]; clues: string[]; locations: string[] };

// ── Notes & clues ────────────────────────────────────────────────────────────
const NOTE_CATEGORIES: { key: NoteCategory; label: string }[] = [
  { key: 'objectives', label: 'Objectives' },
  { key: 'npcs', label: 'NPCs' },
  { key: 'clues', label: 'Clues' },
  { key: 'locations', label: 'Locations' },
];

export function NotesSection({ notes, onChange }: { notes: StructuredNotes; onChange: (n: StructuredNotes) => void }) {
  const [drafts, setDrafts] = useState<Record<NoteCategory, string>>({ objectives: '', npcs: '', clues: '', locations: '' });
  const [scratch, setScratch] = useState(notes.scratch);

  function addItem(cat: NoteCategory) {
    const v = drafts[cat].trim();
    if (!v) return;
    onChange({ ...notes, [cat]: [...notes[cat], v] });
    setDrafts(d => ({ ...d, [cat]: '' }));
  }
  function removeItem(cat: NoteCategory, idx: number) {
    onChange({ ...notes, [cat]: notes[cat].filter((_, i) => i !== idx) });
  }

  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>NOTES & CLUES</Text>
      {NOTE_CATEGORIES.map(({ key, label }) => (
        <View key={key} style={styles.noteCat}>
          <Text style={styles.noteCatLabel}>{label}</Text>
          {notes[key].map((item, idx) => (
            <View key={idx} style={styles.noteItem}>
              <Text style={styles.noteItemTxt}>• {item}</Text>
              <Pressable hitSlop={8} onPress={() => removeItem(key, idx)}>
                <Text style={styles.noteX}>✕</Text>
              </Pressable>
            </View>
          ))}
          <View style={styles.noteInputRow}>
            <TextInput
              style={styles.noteInput}
              value={drafts[key]}
              onChangeText={t => setDrafts(d => ({ ...d, [key]: t }))}
              placeholder={`Add ${label.toLowerCase()}…`}
              placeholderTextColor={Colors.textDim}
              onSubmitEditing={() => addItem(key)}
            />
            <Pressable style={styles.noteAddBtn} onPress={() => addItem(key)}>
              <Text style={styles.noteAddTxt}>+</Text>
            </Pressable>
          </View>
        </View>
      ))}
      {/* Free-text scratch */}
      <Text style={styles.noteCatLabel}>Scratch</Text>
      <TextInput
        style={[styles.noteInput, styles.scratchInput]}
        value={scratch}
        onChangeText={setScratch}
        onBlur={() => onChange({ ...notes, scratch })}
        placeholder="Anything else…"
        placeholderTextColor={Colors.textDim}
        multiline
        textAlignVertical="top"
      />
    </View>
  );
}
