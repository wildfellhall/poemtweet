import { excerptText, featuredExcerpt, hash, makeExcerpt, type Poem, type ReaderState } from './poetry.ts';

const stopwords = new Set(`a an and are as at be been being but by can could did do does for from had has have he her here hers herself him himself his how i if in into is it its itself just let may me might mine more most much must my myself no nor not o of off on once one only or our ours out over own shall she should so some such than that the their theirs them themselves then there these they this those thou though through thus thy thee thine till tis to too twas two unto up us very was we well were what when where which while who whom why will with would ye yet you your yours doth hath art dost tis oh all each every any never ever now still again also upon thereon therein said say says`.split(/\s+/));
function stem(word: string) {
  if (word.length > 5 && word.endsWith('ies')) return word.slice(0, -3) + 'y';
  if (word.length > 4 && word.endsWith('s') && !word.endsWith('ss') && !word.endsWith('us')) return word.slice(0, -1);
  return word;
}
export function terms(text: string) {
  return (text.toLowerCase().replace(/[’']/g, '').match(/[a-z]+/g) || []).filter(word => word.length > 2 && !stopwords.has(word)).map(stem);
}
function frequencies(text: string) {
  const counts = new Map<string, number>();
  for (const word of terms(text)) counts.set(word, (counts.get(word) || 0) + 1);
  return counts;
}
function normalize(vector: Map<string, number>) {
  const length = Math.sqrt([...vector.values()].reduce((sum, value) => sum + value * value, 0));
  return length ? new Map([...vector].map(([term, value]) => [term, value / length])) : vector;
}
function dot(a: Map<string, number>, b: Map<string, number>) {
  let score = 0; for (const [term, value] of a) score += value * (b.get(term) || 0); return score;
}
export function preferenceKey(reader: ReaderState) {
  return JSON.stringify([reader.following.slice().sort(), Object.entries(reader.posts).filter(([, post]) => post.liked).map(([id]) => id).sort()]);
}
export function candidateAuthors(reader: ReaderState) {
  const affinity = new Map<string, number>();
  for (const post of Object.values(reader.posts)) {
    const poem = reader.poems[post.poemId];
    if (post.liked && poem) affinity.set(poem.author, (affinity.get(poem.author) || 0) + 1);
  }
  return [...new Set([...reader.following.slice(-6), ...[...affinity].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([author]) => author)])];
}
export interface Recommendation {
  poem: Poem;
  score: number;
  similarity: number;
  reason: 'followed-poet' | 'liked-poet' | 'related-lines' | 'discovery';
}

// A transparent local ranker: TF-IDF similarity to liked excerpts, explicit follows,
// liked-poet affinity, author diversity, and an exploration slot every fourth post.
// No replies, searches, private drafts, or other people's activity are used.
export function recommend(poems: Poem[], reader: ReaderState, rotation = 0, freshPoems = new Set<string>()): Recommendation[] {
  const candidates = [...new Map(poems.map(poem => [poem.id, poem])).values()];
  if (!candidates.length) return [];
  const likes = Object.values(reader.posts).filter(post => post.liked && reader.poems[post.poemId]);
  const likedTexts = likes.map(post => excerptText(makeExcerpt(reader.poems[post.poemId], post.start, post.end)));
  const documents = candidates.map(poem => frequencies(excerptText(featuredExcerpt(poem))));
  const likedDocuments = likedTexts.map(frequencies);
  const corpus = [...documents, ...likedDocuments];
  const documentFrequency = new Map<string, number>();
  for (const document of corpus) for (const term of document.keys()) documentFrequency.set(term, (documentFrequency.get(term) || 0) + 1);
  const vector = (counts: Map<string, number>) => normalize(new Map([...counts].map(([term, count]) => [term, (1 + Math.log(count)) * (1 + Math.log((1 + corpus.length) / (1 + (documentFrequency.get(term) || 0))))])));
  const taste = new Map<string, number>();
  for (const document of likedDocuments) for (const [term, weight] of vector(document)) taste.set(term, (taste.get(term) || 0) + weight);
  const normalizedTaste = normalize(taste);
  const authorLikes = new Map<string, number>();
  const likedPoems = new Set<string>();
  for (const post of likes) { const author = reader.poems[post.poemId].author; authorLikes.set(author, (authorLikes.get(author) || 0) + 1); likedPoems.add(post.poemId); }
  const followed = new Set(reader.following);
  const rows: Recommendation[] = candidates.map((poem, index) => {
    const similarity = dot(vector(documents[index]), normalizedTaste);
    const follows = followed.has(poem.author);
    const affinity = Math.min(2.4, Math.log2(1 + (authorLikes.get(poem.author) || 0)) * 1.4);
    const discovery = hash(`${poem.id}:${rotation}`) / 4294967295;
    return { poem, similarity, score: 5 * similarity + (follows ? 3 : 0) + affinity + .35 * discovery + (freshPoems.has(poem.id) ? .6 : 0) - (likedPoems.has(poem.id) ? 4 : 0),
      reason: follows ? 'followed-poet' : affinity ? 'liked-poet' : similarity > .08 ? 'related-lines' : 'discovery' };
  });
  const remaining = rows.slice(); const ranked: Recommendation[] = [];
  const authorCounts = new Map<string, number>();
  while (remaining.length) {
    // Avoid adjacent posts by one poet whenever a different poet is available.
    const lastAuthor = ranked.at(-1)?.poem.author;
    const different = remaining.filter(row => row.poem.author !== lastAuthor);
    let pool = different.length ? different : remaining;
    if (ranked.length % 4 === 3) {
      const discovery = pool.filter(row => !followed.has(row.poem.author) && !authorLikes.has(row.poem.author) && !likedPoems.has(row.poem.id));
      if (discovery.length) pool = discovery;
    }
    const best = pool.reduce((winner, row) => {
      const score = row.score - (authorCounts.get(row.poem.author) || 0) * .8;
      const winnerScore = winner.score - (authorCounts.get(winner.poem.author) || 0) * .8;
      return score > winnerScore ? row : winner;
    });
    ranked.push(best); authorCounts.set(best.poem.author, (authorCounts.get(best.poem.author) || 0) + 1);
    remaining.splice(remaining.indexOf(best), 1);
  }
  return ranked;
}
