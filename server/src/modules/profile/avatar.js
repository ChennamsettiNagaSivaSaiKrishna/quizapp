// An avatar is a few named choices, never an uploaded picture or free-form markup.
import * as v from '../../lib/validate.js';

export const AVATAR_COLORS = ['violet', 'saffron', 'teal', 'rose', 'mint', 'cobalt', 'terracotta', 'graphite'];

export const AVATAR_STYLES = {
  buddy: { eyes: ['dots', 'happy', 'wink', 'glasses'], mouth: ['smile', 'grin', 'flat', 'open'], hat: ['none', 'cap', 'headphones', 'bun'] },
  people: { skin: ['light', 'tan', 'brown', 'deep'], hair: ['short', 'long', 'curly', 'bun', 'turban', 'hijab'], extra: ['none', 'glasses', 'beard', 'bindi'] },
  animal: { kind: ['cat', 'bear', 'panda', 'fox', 'rabbit', 'frog', 'owl', 'penguin'] },
  robot: { eyes: ['round', 'visor', 'square', 'single'], top: ['antenna', 'twin', 'bolts', 'none'] },
  planet: { kind: ['ringed', 'moon', 'craters', 'stripes', 'rocket', 'star'] },
  pixel: { pattern: ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'] },
  shape: { kind: ['circles', 'triangle', 'waves', 'blocks', 'flower', 'bolt'] },
};

export function readAvatar(value) {
  if (value === null) return null; // back to initials
  const bad = () => v.bad('Avatar is not valid');
  if (typeof value !== 'object' || Array.isArray(value)) throw bad();
  if (!Object.hasOwn(AVATAR_STYLES, value.style) || !AVATAR_COLORS.includes(value.color)) throw bad();
  const avatar = { style: value.style, color: value.color };
  for (const [part, choices] of Object.entries(AVATAR_STYLES[value.style])) {
    if (!choices.includes(value[part])) throw bad();
    avatar[part] = value[part];
  }
  return avatar;
}
