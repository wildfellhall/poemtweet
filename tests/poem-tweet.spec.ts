import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
type SourcePoem = { title: string; author: string; lines: string[]; linecount: number | string };
const poems: SourcePoem[] = JSON.parse(readFileSync(new URL('../src/seed-poems.json', import.meta.url), 'utf8'));
const authors = JSON.parse(readFileSync(new URL('../src/seed-authors.json', import.meta.url), 'utf8'));
const keats: SourcePoem[] = JSON.parse(readFileSync(new URL('./fixtures/keats-poems.json', import.meta.url), 'utf8'));
const biography = JSON.parse(readFileSync(new URL('./fixtures/keats-info.json', import.meta.url), 'utf8'));

async function poetryAPI(page: Page) {
  let randomCalls = 0;
  await page.route('https://poetrydb.org/**', async route => {
    const path = decodeURIComponent(new URL(route.request().url()).pathname);
    let body: unknown = { status: 404, reason: 'Not found' };
    if (path === '/author') body = authors;
    else if (path.startsWith('/random/')) { randomCalls++; body = randomCalls <= 1 ? [poems[0]] : [keats[0]]; }
    else if (path.endsWith('/info')) body = path.includes('John Keats') ? biography : [];
    else if (path.startsWith('/author/')) {
      const name = path.slice('/author/'.length).replace(/:abs$/, '');
      body = name === 'John Keats' ? keats : poems.filter(poem => poem.author === name);
    } else if (path.startsWith('/title/')) body = [...poems, ...keats].filter(poem => poem.title === path.slice('/title/'.length).replace(/:abs$/, ''));
    else if (path.startsWith('/poemcount,title/')) body = poems.filter(poem => poem.title.toLowerCase().includes(path.split(';')[1].toLowerCase()));
    else if (path.startsWith('/poemcount,lines/')) body = poems.filter(poem => poem.lines.join('\n').toLowerCase().includes(path.split(';')[1].toLowerCase()));
    await route.fulfill({ json: body });
  });
  return { calls: () => randomCalls };
}
const mainNav = (page: Page) => page.getByRole('navigation', { name: 'Main navigation' });
const shelley = (page: Page) => page.getByRole('article', { name: 'Ozymandias by Percy Bysshe Shelley', exact: true });
async function axe(page: Page) {
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(result.violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => n.target) }))).toEqual([]);
}

test('likes and bookmarks retain exact lines and complete poems across reloads', async ({ page }) => {
  await poetryAPI(page); await page.goto('/');
  const article = shelley(page);
  const excerpt = await article.locator('.verse').textContent();
  await article.getByRole('button', { name: 'Like these lines', exact: true }).click();
  await article.getByRole('button', { name: 'Bookmark these lines', exact: true }).click();
  await mainNav(page).getByRole('link', { name: 'Bookmarks', exact: true }).click();
  await expect(page.locator('article')).toHaveCount(1);
  await page.reload();
  await expect(article.locator('.verse')).toHaveText(excerpt!);
  await expect(article.getByRole('button', { name: 'Unlike these lines' })).toHaveAttribute('aria-pressed', 'true');
  await article.getByRole('button', { name: 'Read full poem', exact: true }).click();
  await expect(article.getByRole('region', { name: 'Full poem: Ozymandias' })).toBeVisible();
  const lines = await article.locator('.poem-reader > span').allTextContents();
  expect(lines.map(line => line === '\u00a0' ? '' : line)).toEqual(poems[0].lines);
  expect((await article.locator('.selected-line').allTextContents()).join('\n')).toBe(excerpt);
  await article.getByRole('button', { name: 'Remove bookmark' }).click();
  await page.getByRole('button', { name: 'Back to timeline' }).click();
  await expect(page.locator('article')).toHaveCount(0);
  await mainNav(page).getByRole('link', { name: 'Likes', exact: true }).click();
  await expect(article).toBeVisible();
  await article.getByRole('button', { name: 'Unlike these lines' }).click();
  await expect(page.locator('article')).toHaveCount(0);
});

test('reply drafts recover, emoji insertion works, and replies stay attached to their excerpt', async ({ page }) => {
  await poetryAPI(page); await page.goto('/');
  await shelley(page).getByRole('button', { name: 'Reply to these lines' }).click();
  await page.getByRole('textbox', { name: 'Your reply', exact: true }).fill('The landscape outlasts the boast. ');
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await page.reload();
  await shelley(page).getByRole('button', { name: 'Reply to these lines' }).click();
  await expect(page.getByRole('textbox', { name: 'Your reply' })).toHaveValue('The landscape outlasts the boast. ');
  await page.getByRole('button', { name: 'Add emoji to reply' }).click();
  await page.getByRole('textbox', { name: 'Search emojis' }).fill('books reading');
  await page.getByRole('button', { name: 'books reading', exact: true }).click();
  await page.getByRole('dialog', { name: 'Reply to these lines', exact: true }).getByRole('button', { name: 'Reply', exact: true }).click();
  await expect(shelley(page).getByLabel('Your replies')).toContainText('The landscape outlasts the boast. 📚');
  await mainNav(page).getByRole('link', { name: 'Replies', exact: true }).click();
  await expect(page.locator('article')).toHaveCount(1);
  await page.reload();
  await expect(shelley(page).getByLabel('Your replies')).toContainText('The landscape outlasts the boast. 📚');
  await shelley(page).getByRole('button', { name: 'Reply to these lines' }).click();
  await expect(page.getByRole('textbox', { name: 'Your reply' })).toHaveValue('');
  await page.getByRole('button', { name: 'Add emoji to reply' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Reply to these lines', exact: true })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Your reply' })).toBeFocused();
});

