import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowUpRight, BookOpen, Bookmark, Check, ChevronDown, Feather, Heart, Home, LoaderCircle, MessageCircle, Moon, RefreshCw, Search, Settings, Smile, Sun, UsersRound, X } from 'lucide-react';
import { fetchAuthors, fetchPoem, fetchPoetInfo, findPoems, poemsByAuthor, randomPoems } from './api';
import { authorHandle, authorPath, authorTimeline, characterCount, emptyReader, excerptText, featuredExcerpt, makeExcerpt, normalizePoem, patchPost, poemPath, readReader, savedExcerpts, STORAGE_KEY, type Excerpt, type Poem, type PoetInfo, type ReaderState } from './poetry';
import { candidateAuthors, preferenceKey, recommend } from './recommendations';
import { Avatar, PostCard } from './PostCard';
import { EmojiPicker } from './EmojiPicker';
import seedData from './seed-poems.json';
import authorData from './seed-authors.json';

const seeds = seedData.map(normalizePoem).filter((poem): poem is Poem => !!poem);
const suggestions = ['Emily Dickinson', 'John Keats', 'William Blake', 'Christina Rossetti', 'Paul Laurence Dunbar'];
type Page = 'home' | 'explore' | 'bookmarks' | 'likes' | 'replies' | 'poet' | 'poem';
type Route = { page: Page; author: string; title: string; start: number; end: number };
function readRoute(): Route {
  const [path, search = ''] = window.location.hash.slice(1).split('?');
  const query = new URLSearchParams(search);
  let author = '';
  try { author = path?.startsWith('/poet/') ? decodeURIComponent(path.slice(6)) : query.get('author') || ''; } catch { /* An invalid link falls back to an empty profile. */ }
  const page: Page = path?.startsWith('/poet/') ? 'poet' : path === '/poem' ? 'poem' : path === '/explore' ? 'explore' : path === '/bookmarks' ? 'bookmarks' : path === '/likes' ? 'likes' : path === '/replies' ? 'replies' : 'home';
  return { page, author, title: query.get('title') || '', start: Math.max(0, Number(query.get('start')) || 0), end: Math.max(1, Number(query.get('end')) || 4) };
}
function uniquePoems(poems: Poem[]) { return [...new Map(poems.map(poem => [poem.id, poem])).values()]; }
function errorText(error: unknown) { return error instanceof Error ? error.message : 'Something went wrong. Please try again.'; }
function readDrafts(): Record<string, string> {
  try { const data = JSON.parse(localStorage.getItem('poemtweet.reply-drafts') || '{}'); return data && typeof data === 'object' && Object.values(data).every(value => typeof value === 'string') ? data : {}; } catch { return {}; }
}
function Attribution() {
  return <p className="attribution">Poetry data from <a href="https://poetrydb.org" target="_blank" rel="noreferrer">PoetryDB</a>, curated by The Combed Thunderclap · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a></p>;
}

