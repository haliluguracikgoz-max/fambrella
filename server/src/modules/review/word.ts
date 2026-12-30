/** What a tester can write to Tom, in any case of letters, and what he does then. */
const WORDS: ReadonlyMap<string, Word> = new Map([
  ['siren', 'siren'],
  ['sos', 'sos'],
  ['ask', 'ask'],
  ['sor', 'ask'],
  ['go', 'go'],
  ['git', 'go'],
]);
export type Word = 'siren' | 'sos' | 'ask' | 'go';

/** "Sİren!" is a siren as well. Null: something else, or a voice message. */
export function wordIn(text: string | null): Word | null {
  const plain = (text ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replaceAll('ı', 'i')
    .replaceAll(/[^\p{Letter}]/gu, '');
  return WORDS.get(plain) ?? null;
}
