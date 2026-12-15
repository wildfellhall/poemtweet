export interface Poem {
  id: string;
  title: string;
  author: string;
  lines: string[];
  linecount: number;
  source?: { name: string; url: string };
}
export interface Excerpt { id: string; poem: Poem; start: number; end: number }
export interface Reply { id: string; text: string; createdAt: number }
export interface SavedPost {
  poemId: string; start: number; end: number; liked: boolean; bookmarked: boolean;
  replies: Reply[]; updatedAt: number;
}
export interface ReaderState {
  version: 1;
  poems: Record<string, Poem>;
  posts: Record<string, SavedPost>;
  following: string[];
  name: string;
}
export interface PoetInfo {
  name: string; born?: string; died?: string; nationality?: string; period?: string;
  summary?: string; poem_count?: number; sources?: { name: string; url: string }[];
}
export const STORAGE_KEY = 'poemtweet.reader.v1';
export const emptyReader = (): ReaderState => ({ version: 1, poems: {}, posts: {}, following: [], name: 'You' });
export function hash(text: string) {
  let value = 2166136261;
  for (const char of text) value = Math.imul(value ^ char.charCodeAt(0), 16777619);
  return value >>> 0;
}
export function poemId(author: string, title: string) { return `${author}\u001f${title}`; }
export function safeUrl(url: unknown): string | undefined {
  if (typeof url !== 'string') return undefined;
  try { const value = new URL(url); return value.protocol === 'https:' || value.protocol === 'http:' ? value.href : undefined; } catch { return undefined; }
}
export function normalizePoem(value: unknown): Poem | null {
  if (!value || typeof value !== 'object') return null;
  const p = value as Record<string, unknown>;
  if (typeof p.title !== 'string' || typeof p.author !== 'string' || !p.title.trim() || !p.author.trim() ||
      !Array.isArray(p.lines) || !p.lines.length || !p.lines.every(line => typeof line === 'string') || !p.lines.some(line => line.trim())) return null;
  const poem: Poem = { id: poemId(p.author, p.title), title: p.title, author: p.author, lines: p.lines, linecount: p.lines.filter(line => line.trim()).length };
  if (p.source && typeof p.source === 'object') {
    const source = p.source as Record<string, unknown>;
    const url = safeUrl(source.url);
    if (typeof source.name === 'string' && url) poem.source = { name: source.name, url };
  }
  return poem;
}
export function makeExcerpt(poem: Poem, start: number, end: number): Excerpt {
  const first = Math.max(0, Math.min(poem.lines.length - 1, Math.floor(start)));
  const last = Math.max(first + 1, Math.min(poem.lines.length, Math.floor(end)));
  return { id: `${poem.id}\u001f${first}:${last}`, poem, start: first, end: last };
}
// Work only with consecutive, untouched source lines. Stanza breaks remain meaningful.
export function excerptsFor(poem: Poem): Excerpt[] {
  const excerpts: Excerpt[] = [];
  let start = 0;
  while (start < poem.lines.length) {
    if (!poem.lines[start].trim()) { start++; continue; }
    let stop = start;
    while (stop < poem.lines.length && poem.lines[stop].trim()) stop++;
    for (let cursor = start; cursor < stop;) {
      const left = stop - cursor;
      let count = left <= 4 ? left : left === 5 ? 3 : 4;
      // Where possible, end a short excerpt at a sentence or clause boundary.
      if (left > 5) {
        for (let offset = 2; offset <= count; offset++) {
          if (/[.!?;][”’"']?$/.test(poem.lines[cursor + offset - 1].trim()) && left - offset !== 1) { count = offset; break; }
        }
      }
      excerpts.push(makeExcerpt(poem, cursor, cursor + count)); cursor += count;
    }
    start = stop;
  }
  return excerpts;
}
export function featuredExcerpt(poem: Poem): Excerpt {
  const choices = excerptsFor(poem);
  const balanced = choices.filter(excerpt => excerpt.end - excerpt.start >= 2 && excerpt.poem.lines.slice(excerpt.start, excerpt.end).join('\n').length <= 400);
  const pool = balanced.length ? balanced : choices;
  return pool[hash(poem.id) % pool.length];
}
export function excerptText(excerpt: Excerpt) { return excerpt.poem.lines.slice(excerpt.start, excerpt.end).join('\n'); }
export function lineLabel(excerpt: Excerpt) {
  const first = excerpt.poem.lines.slice(0, excerpt.start).filter(line => line.trim()).length + 1;
  const last = first + excerpt.poem.lines.slice(excerpt.start, excerpt.end).filter(line => line.trim()).length - 1;
  return first === last ? `Line ${first}` : `Lines ${first}–${last}`;
}
export function authorHandle(author: string) { return '@' + author.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ''); }
export function authorPath(author: string) { return `#/poet/${encodeURIComponent(author)}`; }
export function poemPath(excerpt: Excerpt) {
  return '#/poem?' + new URLSearchParams({ author: excerpt.poem.author, title: excerpt.poem.title, start: String(excerpt.start), end: String(excerpt.end) });
}
export function authorTimeline(poems: Poem[]) {
  const groups = poems.map(excerptsFor);
  const result: Excerpt[] = [];
  const max = Math.max(0, ...groups.map(group => group.length));
  for (let i = 0; i < max; i++) for (const group of groups) if (group[i]) result.push(group[i]);
  return result;
}
export function patchPost(state: ReaderState, excerpt: Excerpt, patch: Partial<SavedPost>): ReaderState {
  const existing = state.posts[excerpt.id] || { poemId: excerpt.poem.id, start: excerpt.start, end: excerpt.end, liked: false, bookmarked: false, replies: [], updatedAt: 0 };
  return { ...state, poems: { ...state.poems, [excerpt.poem.id]: excerpt.poem }, posts: { ...state.posts, [excerpt.id]: { ...existing, ...patch, updatedAt: Date.now() } } };
}
export function savedExcerpts(state: ReaderState, kind: 'bookmarked' | 'liked' | 'replied') {
  return Object.values(state.posts).filter(post => (kind === 'replied' ? post.replies.length > 0 : post[kind]) && state.poems[post.poemId]).sort((a, b) => b.updatedAt - a.updatedAt).map(post => makeExcerpt(state.poems[post.poemId], post.start, post.end));
}
export function validateReader(value: unknown): value is ReaderState {
  if (!value || typeof value !== 'object') return false;
  const s = value as ReaderState;
  return s.version === 1 && typeof s.name === 'string' && Array.isArray(s.following) && s.following.every(name => typeof name === 'string') &&
    !!s.poems && typeof s.poems === 'object' && Object.values(s.poems).every(poem => normalizePoem(poem)?.id === poem.id) &&
    !!s.posts && typeof s.posts === 'object' && Object.entries(s.posts).every(([id, post]) => {
      const poem = s.poems[post.poemId];
      return !!poem && Number.isInteger(post.start) && Number.isInteger(post.end) && post.start >= 0 && post.end > post.start && post.end <= poem.lines.length &&
        makeExcerpt(poem, post.start, post.end).id === id && typeof post.liked === 'boolean' && typeof post.bookmarked === 'boolean' && Number.isFinite(post.updatedAt) &&
        Array.isArray(post.replies) && post.replies.every(reply => typeof reply.id === 'string' && typeof reply.text === 'string' && Number.isFinite(reply.createdAt));
    });
}
export function readReader(): ReaderState {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return emptyReader();
  const state: unknown = JSON.parse(raw);
  if (!validateReader(state)) throw new Error('Your saved reading data could not be opened. It has not been changed.');
  return state;
}
const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' });
export function characterCount(value: string) { return Array.from(segmenter.segment(value)).length; }
