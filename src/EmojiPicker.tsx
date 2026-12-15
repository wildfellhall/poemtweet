import { useState } from 'react';
import { Search } from 'lucide-react';

const groups = [
  { name: 'Faces', icon: '😀', items: [
    ['😀', 'grinning happy'], ['😃', 'smiling big eyes'], ['😄', 'laughing happy'], ['😁', 'beaming smile'], ['😆', 'laughing squinting'], ['😅', 'sweat smile relieved'], ['😂', 'tears of joy laughing'], ['🤣', 'rolling laughing'], ['🙂', 'slight smile'], ['🙃', 'upside down ironic'], ['😉', 'wink'], ['😊', 'blushing smile'], ['🥹', 'holding back tears'], ['😍', 'heart eyes love'], ['🥰', 'smiling hearts'], ['😘', 'kiss'], ['😎', 'sunglasses cool'], ['🤓', 'nerd glasses'], ['🤔', 'thinking'], ['🫡', 'salute'], ['🤨', 'raised eyebrow'], ['😐', 'neutral'], ['🙄', 'eye roll'], ['😬', 'grimace'], ['🫠', 'melting'], ['😮‍💨', 'sigh exhale'], ['😴', 'sleeping'], ['🤯', 'mind blown'], ['🥳', 'party celebrate'], ['😤', 'huff frustrated'], ['😭', 'crying'], ['😔', 'sad pensive'], ['🥺', 'pleading'], ['😳', 'flushed'], ['👀', 'eyes looking'], ['💀', 'skull dead'],
  ] },
  { name: 'Gestures', icon: '👋', items: [
    ['👋', 'wave hello'], ['🤚', 'raised hand'], ['✋', 'stop hand'], ['👌', 'okay'], ['🤌', 'pinched fingers'], ['✌️', 'peace victory'], ['🤞', 'fingers crossed luck'], ['🤟', 'love you'], ['🤘', 'rock on'], ['🤙', 'call me'], ['👈', 'point left'], ['👉', 'point right'], ['👆', 'point up'], ['👇', 'point down'], ['👍', 'thumbs up yes'], ['👎', 'thumbs down no'], ['👏', 'clap applause'], ['🙌', 'raised hands celebration'], ['🫶', 'heart hands'], ['🙏', 'thanks prayer'], ['🤝', 'handshake'], ['💪', 'strong muscle'], ['✍️', 'writing'], ['🤷', 'shrug'],
  ] },
  { name: 'Hearts', icon: '💜', items: [
    ['❤️', 'red heart love'], ['🧡', 'orange heart'], ['💛', 'yellow heart'], ['💚', 'green heart'], ['💙', 'blue heart'], ['💜', 'purple heart'], ['🖤', 'black heart'], ['🤍', 'white heart'], ['🤎', 'brown heart'], ['🩷', 'pink heart'], ['🩵', 'light blue heart'], ['🩶', 'gray heart'], ['💔', 'broken heart'], ['❤️‍🩹', 'mending heart'], ['❤️‍🔥', 'heart fire'], ['💕', 'two hearts'], ['💖', 'sparkling heart'], ['💫', 'dizzy star'], ['✨', 'sparkles'], ['⭐', 'star'], ['🔥', 'fire'], ['💯', 'hundred perfect'], ['🎉', 'party popper'], ['🎊', 'confetti'],
  ] },
  { name: 'Life', icon: '🌿', items: [
    ['🌱', 'seedling growth'], ['🌿', 'herb leaf'], ['🌸', 'cherry blossom flower'], ['🌻', 'sunflower'], ['🌈', 'rainbow'], ['☀️', 'sun sunny'], ['🌙', 'moon night'], ['🌧️', 'rain cloud'], ['🌊', 'ocean wave'], ['🍂', 'autumn leaves'], ['🐈', 'cat'], ['🐕', 'dog'], ['🦋', 'butterfly'], ['🐝', 'bee'], ['🐸', 'frog'], ['🦉', 'owl'], ['☕', 'coffee tea'], ['🍵', 'green tea'], ['🍕', 'pizza'], ['🍝', 'pasta'], ['🍋', 'lemon'], ['🍓', 'strawberry'], ['🍰', 'cake'], ['🥂', 'cheers glasses'], ['📚', 'books reading'], ['✏️', 'pencil writing'], ['🎨', 'art paint'], ['🎧', 'headphones music'], ['🎵', 'music note'], ['🎬', 'movie film'], ['📷', 'camera photo'], ['💻', 'laptop computer'], ['💡', 'idea lightbulb'], ['🧠', 'brain mind'], ['🧩', 'puzzle'], ['🚀', 'rocket'], ['🚆', 'train travel'], ['✈️', 'plane travel'], ['🏡', 'home garden'], ['📍', 'pin location'], ['✅', 'check done'], ['❓', 'question'], ['🔖', 'bookmark'], ['📝', 'memo note'], ['⏳', 'hourglass time'], ['🕳️', 'hole void'], ['🪐', 'planet space'], ['🌌', 'galaxy universe'],
  ] },
];

export function EmojiPicker({ onSelect, onClose }: { onSelect: (emoji: string) => void; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('Faces');
  const emojis = query.trim() ? groups.flatMap(group => group.items).filter(([emoji, name]) => `${emoji} ${name}`.includes(query.toLowerCase().trim())) : groups.find(group => group.name === category)!.items;
  return <div className="popover emoji-picker" role="dialog" aria-label="Choose an emoji" onKeyDown={e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); }
    if (e.key === 'Enter' && e.target instanceof HTMLInputElement) e.preventDefault();
  }}>
    <label className="emoji-search"><Search size={17}/><input autoFocus aria-label="Search emojis" placeholder="Search emojis" value={query} onChange={e => setQuery(e.target.value)}/></label>
    <div className="emoji-categories" aria-label="Emoji categories">{groups.map(group => <button type="button" key={group.name} aria-label={group.name} aria-pressed={!query && category === group.name} onClick={() => { setCategory(group.name); setQuery(''); }}>{group.icon}</button>)}</div>
    <div className="emoji-heading">{query ? 'Search results' : category}</div>
    <div className="emoji-grid">{emojis.map(([emoji, name]) => <button type="button" key={emoji} title={name} aria-label={name} onClick={() => onSelect(emoji)}>{emoji}</button>)}</div>
    {!emojis.length && <p className="emoji-empty">No matching emojis.</p>}
  </div>;
}
