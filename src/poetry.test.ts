import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { authorTimeline, emptyReader, excerptText, excerptsFor, featuredExcerpt, lineLabel, makeExcerpt, normalizePoem, patchPost, poemPath, safeUrl, savedExcerpts, validateReader, type Poem } from './poetry.ts';
const source = JSON.parse(readFileSync(new URL('./seed-poems.json', import.meta.url), 'utf8'));
const poems: Poem[] = source.map(normalizePoem).filter(Boolean);

test('the attributed starter collection preserves PoetryDB wording and lines exactly', () => {
  assert.equal(poems.length, source.length);
  assert.ok(poems.length >= 10);
  poems.forEach((poem, index) => assert.deepEqual(poem.lines, source[index].lines));
  assert.equal(new Set(poems.map(poem => poem.id)).size, poems.length);
});
test('every excerpt consists of contiguous source lines and respects stanza boundaries', () => {
  for (const poem of poems) for (const excerpt of excerptsFor(poem)) {
    assert.equal(excerptText(excerpt), poem.lines.slice(excerpt.start, excerpt.end).join('\n'));
    assert.ok(excerpt.end - excerpt.start >= 1 && excerpt.end - excerpt.start <= 4);
    assert.ok(poem.lines.slice(excerpt.start, excerpt.end).every(line => line.trim()));
  }
});
test('long stanzas split into two-to-four-line posts without orphaning a single final line', () => {
  for (let size = 2; size <= 40; size++) {
    const poem = normalizePoem({ author: 'Fixture', title: `Stanza ${size}`, lines: Array.from({ length: size }, (_, i) => `Line ${i + 1}`) })!;
    const excerpts = excerptsFor(poem);
    assert.ok(excerpts.every(excerpt => excerpt.end - excerpt.start >= 2 && excerpt.end - excerpt.start <= 4));
    assert.deepEqual(excerpts.flatMap(excerpt => poem.lines.slice(excerpt.start, excerpt.end)), poem.lines);
  }
});
test('featured excerpts have stable identity and original line-number attribution', () => {
  for (const poem of poems) assert.deepEqual(featuredExcerpt(poem), featuredExcerpt(JSON.parse(JSON.stringify(poem))));
  const poem = normalizePoem({ title: 'Fixture', author: 'Poet', lines: ['First', 'Second', '', 'Third', 'Fourth'] })!;
  assert.equal(lineLabel(makeExcerpt(poem, 3, 5)), 'Lines 3–4');
  assert.equal(lineLabel(makeExcerpt(poem, 4, 5)), 'Line 4');
});
test('likes, bookmarks, and replies retain the exact excerpt and complete poem across serialization', () => {
  const excerpt = featuredExcerpt(poems[0]);
  const reply = { id: 'reply-1', text: 'A reader’s own interpretation.', createdAt: Date.now() };
  let reader = patchPost(emptyReader(), excerpt, { liked: true, bookmarked: true, replies: [reply] });
  reader = JSON.parse(JSON.stringify(reader));
  assert.ok(validateReader(reader));
  assert.deepEqual(savedExcerpts(reader, 'bookmarked'), [excerpt]);
  assert.deepEqual(savedExcerpts(reader, 'liked'), [excerpt]);
  assert.deepEqual(reader.posts[excerpt.id].replies, [reply]);
  assert.deepEqual(reader.poems[excerpt.poem.id].lines, excerpt.poem.lines);
  reader = patchPost(reader, excerpt, { bookmarked: false });
  assert.equal(savedExcerpts(reader, 'bookmarked').length, 0);
  assert.equal(savedExcerpts(reader, 'liked').length, 1);
});
test('an author timeline interleaves works and retains distinct excerpt identities', () => {
  const timeline = authorTimeline(poems.slice(0, 3));
  assert.deepEqual(timeline.slice(0, 3).map(excerpt => excerpt.poem.id), poems.slice(0, 3).map(poem => poem.id));
  assert.equal(new Set(timeline.map(excerpt => excerpt.id)).size, timeline.length);
});
test('deep links preserve punctuation, author identity, and excerpt boundaries', () => {
  const excerpt = featuredExcerpt(poems.find(poem => poem.author === 'William Shakespeare')!);
  const query = new URLSearchParams(poemPath(excerpt).split('?')[1]);
  assert.equal(query.get('author'), excerpt.poem.author);
  assert.equal(query.get('title'), excerpt.poem.title);
  assert.equal(Number(query.get('start')), excerpt.start);
  assert.equal(Number(query.get('end')), excerpt.end);
});
test('invalid saved data and unsafe source links are rejected', () => {
  assert.equal(normalizePoem({ author: 'Poet', title: 'Empty', lines: [''] }), null);
  assert.equal(normalizePoem({ author: 'Poet', title: 'Bad', lines: [null] }), null);
  assert.equal(safeUrl('javascript:alert(1)'), undefined);
  assert.equal(safeUrl('https://poetrydb.org'), 'https://poetrydb.org/');
  const excerpt = featuredExcerpt(poems[0]);
  const reader = patchPost(emptyReader(), excerpt, { bookmarked: true });
  reader.posts[excerpt.id].end = 999999;
  assert.equal(validateReader(reader), false);
});