test('poet profiles, full collections, follows, and Following work together', async ({ page }) => {
  await poetryAPI(page); await page.goto('/');
  await page.locator('article').filter({ hasText: 'John Keats' }).first().getByRole('link', { name: 'John Keats', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'John Keats', exact: true })).toBeVisible();
  await expect(page.getByText(`${keats.length} poems in PoetryDB`, { exact: true })).toBeVisible();
  await expect(page.locator('.poet-bio')).toContainText('English Romantic lyric poet');
  await page.locator('.poet-profile').getByRole('button', { name: 'Follow John Keats', exact: true }).click();
  await page.getByRole('tab', { name: 'Poems', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Poems by this poet' }).getByRole('link')).toHaveCount(keats.length);
  await page.getByRole('region', { name: 'Poems by this poet' }).getByRole('link').first().click();
  await expect(page.locator('.full-poem')).toBeVisible();
  await page.reload(); await expect(page.locator('.full-poem')).toBeVisible();
  await mainNav(page).getByRole('link', { name: 'Home', exact: true }).click();
  await page.getByRole('tab', { name: 'Following', exact: true }).click();
  await expect(page.locator('article')).toHaveCount(keats.length);
  expect((await page.locator('.author-name').allTextContents()).every(name => name === 'John Keats')).toBe(true);
  await page.locator('.right-column').getByRole('button', { name: 'Unfollow John Keats', exact: true }).click();
  await expect(page.locator('article')).toHaveCount(0);
});

test('searches titles, source lines, and poet names without stale results', async ({ page }) => {
  await poetryAPI(page); await page.goto('/#/explore');
  const search = page.getByRole('textbox', { name: 'Search poetry', exact: true });
  await search.fill('Ozymandias'); await search.press('Enter');
  await expect(shelley(page)).toBeVisible(); await expect(page.locator('article')).toHaveCount(1);
  await page.getByRole('tab', { name: 'Lines', exact: true }).click();
  await search.fill('feathers'); await search.press('Enter');
  await expect(page.locator('article')).toHaveCount(1); await expect(page.locator('article')).toContainText('Emily Dickinson');
  await page.getByRole('tab', { name: 'Poets', exact: true }).click();
  await search.fill('Keats');
  await expect(page.locator('.poet-row')).toHaveCount(1); await expect(page.locator('.poet-row')).toContainText('John Keats');
  await page.getByRole('tab', { name: 'Poems', exact: true }).click();
  await search.fill('zzzzzz-no-result'); await search.press('Enter');
  await expect(page.getByRole('heading', { name: 'No poems found.' })).toBeVisible();
});

test('API outages keep saved poems readable and retry restores live browsing', async ({ page }) => {
  await poetryAPI(page); await page.goto('/');
  await shelley(page).getByRole('button', { name: 'Bookmark these lines' }).click();
  await page.unroute('https://poetrydb.org/**');
  await page.route('https://poetrydb.org/**', route => route.abort());
  await page.reload();
  await expect(page.getByRole('status').filter({ hasText: 'Couldn’t reach PoetryDB' })).toBeVisible();
  await expect(shelley(page)).toBeVisible();
  await mainNav(page).getByRole('link', { name: 'Bookmarks', exact: true }).click();
  await shelley(page).getByRole('button', { name: 'Read full poem', exact: true }).click();
  await expect(page.locator('.poem-reader')).toContainText(poems[0].lines.at(-1)!);
  await page.unroute('https://poetrydb.org/**'); await poetryAPI(page);
  await mainNav(page).getByRole('link', { name: 'Home', exact: true }).click();
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(page.locator('.timeline-refresh')).toBeEnabled();
});

test('failed storage writes keep a reply draft and do not pretend it was posted', async ({ page }) => {
  await poetryAPI(page); await page.goto('/');
  await shelley(page).getByRole('button', { name: 'Reply to these lines' }).click();
  await page.getByRole('textbox', { name: 'Your reply' }).fill('Keep this if storage is full.');
  await page.evaluate(() => { const original = Storage.prototype.setItem; Storage.prototype.setItem = function(key, value) { if (key === 'poemtweet.reader.v1') throw new DOMException('Full', 'QuotaExceededError'); original.call(this, key, value); }; });
  const dialog = page.getByRole('dialog', { name: 'Reply to these lines', exact: true });
  await dialog.getByRole('button', { name: 'Reply', exact: true }).click();
  await expect(dialog).toBeVisible(); await expect(dialog.getByRole('alert')).toContainText('could not be saved');
  await expect(page.getByRole('textbox', { name: 'Your reply' })).toHaveValue('Keep this if storage is full.');
  await page.reload(); await shelley(page).getByRole('button', { name: 'Reply to these lines' }).click();
  await expect(page.getByRole('textbox', { name: 'Your reply' })).toHaveValue('Keep this if storage is full.');
});

test('the refresh control brings a new discovery to the top of the timeline', async ({ page }) => {
  await poetryAPI(page); await page.goto('/');
  await expect(page.locator('.timeline-refresh')).toBeEnabled();
  await page.getByRole('button', { name: 'Discover more poems', exact: true }).first().click();
  await expect(page.locator('article').first()).toContainText(keats[0].title);
  await expect(shelley(page)).toBeVisible();
});

test('scrolling loads more poems without repeatedly requesting duplicate batches', async ({ page }) => {
  const requests = await poetryAPI(page); await page.goto('/');
  await expect(page.locator('.timeline-refresh')).toBeEnabled();
  await page.locator('.load-more').scrollIntoViewIfNeeded();
  await expect(page.locator('article')).toHaveCount(poems.length + 1);
  await page.locator('.load-more').scrollIntoViewIfNeeded();
  await expect.poll(() => requests.calls()).toBeGreaterThanOrEqual(3);
  const count = requests.calls();
  await page.waitForTimeout(500);
  expect(requests.calls()).toBe(count);
});

for (const width of [320, 390, 1440]) test(`accessible reading, replies, and theme controls at ${width}px`, async ({ page }) => {
  await poetryAPI(page); await page.setViewportSize({ width, height: 900 }); await page.goto('/');
  await expect(page.locator('.timeline-refresh')).toBeEnabled();
  for (const theme of ['light', 'dark']) {
    if (width < 600) await page.getByRole('navigation', { name: 'Mobile navigation' }).getByRole('button', { name: 'Settings', exact: true }).click();
    else await mainNav(page).getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByRole('radio', { name: theme === 'light' ? 'Light' : 'Dark', exact: true }).check();
    await page.getByRole('button', { name: 'Close dialog' }).click();
    await shelley(page).getByRole('button', { name: 'Read full poem', exact: true }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await axe(page);
    await page.screenshot({ path: `artifacts/reading-${theme}-${width}.png`, fullPage: false });
    await page.getByRole('button', { name: 'Back to timeline' }).click();
    await shelley(page).getByRole('button', { name: 'Reply to these lines' }).click();
    await page.getByRole('textbox', { name: 'Your reply' }).fill('A response with space to think.');
    await page.getByRole('button', { name: 'Add emoji to reply' }).click();
    await axe(page);
    const box = await page.getByRole('dialog', { name: 'Choose an emoji', exact: true }).boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0); expect(box!.x + box!.width).toBeLessThanOrEqual(width);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('textbox', { name: 'Your reply' })).toBeFocused();
    await page.getByRole('button', { name: 'Close dialog' }).click();
  }
  await page.reload(); await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('opening a tweet shows only its full poem and returns to the same timeline position', async ({ page }) => {
  await poetryAPI(page); await page.goto('/');
  await expect(page.locator('.timeline-refresh')).toBeEnabled();
  const item = page.locator('article').nth(5);
  await item.scrollIntoViewIfNeeded();
  const title = await item.getAttribute('aria-label');
  const scroll = await page.evaluate(() => window.scrollY);
  await item.locator('.post-text-link').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Post', exact: true })).toBeVisible();
  await expect(page.locator('article')).toHaveCount(1);
  await expect(page.locator('article')).toHaveAttribute('aria-label', title!);
  await expect(page.locator('.full-poem')).toBeVisible();
  expect(await page.locator('.poem-reader').evaluate(el => getComputedStyle(el).maxHeight)).toBe('none');
  await page.getByRole('button', { name: 'Back to timeline' }).click();
  expect(await page.locator('article').count()).toBeGreaterThanOrEqual(poems.length);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeCloseTo(scroll, -1);
  await expect(page.locator('.full-poem')).toHaveCount(0);
});

test('following and liking prepare ranked posts without moving the current timeline', async ({ page }) => {
  await poetryAPI(page); await page.goto('/');
  await expect(page.locator('.timeline-refresh')).toBeEnabled();
  const before = await page.locator('.author-name').allTextContents();
  await page.locator('.right-column').getByRole('button', { name: 'Follow John Keats', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Show recommended posts', exact: true })).toBeVisible();
  expect(await page.locator('.author-name').allTextContents()).toEqual(before);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('poemtweet.reader.v1')!).following)).toContain('John Keats');
  await page.getByRole('button', { name: 'Show recommended posts', exact: true }).click();
  await expect(page.locator('article').first().getByRole('link', { name: 'John Keats', exact: true })).toBeVisible();
  await page.locator('article').first().getByRole('button', { name: 'Like these lines', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Show recommended posts', exact: true })).toBeVisible();
  await page.reload();
  await expect(page.locator('article').first().getByRole('link', { name: 'John Keats', exact: true })).toBeVisible();
});
