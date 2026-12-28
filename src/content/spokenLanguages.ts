// The languages a people, a subrace or a background speaks: named in its record by name, given to the character by id.
import { allLanguages } from './vocabulary';
import type { Background, ChoiceDefinition, Race, Subrace } from '../engine/types';

/** The ids of the languages named. One the vocabulary does not know (a people's own tongue, a homebrew one) is given under its own name;
 *  "One extra language of your choice" is no language: the record asks for it with a choice. */
export function spokenLanguageIds(names: readonly string[]): string[] {
  const known = new Map(allLanguages().map(l => [l.name.toLowerCase(), l.id]));
  const ids = names
    .flatMap(text => text.split(/,|&|\band\b/i))
    .map(name => name.trim().toLowerCase())
    .filter(name => name && !/\b(choice|choose|any|languages?|none)\b/.test(name))
    .map(name => known.get(name) ?? name.replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_|_$/g, ''));
  return [...new Set(ids)].filter(Boolean);
}

/** What a race and its chosen subrace speak and ask for. A subrace that names its languages names all of them: they stand in place of the
 *  race's, its free pick included. */
export function spokenLanguagesOf(
  race: Pick<Race, 'languages' | 'pendingChoices'>,
  subrace?: Pick<Subrace, 'languages' | 'pendingChoices'> | null,
): {
  names: string[];
  pendingChoices: ChoiceDefinition[];
} {
  const own = subrace?.languages;
  return {
    names: own ?? race.languages ?? [],
    pendingChoices: [...(race.pendingChoices ?? []).filter(c => !own || c.kind !== 'language'), ...(subrace?.pendingChoices ?? [])],
  };
}

/** A background made in the builder before languages were given has them only in its saved draft. */
export function backgroundLanguages(bg: Background): string[] {
  const drafted = bg.homebrewDraft?.languages;
  return bg.languages ?? (typeof drafted === 'string' ? [drafted] : []);
}