export default function App() {
  const [initial] = useState(() => { try { return { state: readReader(), error: '' }; } catch { return { state: emptyReader(), error: 'Your saved reading data could not be opened. It has not been changed.' }; } });
  const [reader, setReader] = useState(initial.state);
  const [storageError, setStorageError] = useState(initial.error);
  const [route, setRoute] = useState(readRoute);
  const [theme, setTheme] = useState(() => document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
  const [tab, setTab] = useState<'you' | 'following'>('you');
  const [feedPoems, setFeedPoems] = useState<Poem[]>(recommend(seeds, initial.state).map(row => row.poem));
  const [feedBusy, setFeedBusy] = useState(true);
  const [feedError, setFeedError] = useState('');
  const [recommendationPoems, setRecommendationPoems] = useState<Poem[]>([]);
  const [appliedPreferences, setAppliedPreferences] = useState(() => preferenceKey(initial.state));
  const [recommendationBatch, setRecommendationBatch] = useState(0);
  const [appliedBatch, setAppliedBatch] = useState(0);
  const rankingRotation = useRef(0);
  const rankingState = useRef(reader); rankingState.current = reader;
  const recommendationPool = useRef(recommendationPoems); recommendationPool.current = recommendationPoems;
  const preferences = preferenceKey(reader);
  const hasPreferences = candidateAuthors(reader).length > 0;
  const recommendationsReady = appliedPreferences !== preferences || (hasPreferences && recommendationBatch !== appliedBatch);
  const feedLock = useRef(false);
  const autoLoadedLength = useRef(0);
  const [authors, setAuthors] = useState(authorData.authors);
  const [query, setQuery] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [searchKind, setSearchKind] = useState<'title' | 'lines' | 'poets'>('title');
  const [searchResults, setSearchResults] = useState<Poem[]>([]);
  const [searchBusy, setSearchBusy] = useState(false);
  const [searchError, setSearchError] = useState('');
  const [retry, setRetry] = useState(0);
  const [profilePoems, setProfilePoems] = useState<Poem[]>([]);
  const [profileInfo, setProfileInfo] = useState<PoetInfo | null>(null);
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [profileTab, setProfileTab] = useState<'posts' | 'poems'>('posts');
  const [profileLimit, setProfileLimit] = useState(20);
  const [followingPoems, setFollowingPoems] = useState<Poem[]>([]);
  const [followingBusy, setFollowingBusy] = useState(false);
  const [followingError, setFollowingError] = useState('');
  const [linkedExcerpt, setLinkedExcerpt] = useState<Excerpt | null>(null);
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkError, setLinkError] = useState('');
  const scrollPositions = useRef(new Map<string, number>());
  const postOrigin = useRef<string | null>(null);
  const currentHash = useRef(window.location.hash || '#/');
  const profileAuthor = useRef('');
  const [modal, setModal] = useState<'reply' | 'settings' | 'about' | null>(null);
  const [replyTo, setReplyTo] = useState<Excerpt | null>(null);
  const [drafts, setDrafts] = useState(readDrafts);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [editingName, setEditingName] = useState(reader.name);
  const [toast, setToast] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const replyRef = useRef<HTMLTextAreaElement>(null);
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const knownPoems = useRef<Poem[]>(seeds);
  knownPoems.current = uniquePoems([...seeds, ...feedPoems, ...profilePoems, ...followingPoems, ...searchResults, ...Object.values(reader.poems)]);

  useEffect(() => {
    const remember = (event: MouseEvent) => {
      const link = (event.target as HTMLElement).closest('a');
      if (link?.getAttribute('href')?.startsWith('#/')) scrollPositions.current.set(currentHash.current, window.scrollY);
    };
    const change = () => {
      const nextHash = window.location.hash || '#/';
      if (nextHash.startsWith('#/poem?') && !currentHash.current.startsWith('#/poem?')) postOrigin.current = currentHash.current;
      currentHash.current = nextHash; setRoute(readRoute());
      requestAnimationFrame(() => window.scrollTo({ top: scrollPositions.current.get(nextHash) || 0 }));
    };
    window.addEventListener('click', remember, true); window.addEventListener('hashchange', change);
    return () => { window.removeEventListener('click', remember, true); window.removeEventListener('hashchange', change); };
  }, []);
  useEffect(() => {
    document.documentElement.dataset.theme = theme; document.documentElement.style.colorScheme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#000000' : '#ffffff');
    try { localStorage.setItem('poemtweet.theme', theme); } catch { /* The theme still works in memory. */ }
  }, [theme]);
  useEffect(() => { if (modal) { dialogRef.current?.showModal(); if (modal === 'reply') { const input = replyRef.current; input?.focus(); input?.setSelectionRange(input.value.length, input.value.length); } } else { dialogRef.current?.close(); setEmojiOpen(false); } }, [modal]);
  useEffect(() => { try { localStorage.setItem('poemtweet.reply-drafts', JSON.stringify(drafts)); } catch { setStorageError('Your reply draft could not be saved in this browser. Keep this page open until you finish.'); } }, [drafts]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  useEffect(() => {
    const controller = new AbortController(); let active = true;
    setFeedBusy(true);
    randomPoems(controller.signal).then(poems => { if (active) { setFeedPoems(previous => uniquePoems([...previous, ...poems])); setFeedError(''); } }).catch(error => { if (active) setFeedError(errorText(error)); }).finally(() => { if (active) setFeedBusy(false); });
    fetchAuthors(controller.signal).then(names => { if (active) setAuthors(names); }).catch(() => {});
    return () => { active = false; controller.abort(); };
  }, []);
  useEffect(() => {
    const controller = new AbortController(); let active = true;
    const requested = candidateAuthors(rankingState.current);
    setRecommendationPoems([]);
    (async () => {
      const gathered: Poem[] = [];
      for (let i = 0; i < requested.length; i += 3) {
        const batch = await Promise.allSettled(requested.slice(i, i + 3).map(author => poemsByAuthor(author, controller.signal)));
        if (!active) return;
        for (const result of batch) if (result.status === 'fulfilled') gathered.push(...result.value.slice(0, 50));
      }
      if (active && gathered.length) { setRecommendationPoems(uniquePoems(gathered)); setRecommendationBatch(value => value + 1); }
    })();
    return () => { active = false; controller.abort(); };
  }, [preferences]);
  useEffect(() => {
    if (route.page !== 'poet') return;
    const controller = new AbortController(); let active = true;
    if (profileAuthor.current !== route.author) { setProfileTab('posts'); setProfileLimit(20); profileAuthor.current = route.author; } setProfileInfo(null); setProfileBusy(true); setProfileError('');
    setProfilePoems(knownPoems.current.filter(poem => poem.author === route.author));
    poemsByAuthor(route.author, controller.signal).then(poems => { if (active) setProfilePoems(poems); }).catch(error => { if (active) setProfileError(errorText(error)); }).finally(() => { if (active) setProfileBusy(false); });
    fetchPoetInfo(route.author, controller.signal).then(info => { if (active) setProfileInfo(info); }).catch(() => {});
    return () => { active = false; controller.abort(); };
  }, [route.page, route.author, retry]);
  useEffect(() => {
    if (route.page !== 'explore' || !submittedQuery || searchKind === 'poets') { setSearchBusy(false); return; }
    const controller = new AbortController(); let active = true;
    setSearchBusy(true); setSearchError(''); setSearchResults([]);
    findPoems(submittedQuery, searchKind, controller.signal).then(poems => { if (active) setSearchResults(poems); }).catch(error => {
      if (active) { setSearchError(errorText(error)); setSearchResults(knownPoems.current.filter(poem => (searchKind === 'title' ? poem.title : poem.lines.join('\n')).toLowerCase().includes(submittedQuery.toLowerCase()))); }
    }).finally(() => { if (active) setSearchBusy(false); });
    return () => { active = false; controller.abort(); };
  }, [route.page, submittedQuery, searchKind, retry]);
  const followingKey = reader.following.join('\u001f');
  useEffect(() => {
    if (route.page !== 'home' || tab !== 'following') return;
    const controller = new AbortController(); let active = true;
    setFollowingPoems(knownPoems.current.filter(poem => reader.following.includes(poem.author))); setFollowingError(''); setFollowingBusy(!!reader.following.length);
    (async () => {
      for (const author of reader.following) {
        try { const poems = await poemsByAuthor(author, controller.signal); if (active) setFollowingPoems(previous => uniquePoems([...previous.filter(poem => poem.author !== author), ...poems])); }
        catch (error) { if (active) setFollowingError(errorText(error)); }
        if (!active) return;
      }
      if (active) setFollowingBusy(false);
    })();
    return () => { active = false; controller.abort(); };
  }, [route.page, tab, followingKey, retry]);
  useEffect(() => {
    if (route.page !== 'poem') return;
    const controller = new AbortController(); let active = true;
    setLinkError(''); setLinkedExcerpt(null); setLinkBusy(true);
    const show = (poem: Poem | null) => {
      if (!active) return;
      if (!poem) { setLinkError('This poem could not be found in PoetryDB.'); return; }
      const excerpt = makeExcerpt(poem, Number.isFinite(route.start) ? route.start : 0, Number.isFinite(route.end) ? route.end : 4);
      setLinkedExcerpt(excerpt);
    };
    const cached = knownPoems.current.find(poem => poem.author === route.author && poem.title === route.title);
    if (cached) { show(cached); setLinkBusy(false); }
    else fetchPoem(route.author, route.title, controller.signal).then(show).catch(error => { if (active) setLinkError(errorText(error)); }).finally(() => { if (active) setLinkBusy(false); });
    return () => { active = false; controller.abort(); };
  }, [route.page, route.author, route.title, route.start, route.end, retry]);
  const loadMore = useCallback(async (prepend = false) => {
    if (feedLock.current || feedBusy) return;
    feedLock.current = true; setFeedBusy(true); setFeedError('');
    try {
      const poems = await randomPoems(); rankingRotation.current++;
      setFeedPoems(previous => {
        const ranked = recommend(uniquePoems([...poems, ...recommendationPool.current, ...(prepend ? previous : [])]), rankingState.current, rankingRotation.current, new Set(poems.map(poem => poem.id))).map(row => row.poem);
        return prepend ? ranked : uniquePoems([...previous, ...ranked]);
      });
      if (prepend) { setAppliedPreferences(preferenceKey(rankingState.current)); setAppliedBatch(recommendationBatch); window.scrollTo({ top: 0 }); }
    }
    catch (error) { setFeedError(errorText(error)); }
    finally { feedLock.current = false; setFeedBusy(false); }
  }, [feedBusy, recommendationBatch]);
  useEffect(() => {
    const element = loadMoreRef.current;
    if (!element || route.page !== 'home' || tab !== 'you' || feedBusy || feedError) return;
    const observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting) && window.scrollY > 200 && autoLoadedLength.current !== feedPoems.length) { autoLoadedLength.current = feedPoems.length; void loadMore(); } }, { rootMargin: '250px' });
    observer.observe(element); return () => observer.disconnect();
  }, [route.page, tab, feedBusy, feedError, feedPoems.length, loadMore]);

  const applyRecommendations = () => {
    rankingRotation.current++;
    setFeedPoems(previous => recommend(uniquePoems([...recommendationPoems, ...previous]), reader, rankingRotation.current).map(row => row.poem));
    setAppliedPreferences(preferences); setAppliedBatch(recommendationBatch); window.scrollTo({ top: 0 });
  };
  const notify = (message: string) => { setToast(message); if (timer.current) clearTimeout(timer.current); timer.current = setTimeout(() => setToast(''), 3500); };
  const commit = (next: ReaderState) => {
    if (initial.error) return false;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); setReader(next); setStorageError(''); return true; }
    catch { setStorageError('This change could not be saved. Your existing collection and reply draft are still here. Free some browser storage and try again.'); return false; }
  };
  const toggleFollow = (author: string) => { const follows = reader.following.includes(author); if (commit({ ...reader, following: follows ? reader.following.filter(name => name !== author) : [...reader.following, author] })) notify(follows ? `Unfollowed ${author}` : `Following ${author}`); };
  const openSettings = () => { setEditingName(reader.name); setModal('settings'); };
  const openReply = (excerpt: Excerpt) => { setReplyTo(excerpt); setModal('reply'); };
  const replyText = replyTo ? drafts[replyTo.id] || '' : '';
  const setReplyText = (text: string) => { if (replyTo) setDrafts(previous => ({ ...previous, [replyTo.id]: text })); };
  const insertEmoji = (emoji: string) => {
    const input = replyRef.current; const start = input?.selectionStart ?? replyText.length; const end = input?.selectionEnd ?? replyText.length;
    setReplyText(replyText.slice(0, start) + emoji + replyText.slice(end)); setEmojiOpen(false);
    requestAnimationFrame(() => { input?.focus(); input?.setSelectionRange(start + emoji.length, start + emoji.length); });
  };
  const title = route.page === 'home' ? 'Home' : route.page === 'explore' ? 'Explore' : route.page === 'bookmarks' ? 'Bookmarks' : route.page === 'likes' ? 'Likes' : route.page === 'replies' ? 'Replies' : route.page === 'poet' ? route.author : 'Post';
  useEffect(() => { document.title = `${title} / PoemTweet`; }, [title]);
  const profileTimeline = useMemo(() => authorTimeline(profilePoems), [profilePoems]);
  const feed = route.page === 'bookmarks' ? savedExcerpts(reader, 'bookmarked') : route.page === 'likes' ? savedExcerpts(reader, 'liked') : route.page === 'replies' ? savedExcerpts(reader, 'replied') : route.page === 'poet' ? profileTimeline.slice(0, profileLimit) : route.page === 'poem' ? (linkedExcerpt ? [linkedExcerpt] : []) : route.page === 'explore' ? searchResults.map(featuredExcerpt) : tab === 'following' ? followingPoems.map(featuredExcerpt) : feedPoems.map(featuredExcerpt);
  const openPost = (excerpt: Excerpt) => {
    scrollPositions.current.set(currentHash.current, window.scrollY);
    postOrigin.current = currentHash.current;
    window.location.hash = poemPath(excerpt).slice(1);
  };
  const backFromPost = () => { if (postOrigin.current) window.history.back(); else window.location.hash = '/'; };
  const renderPost = (excerpt: Excerpt) => <PostCard key={excerpt.id} excerpt={excerpt} state={reader.posts[excerpt.id]} name={reader.name} detail={route.page === 'poem'} onOpen={() => openPost(excerpt)} onReply={() => openReply(excerpt)} onLike={() => commit(patchPost(reader, excerpt, { liked: !reader.posts[excerpt.id]?.liked }))} onBookmark={() => { const saved = !!reader.posts[excerpt.id]?.bookmarked; if (commit(patchPost(reader, excerpt, { bookmarked: !saved }))) notify(saved ? 'Bookmark removed' : 'Added to Bookmarks'); }} onCopy={async () => { try { await navigator.clipboard.writeText(`${window.location.origin}/${poemPath(excerpt)}`); notify('Link copied'); } catch { notify('The link could not be copied. Open the poem to use its address.'); } }}/>;
  const navigation = [{ page: 'home', label: 'Home', icon: Home, href: '#/' }, { page: 'explore', label: 'Explore', icon: Search, href: '#/explore' }, { page: 'bookmarks', label: 'Bookmarks', icon: Bookmark, href: '#/bookmarks' }, { page: 'likes', label: 'Likes', icon: Heart, href: '#/likes' }, { page: 'replies', label: 'Replies', icon: MessageCircle, href: '#/replies' }] as const;
  const filteredAuthors = authors.filter(author => author.toLowerCase().includes(query.toLowerCase()));
  const errorNotice = (message: string, onRetry: () => void) => message && <div className="notice" role="status"><span>{message}</span><button onClick={onRetry}>Try again</button></div>;
  const followButton = (author: string) => <button className={`follow-button ${reader.following.includes(author) ? 'following' : ''}`} aria-label={`${reader.following.includes(author) ? 'Unfollow' : 'Follow'} ${author}`} aria-pressed={reader.following.includes(author)} onClick={() => toggleFollow(author)}>{reader.following.includes(author) ? 'Following' : 'Follow'}</button>;

  return <div className="app-shell">
    <a className="skip-link" href="#main" onClick={e => { e.preventDefault(); document.getElementById('main')?.focus(); }}>Skip to timeline</a>
    <aside className="sidebar"><a className="brand" href="#/" aria-label="PoemTweet home" title="PoemTweet"><Feather size={32}/></a><nav aria-label="Main navigation">{navigation.map(({ page, label, icon: Icon, href }) => <a key={page} href={href} className={`nav-item ${route.page === page ? 'active' : ''}`} aria-current={route.page === page ? 'page' : undefined}><Icon size={27}/><span>{label}</span></a>)}<button className="nav-item" onClick={openSettings}><Settings size={26}/><span>Settings</span></button></nav><a className="primary discovery-button" href="#/explore"><span>Find a poet</span><Search size={22}/></a><div className="sidebar-bottom"><button className="profile-button" onClick={openSettings}><Avatar name={reader.name} personal/><span><strong>{reader.name}</strong><small>Your reading space</small></span><ChevronDown size={17}/></button><button className="companion-link" onClick={() => setModal('about')}>A companion to VoidTweet <ArrowUpRight size={13}/></button></div></aside>
    <main id="main" tabIndex={-1} className="main-column">
      <div className="mobile-topbar"><button className="icon-button" onClick={openSettings} aria-label="Open settings"><Avatar name={reader.name} personal/></button><a href="#/">PoemTweet <Feather size={20}/></a><button className="icon-button" onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')} aria-label={theme === 'light' ? 'Use dark theme' : 'Use light theme'}>{theme === 'light' ? <Moon size={20}/> : <Sun size={20}/>}</button></div>
      <header className={`page-header ${route.page === 'home' ? 'home-page-header' : ''}`}>{route.page === 'poem' ? <button className="icon-button" aria-label="Back to timeline" onClick={backFromPost}><ArrowLeft size={21}/></button> : route.page !== 'home' && <a href="#/" className="icon-button" aria-label="Back to Home"><ArrowLeft size={21}/></a>}<div><h1>{title}</h1>{route.page === 'bookmarks' && <span>Lines you want to keep</span>}{route.page === 'likes' && <span>Lines that stayed with you</span>}{route.page === 'replies' && <span>Your responses to the poems</span>}{route.page === 'poet' && <span>{profileBusy ? 'Loading collection…' : `${profilePoems.length} poems in PoetryDB`}</span>}</div></header>
      {storageError && <div className="storage-error" role="alert">{storageError}</div>}
      {route.page === 'home' && <><div className="home-timeline"><div className="timeline-tabs" role="tablist" aria-label="Timeline"><button role="tab" aria-selected={tab === 'you'} onClick={() => setTab('you')}>For you</button><button role="tab" aria-selected={tab === 'following'} onClick={() => setTab('following')}>Following</button></div><button className="icon-button timeline-refresh" onClick={() => void loadMore(true)} disabled={feedBusy} aria-label="Discover more poems"><RefreshCw size={18} className={feedBusy ? 'spin' : ''}/></button></div>{tab === 'you' && recommendationsReady && <button className="new-posts" onClick={applyRecommendations}>Show recommended posts</button>}{tab === 'you' ? errorNotice(feedError, () => void loadMore()) : errorNotice(followingError, () => setRetry(value => value + 1))}</>}
      {route.page === 'explore' && <section className="explore-tools"><form className="search-form" role="search" onSubmit={e => { e.preventDefault(); setSubmittedQuery(query.trim()); setRetry(value => value + 1); }}><label className="search-field"><Search size={20}/><input ref={searchRef} aria-label="Search poetry" placeholder={searchKind === 'poets' ? 'Find a poet' : searchKind === 'lines' ? 'Find words in a poem' : 'Search poem titles'} value={query} onChange={e => setQuery(e.target.value)}/>{query && <button type="button" className="icon-button" aria-label="Clear search" onClick={() => { setQuery(''); setSubmittedQuery(''); }}><X size={17}/></button>}</label><button type="submit" className="primary">Search</button></form><div className="search-tabs" role="tablist" aria-label="Search type">{(['title', 'lines', 'poets'] as const).map(kind => <button role="tab" aria-selected={searchKind === kind} key={kind} onClick={() => { setSearchKind(kind); if (query.trim()) setSubmittedQuery(query.trim()); }}>{kind === 'title' ? 'Poems' : kind === 'lines' ? 'Lines' : 'Poets'}</button>)}</div></section>}
      {route.page === 'explore' && errorNotice(searchError, () => setRetry(value => value + 1))}
      {route.page === 'explore' && (searchKind === 'poets' || !submittedQuery) && <section className="poet-directory" aria-label="Poet directory"><div className="section-heading"><h2>{query ? 'Matching poets' : 'Find your next poet'}</h2><span>{filteredAuthors.length} poets</span></div>{filteredAuthors.map(author => <div className="poet-row" key={author}><a href={authorPath(author)}><Avatar name={author}/><span><strong>{author}</strong><small>{authorHandle(author)}</small></span></a>{followButton(author)}</div>)}{!filteredAuthors.length && <p className="empty-copy">No poets match that name.</p>}</section>}
      {route.page === 'poet' && <><section className="poet-profile"><div className="profile-banner" aria-hidden="true"/><div className="profile-identity"><Avatar name={route.author} large/>{followButton(route.author)}</div><div className="profile-description"><h2>{route.author}</h2><p className="profile-handle">{authorHandle(route.author)}</p>{profileInfo?.summary && <details className="poet-bio"><summary>{profileInfo.summary.split(/(?<=[.!?])\s+/)[0]} <span>Biography</span></summary><p>{profileInfo.summary}</p>{profileInfo.sources?.length ? <div className="bio-sources">{profileInfo.sources.map(source => <a key={source.url} href={source.url} target="_blank" rel="noreferrer">{source.name}<ArrowUpRight size={12}/></a>)}</div> : null}</details>}<div className="poet-facts">{profileInfo?.born && <span>{profileInfo.born} – {profileInfo.died || ''}</span>}{profileInfo?.nationality && <span>{profileInfo.nationality}</span>}<a href={`https://poetrydb.org/author/${encodeURIComponent(route.author)}:abs/info`} target="_blank" rel="noreferrer">PoetryDB profile <ArrowUpRight size={13}/></a></div></div></section><div className="timeline-tabs" role="tablist" aria-label="Poet collection"><button role="tab" aria-selected={profileTab === 'posts'} onClick={() => setProfileTab('posts')}>Posts</button><button role="tab" aria-selected={profileTab === 'poems'} onClick={() => setProfileTab('poems')}>Poems</button></div>{errorNotice(profileError, () => setRetry(value => value + 1))}</>}
      {route.page === 'poet' && profileTab === 'poems' ? <section className="poem-list" aria-label="Poems by this poet">{profilePoems.map(poem => <a href={poemPath(featuredExcerpt(poem))} key={poem.id}><BookOpen size={22}/><div><h3>{poem.title}</h3><span>{poem.linecount} lines</span></div><ArrowUpRight size={18}/></a>)}</section> : !(route.page === 'explore' && (searchKind === 'poets' || !submittedQuery)) && <section className="feed" aria-label={route.page === 'poet' ? `Posts by ${route.author}` : 'Poetry timeline'}>{feed.map(renderPost)}</section>}
      {route.page === 'poem' && errorNotice(linkError, () => setRetry(value => value + 1))}
      {(searchBusy && route.page === 'explore') || (profileBusy && route.page === 'poet') || (linkBusy && route.page === 'poem') || (followingBusy && route.page === 'home' && tab === 'following') ? <div className="loading-state" role="status"><LoaderCircle className="spin" size={20}/>Loading from PoetryDB…</div> : null}
      {!feed.length && !searchBusy && !profileBusy && !linkBusy && !followingBusy && !(route.page === 'explore' && (searchKind === 'poets' || !submittedQuery)) && <div className="empty-state"><span className="empty-icon">{route.page === 'bookmarks' ? <Bookmark/> : tab === 'following' ? <UsersRound/> : <BookOpen/>}</span><h2>{route.page === 'bookmarks' ? 'Keep a few lines close.' : route.page === 'likes' ? 'A place for your favorites.' : route.page === 'replies' ? 'Your replies appear here.' : route.page === 'home' && tab === 'following' ? 'Make room for your poets.' : 'No poems found.'}</h2><p>{route.page === 'bookmarks' ? 'Tap the bookmark beneath an excerpt to save it here, along with its complete poem.' : route.page === 'likes' ? 'Like an excerpt in your timeline and find it here whenever you want.' : route.page === 'replies' ? 'Respond to an excerpt and return to the conversation here.' : route.page === 'home' && tab === 'following' ? 'Follow a poet to bring their work into this timeline.' : 'Try another title, line, or poet.'}</p><a className="primary" href="#/explore">Explore poets</a></div>}
      {route.page === 'home' && tab === 'you' && <div className="load-more" ref={loadMoreRef}><button className="secondary" disabled={feedBusy} onClick={() => void loadMore()}>{feedBusy ? <LoaderCircle className="spin" size={18}/> : <RefreshCw size={18}/>} {feedBusy ? 'Finding more poems…' : 'Discover more poems'}</button></div>}
      {route.page === 'poet' && profileTab === 'posts' && profileTimeline.length > profileLimit && <div className="load-more"><button className="secondary" onClick={() => setProfileLimit(value => value + 20)}>More from {route.author.split(' ').at(-1)}</button></div>}
      <footer className="main-footer"><Attribution/></footer>
    </main>
    <aside className="right-column"><form className="sidebar-search search-field" role="search" onSubmit={e => { e.preventDefault(); setSubmittedQuery(query.trim()); setSearchKind('title'); window.location.hash = '/explore'; }}><Search size={19}/><input aria-label="Search poems" placeholder="Search poems" value={query} onChange={e => setQuery(e.target.value)}/></form><section className="discovery-card"><div className="card-heading"><h2>Poets to follow</h2><Feather size={18}/></div>{suggestions.map(author => <div className="suggested-poet" key={author}><a href={authorPath(author)}><Avatar name={author}/><span><strong>{author}</strong><small>{authorHandle(author)}</small></span></a>{followButton(author)}</div>)}<a className="show-more" href="#/explore">Explore all poets <ArrowUpRight size={15}/></a></section><footer className="sidebar-footer"><button onClick={() => setModal('about')}>About</button><button onClick={openSettings}>Settings</button><button onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</button><Attribution/><span>Your replies and likes stay on this device.</span></footer></aside>
    <nav className="mobile-nav" aria-label="Mobile navigation">{navigation.map(({ page, icon: Icon, href, label }) => <a key={page} href={href} aria-label={label} aria-current={route.page === page ? 'page' : undefined}><Icon size={25}/></a>)}<button onClick={openSettings} aria-label="Settings"><Settings size={24}/></button></nav>
    {toast && <div className="toast" role="status"><Check size={18}/>{toast}<button className="icon-button" onClick={() => setToast('')} aria-label="Dismiss notification"><X size={17}/></button></div>}
    <dialog ref={dialogRef} className={`dialog ${modal === 'reply' ? 'reply-dialog' : ''}`} aria-label={modal === 'reply' ? 'Reply to these lines' : modal === 'settings' ? 'Settings' : 'About PoemTweet'} onCancel={() => setModal(null)} onClick={e => { if (e.target === e.currentTarget) setModal(null); }}><div className="dialog-inner"><button className="icon-button dialog-close" onClick={() => setModal(null)} aria-label="Close dialog"><X size={22}/></button>
      {modal === 'reply' && replyTo && <><div className="reply-original"><Avatar name={replyTo.poem.author}/><div><strong>{replyTo.poem.author}</strong><p className="reply-poem-title">{replyTo.poem.title}</p><p className="verse">{excerptText(replyTo)}</p><p className="reply-context">Replying to <span>{authorHandle(replyTo.poem.author)}</span></p></div></div><form className="reply-form" onSubmit={e => { e.preventDefault(); if (!replyText.trim() || characterCount(replyText) > 1000) return; const replies = reader.posts[replyTo.id]?.replies || []; if (!commit(patchPost(reader, replyTo, { replies: [...replies, { id: crypto.randomUUID(), text: replyText.trim(), createdAt: Date.now() }] }))) return; setDrafts(previous => { const next = { ...previous }; delete next[replyTo.id]; return next; }); setModal(null); notify('Reply saved'); }}><Avatar name={reader.name} personal/><div className="reply-compose"><textarea autoFocus ref={replyRef} aria-label="Your reply" placeholder="What do these lines bring to mind?" value={replyText} onChange={e => setReplyText(e.target.value)} onKeyDown={e => { if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }}/><div className="reply-controls"><button type="button" className="icon-button blue" aria-label="Add emoji to reply" aria-expanded={emojiOpen} onClick={() => setEmojiOpen(!emojiOpen)}><Smile size={20}/></button><span>{characterCount(replyText)}/1000</span><button type="submit" className="primary" disabled={!replyText.trim() || characterCount(replyText) > 1000 || !!initial.error}>Reply</button></div>{emojiOpen && <EmojiPicker onSelect={insertEmoji} onClose={() => { setEmojiOpen(false); replyRef.current?.focus(); }}/>}<p className="private-note">A reply for your own reading. Only you can see it.</p>{storageError && <p className="form-error" role="alert">{storageError}</p>}</div></form>{!!reader.posts[replyTo.id]?.replies.length && <section className="past-replies"><h3>Your replies</h3>{reader.posts[replyTo.id].replies.map(reply => <div className="reply" key={reply.id}><Avatar name={reader.name} personal/><div><strong>{reader.name}</strong><p className="reply-text">{reply.text}</p></div></div>)}</section>}</>}
      {modal === 'settings' && <><h2>Settings</h2><fieldset className="theme-settings"><legend>Appearance</legend><label><input type="radio" name="theme" checked={theme === 'light'} onChange={() => setTheme('light')}/><Sun size={21}/>Light</label><label><input type="radio" name="theme" checked={theme === 'dark'} onChange={() => setTheme('dark')}/><Moon size={21}/>Dark</label></fieldset><form className="name-form" onSubmit={e => { e.preventDefault(); if (commit({ ...reader, name: editingName.trim() || 'You' })) notify('Name updated'); }}><label htmlFor="reader-name">Display name</label><div><input id="reader-name" value={editingName} maxLength={32} onChange={e => setEditingName(e.target.value)}/><button className="primary" type="submit">Save</button></div></form><div className="settings-note"><h3>Your reading stays yours</h3><p>Likes, bookmarks, follows, and replies are saved in this browser. No account is needed. Clearing browser data removes this collection.</p></div><button className="text-link" onClick={() => setModal('about')}>About PoemTweet <ArrowUpRight size={14}/></button></>}
      {modal === 'about' && <><div className="about-logo"><Feather size={30}/></div><h2>PoemTweet</h2><p className="about-description">Classic poetry in a familiar timeline. Read excerpts, save lines, and explore complete poems.</p><ul className="about-list"><li>Every excerpt preserves consecutive lines from PoetryDB.</li><li>Poet profiles are reading collections, not accounts operated by the poets.</li><li>Your likes, bookmarks, follows, and replies are saved in this browser. Counts reflect your own interactions.</li><li>For you uses text similarity to liked excerpts and gives weight to followed poets. It mixes in unfamiliar poets and limits repeated authors. Changes take effect when you refresh or select “Show recommended posts.”</li></ul><Attribution/><p className="source-note">Poem text is unchanged. Excerpt selection and presentation are by PoemTweet. Author biographies are supplied by PoetryDB and link to its references. Recommendation scoring runs locally; PoetryDB receives requests for the poem and author collections.</p><a className="companion-about" href="https://github.com/wildfellhall/voidtweet" target="_blank" rel="noreferrer">Meet the companion, VoidTweet <ArrowUpRight size={16}/></a></>}
    </div></dialog>
  </div>;
}
