import { normalizePoem, safeUrl, type Poem, type PoetInfo } from './poetry';
export const API = 'https://poetrydb.org';
const cache = new Map<string, unknown>();

async function request(path: string, signal?: AbortSignal, cached = true): Promise<unknown> {
  if (cached && cache.has(path)) return cache.get(path);
  const controller = new AbortController();
  const cancel = () => controller.abort();
  if (signal?.aborted) controller.abort();
  signal?.addEventListener('abort', cancel, { once: true });
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(`${API}/${path}`, { signal: controller.signal });
    if (!response.ok) throw new Error('PoetryDB is unavailable right now. Try again in a moment.');
    const data: unknown = await response.json();
    if (data && typeof data === 'object' && 'status' in data) {
      if (data.status === 404 || data.status === '404') return [];
      throw new Error('PoetryDB could not complete this request. Please try again.');
    }
    if (cached) { if (cache.size >= 40) cache.delete(cache.keys().next().value!); cache.set(path, data); }
    return data;
  } catch (error) {
    if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
    if (error instanceof Error && error.message.startsWith('PoetryDB')) throw error;
    throw new Error('Couldn’t reach PoetryDB. Your saved lines are still available.');
  } finally { clearTimeout(timeout); signal?.removeEventListener('abort', cancel); }
}
function poemsFrom(data: unknown): Poem[] {
  if (!Array.isArray(data)) throw new Error('PoetryDB returned an unreadable response. Try again.');
  const poems = data.map(normalizePoem).filter((poem): poem is Poem => !!poem);
  return [...new Map(poems.map(poem => [poem.id, poem])).values()];
}
export async function randomPoems(signal?: AbortSignal) { return poemsFrom(await request('random/12', signal, false)); }
export async function poemsByAuthor(author: string, signal?: AbortSignal) { return poemsFrom(await request(`author/${encodeURIComponent(author)}:abs`, signal)); }
export async function findPoems(query: string, field: 'title' | 'lines', signal?: AbortSignal) {
  return poemsFrom(await request(`poemcount,${field}/24;${encodeURIComponent(query)}`, signal));
}
export async function fetchPoem(author: string, title: string, signal?: AbortSignal) {
  const poems = poemsFrom(await request(`title/${encodeURIComponent(title)}:abs`, signal));
  return poems.find(poem => poem.author === author && poem.title === title) || null;
}
export async function fetchAuthors(signal?: AbortSignal): Promise<string[]> {
  const data = await request('author', signal) as { authors?: unknown };
  if (!Array.isArray(data.authors) || !data.authors.every(author => typeof author === 'string')) throw new Error('The poet directory is temporarily unavailable.');
  return data.authors;
}
export async function fetchPoetInfo(author: string, signal?: AbortSignal): Promise<PoetInfo | null> {
  const data = await request(`author/${encodeURIComponent(author)}:abs/info`, signal);
  if (!Array.isArray(data)) return null;
  const item = data.find(info => info && typeof info === 'object' && info.name === author);
  if (!item) return null;
  const info: PoetInfo = { name: author };
  for (const key of ['born', 'died', 'nationality', 'period', 'summary'] as const) if (typeof item[key] === 'string') info[key] = item[key];
  if (Number.isFinite(item.poem_count)) info.poem_count = item.poem_count;
  info.sources = Array.isArray(item.sources) ? item.sources.filter((source: { name?: unknown; url?: unknown }) => typeof source.name === 'string' && safeUrl(source.url)) : [];
  return info;
}
