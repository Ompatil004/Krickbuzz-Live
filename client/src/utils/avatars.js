export const FUNKY_AVATARS = ['🏏', '🔥', '⚡', '👑', '🦁', '🚀', '😎', '🎯'];

export function getUserAvatar(name = '') {
  if (typeof window !== 'undefined' && name) {
    const saved = window.localStorage.getItem(`kb_avatar_${name}`);
    if (saved && FUNKY_AVATARS.includes(saved)) return saved;
  }
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return FUNKY_AVATARS[hash % FUNKY_AVATARS.length];
}

export function setUserAvatar(name, emoji) {
  if (typeof window !== 'undefined' && name && FUNKY_AVATARS.includes(emoji)) {
    window.localStorage.setItem(`kb_avatar_${name}`, emoji);
  }
}
