import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Bookmark, Copy, Heart, MessageCircle, MoreHorizontal, Upload } from 'lucide-react';
import { authorHandle, authorPath, excerptText, lineLabel, poemPath, type Excerpt, type SavedPost } from './poetry';

export function Avatar({ name, large = false, personal = false }: { name: string; large?: boolean; personal?: boolean }) {
  const initials = name.split(/\s+/).filter(Boolean).filter(part => !['Lord', 'Sir'].includes(part)).map(part => part[0]).filter(Boolean);
  return <span className={`avatar ${large ? 'avatar-large' : ''} ${personal ? 'personal-avatar' : ''}`} aria-hidden="true">{initials.length > 1 ? initials[0] + initials[initials.length - 1] : initials[0] || 'P'}</span>;
}
export function FullPoem({ excerpt }: { excerpt: Excerpt }) {
  const selectionRef = useRef<HTMLSpanElement>(null);
  const poem = excerpt.poem;
  return <section className="full-poem" aria-label={`Full poem: ${poem.title}`}>
    <div className="poem-heading"><h2>{poem.title}</h2></div>
    <div className="poem-reader" tabIndex={0} aria-label={`Read ${poem.title}`}>
      {poem.lines.map((line, index) => <span key={index} ref={index === excerpt.start ? selectionRef : undefined} className={index >= excerpt.start && index < excerpt.end ? 'selected-line' : ''}>{line || '\u00a0'}</span>)}
    </div>
    <div className="poem-source"><button onClick={() => selectionRef.current?.scrollIntoView({ block: 'nearest', behavior: 'auto' })}>Find these lines</button><a href={poem.source?.url || `https://poetrydb.org/title/${encodeURIComponent(poem.title)}:abs`} target="_blank" rel="noreferrer">{poem.source?.name || 'PoetryDB'}<ArrowUpRight size={13}/></a></div>
  </section>;
}
export function PostCard({ excerpt, state, name, detail, onOpen, onLike, onBookmark, onReply, onCopy }: {
  excerpt: Excerpt; state?: SavedPost; name: string; detail: boolean;
  onOpen: () => void; onLike: () => void; onBookmark: () => void; onReply: () => void; onCopy: () => void;
}) {
  const poem = excerpt.poem;
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: PointerEvent) => { if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { setMenuOpen(false); menuButton.current?.focus(); } };
    document.addEventListener('pointerdown', close); document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', escape); };
  }, [menuOpen]);
  return <article className={`post ${detail ? 'post-detail' : ''} ${state?.replies.length ? 'has-replies' : ''}`} aria-label={`${poem.title} by ${poem.author}`} onClick={event => {
    if (!detail && !(event.target as HTMLElement).closest('a, button, input, textarea') && !window.getSelection()?.toString()) onOpen();
  }}>
    <div className="post-main"><a className="avatar-link" href={authorPath(poem.author)} aria-label={`View ${poem.author}'s profile`}><Avatar name={poem.author}/></a><div className="post-content">
      <div className="post-author"><a href={authorPath(poem.author)} className="author-name">{poem.author}</a><span className="author-handle">{authorHandle(poem.author)}</span><div className="post-options" ref={menuRef}><button ref={menuButton} className="icon-button" onClick={() => setMenuOpen(!menuOpen)} aria-label="Post options" aria-expanded={menuOpen}><MoreHorizontal size={20}/></button>{menuOpen && <div className="post-menu" role="group" aria-label="Post options" onClick={event => event.stopPropagation()}><button onClick={() => { onCopy(); setMenuOpen(false); }}><Copy size={17}/>Copy link</button><a href={`https://poetrydb.org/title/${encodeURIComponent(poem.title)}:abs`} target="_blank" rel="noreferrer" onClick={() => setMenuOpen(false)}><ArrowUpRight size={17}/>View source</a></div>}</div></div>
      <div className="post-origin"><span>From {poem.title}</span><span aria-hidden="true">·</span><span>{lineLabel(excerpt)}</span></div>
      {detail ? <FullPoem excerpt={excerpt}/> : <>
        <a className="post-text-link" href={poemPath(excerpt)} onClick={event => { event.preventDefault(); onOpen(); }} aria-label={`Read ${poem.title} in full`}><p className="verse">{excerptText(excerpt)}</p></a>
        <button className="read-poem-link" onClick={onOpen} aria-label="Read full poem">Show more</button>
      </>}
      <div className="post-actions">
        <button onClick={onReply} aria-label="Reply to these lines"><MessageCircle size={19}/><span>{state?.replies.length || ''}</span></button>
        <button className={state?.liked ? 'liked' : ''} onClick={onLike} aria-pressed={!!state?.liked} aria-label={state?.liked ? 'Unlike these lines' : 'Like these lines'}><Heart size={19} fill={state?.liked ? 'currentColor' : 'none'}/><span>{state?.liked ? '1' : ''}</span></button>
        <button className={state?.bookmarked ? 'bookmarked' : ''} onClick={onBookmark} aria-pressed={!!state?.bookmarked} aria-label={state?.bookmarked ? 'Remove bookmark' : 'Bookmark these lines'}><Bookmark size={19} fill={state?.bookmarked ? 'currentColor' : 'none'}/></button>
        <button onClick={onCopy} aria-label="Copy post link" title="Copy post link"><Upload size={19}/></button>
      </div>
    </div></div>
    {!!state?.replies.length && <div className="reply-thread" aria-label="Your replies">
      {(detail ? state.replies : state.replies.slice(-2)).map(reply => <div className="reply" key={reply.id}><Avatar name={name} personal/><div><div className="reply-author"><strong>{name}</strong><span>@you</span><time dateTime={new Date(reply.createdAt).toISOString()}>{new Date(reply.createdAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</time></div><p className="reply-context">Replying to <a href={authorPath(poem.author)}>{authorHandle(poem.author)}</a></p><p className="reply-text">{reply.text}</p></div></div>)}
      {!detail && state.replies.length > 2 && <button className="show-replies" onClick={onReply}>View all {state.replies.length} replies</button>}
    </div>}
  </article>;
}
