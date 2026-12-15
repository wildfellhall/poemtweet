import { test } from 'node:test';
import assert from 'node:assert/strict';
import { candidateAuthors, preferenceKey, recommend, terms } from './recommendations.ts';
import { emptyReader, featuredExcerpt, normalizePoem, patchPost } from './poetry.ts';
// Synthetic vocabulary fixtures exercise ranking, not literary content for the product.
const fixture = (title: string, author: string, words: string) => normalizePoem({ title, author, lines: [words, words] })!;
const moon = fixture('Moon fixture', 'Poet A', 'Silver moon ocean stars night');
const related = fixture('Related fixture', 'Poet B', 'Silver moon ocean stars night');
const unrelated = fixture('Unrelated fixture', 'Poet C', 'Battle crown sword army thunder');
const secondA = fixture('Another fixture', 'Poet A', 'Garden leaves green spring flowers');

test('liked excerpts increase text-similar recommendations from a different poet', () => {
  const reader = patchPost(emptyReader(), featuredExcerpt(moon), { liked: true });
  const ranked = recommend([moon, related, unrelated], reader);
  assert.equal(ranked[0].poem.id, related.id);
  assert.ok(ranked.find(row => row.poem.id === related.id)!.similarity > ranked.find(row => row.poem.id === unrelated.id)!.similarity);
  assert.equal(ranked[0].reason, 'related-lines');
});
test('following a poet increases their score even without matching vocabulary', () => {
  const reader = { ...emptyReader(), following: ['Poet C'] };
  const ranked = recommend([moon, unrelated], reader);
  assert.equal(ranked[0].poem.id, unrelated.id);
  assert.equal(ranked[0].reason, 'followed-poet');
});
test('unliking and unfollowing remove those recommendation signals', () => {
  let reader = patchPost({ ...emptyReader(), following: ['Poet C'] }, featuredExcerpt(moon), { liked: true });
  const before = preferenceKey(reader);
  reader = patchPost({ ...reader, following: [] }, featuredExcerpt(moon), { liked: false });
  assert.notEqual(preferenceKey(reader), before);
  const ranked = recommend([moon, related, unrelated, secondA], reader);
  assert.ok(ranked.every(row => row.similarity === 0 && row.reason === 'discovery'));
  assert.deepEqual(candidateAuthors(reader), []);
});
test('bookmarks and private replies do not contribute to recommendation profiles', () => {
  const reader = patchPost(emptyReader(), featuredExcerpt(moon), { bookmarked: true, replies: [{ id: 'private', text: 'Private response', createdAt: 1 }] });
  assert.equal(preferenceKey(reader), preferenceKey(emptyReader()));
  assert.deepEqual(recommend([related, unrelated], reader), recommend([related, unrelated], emptyReader()));
  assert.deepEqual(candidateAuthors(reader), []);
});
test('re-ranking avoids consecutive poets and reserves room for discovery', () => {
  const more = Array.from({ length: 6 }, (_, i) => fixture(`Followed ${i}`, i % 2 ? 'Poet A' : 'Poet B', `Silver moon night ${i}`));
  const discoveries = Array.from({ length: 3 }, (_, i) => fixture(`Unfamiliar ${i}`, `New poet ${i}`, 'Mountain trees wind snow'));
  const reader = { ...emptyReader(), following: ['Poet A', 'Poet B'] };
  const ranked = recommend([...more, ...discoveries], reader);
  assert.ok(ranked[3].poem.author.startsWith('New poet'));
  for (let i = 1; i < 4; i++) assert.notEqual(ranked[i].poem.author, ranked[i - 1].poem.author);
  assert.equal(new Set(ranked.map(row => row.poem.id)).size, ranked.length);
});
test('candidate generation uses followed poets and liked poets, not saved-only poets', () => {
  let reader = patchPost({ ...emptyReader(), following: ['Poet C'] }, featuredExcerpt(moon), { liked: true });
  reader = patchPost(reader, featuredExcerpt(related), { bookmarked: true });
  assert.deepEqual(candidateAuthors(reader), ['Poet C', 'Poet A']);
});
test('rankings are stable for unchanged inputs and accept duplicate candidate batches', () => {
  const reader = patchPost(emptyReader(), featuredExcerpt(moon), { liked: true });
  assert.deepEqual(recommend([related, unrelated], reader, 3), recommend([related, unrelated], JSON.parse(JSON.stringify(reader)), 3));
  assert.equal(recommend([related, related, unrelated], reader).length, 2);
  assert.deepEqual(terms('Thee, THOU, and thy stars; a moon.'), ['star', 'moon']);
});
test('fresh discoveries get priority when there is no stronger preference signal', () => {
  assert.equal(recommend([moon, related, unrelated], emptyReader(), 0, new Set([unrelated.id]))[0].poem.id, unrelated.id);
});
