/** Built-in avatar library: profiles store only "preset:<id>", never an uploaded image. */
export type AvatarPreset = { id: string; emoji: string; bg: string };
const BGS = ['#00c875', '#3b82f6', '#ec4899', '#f59e0b', '#8b5cf6', '#14b8a6'];
const GROUPS: { key: string; label: string; emojis: string[] }[] = [
  { key: 'boys', label: 'شباب', emojis: ['👦', '🧑', '👨', '🧔', '👱‍♂️', '👨‍🦱', '👨‍🦰', '👨‍🎓', '🧑‍💻', '🕺', '🤴', '🦸‍♂️'] },
  { key: 'girls', label: 'بنات', emojis: ['👧', '👩', '👱‍♀️', '👩‍🦱', '👩‍🦰', '🧕', '👩‍🎓', '👩‍💻', '💃', '👸', '🦸‍♀️', '🧚‍♀️'] },
  { key: 'kids', label: 'أطفال', emojis: ['👶', '🧒', '🐣', '🧸', '🎈', '🍭', '🐼', '🐱', '🐶', '🐰', '🦁', '🐥'] },
  { key: 'hearts', label: 'قلوب ونجوم', emojis: ['❤️', '💚', '💙', '💜', '🧡', '💖', '💫', '⭐', '🌟', '✨', '🌙', '☀️'] },
  { key: 'nature', label: 'ورود وطبيعة', emojis: ['🌹', '🌸', '🌺', '🌻', '🌷', '🌼', '🍀', '🌿', '🌴', '🌊', '🏔️', '🦋'] },
  { key: 'symbols', label: 'رموز وأشكال', emojis: ['💎', '👑', '🔥', '⚡', '🎵', '🎮', '⚽', '🚀', '🎯', '🍉', '🌈', '🪐'] },
];
export const AVATAR_GROUPS = GROUPS.map((g) => ({
  key: g.key,
  label: g.label,
  items: g.emojis.flatMap((emoji, i) =>
    [0, 3].map((shift) => ({ id: `${g.key}-${i}-${shift}`, emoji, bg: BGS[(i + shift) % BGS.length]! })),
  ),
}));
const ALL = new Map(AVATAR_GROUPS.flatMap((g) => g.items).map((a) => [a.id, a]));
export function presetAvatar(value: string | null | undefined): AvatarPreset | null {
  if (!value?.startsWith('preset:')) return null;
  return ALL.get(value.slice(7)) ?? null;
}
