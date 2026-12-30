/** What a tester can write to Tom, in any case of letters, and what he does then. */
const WORDS = { siren: 'siren', sos: 'sos', ask: 'ask', sor: 'ask', go: 'go', git: 'go' } as const;
export type Word = (typeof WORDS)[keyof typeof WORDS];

/** "Sİren!" is a siren as well. Null: something else, or a voice message. */
export function wordIn(text: string | null): Word | null {
  const plain = (text ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replaceAll('ı', 'i')
    .replaceAll(/[^\p{Letter}]/gu, '');
  return plain in WORDS ? WORDS[plain as keyof typeof WORDS] : null;
}
