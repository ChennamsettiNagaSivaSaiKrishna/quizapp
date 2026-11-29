// The avatar choices. The server accepts exactly these (a test keeps the two in step).
export const AVATAR_COLORS = {
  violet: '#8b7cf0', saffron: '#f0a04a', teal: '#3dbdb0', rose: '#ee7fa8',
  mint: '#66c99a', cobalt: '#6f8cf0', terracotta: '#e0826a', graphite: '#9a9aa3',
};

export const AVATAR_STYLES = {
  buddy: { label: 'Buddy', parts: { eyes: ['dots', 'happy', 'wink', 'glasses'], mouth: ['smile', 'grin', 'flat', 'open'], hat: ['none', 'cap', 'headphones', 'bun'] } },
  people: { label: 'People', parts: { skin: ['light', 'tan', 'brown', 'deep'], hair: ['short', 'long', 'curly', 'bun', 'turban', 'hijab'], extra: ['none', 'glasses', 'beard', 'bindi'] } },
  animal: { label: 'Animals', parts: { kind: ['cat', 'bear', 'panda', 'fox', 'rabbit', 'frog', 'owl', 'penguin'] } },
  robot: { label: 'Robots', parts: { eyes: ['round', 'visor', 'square', 'single'], top: ['antenna', 'twin', 'bolts', 'none'] } },
  planet: { label: 'Space', parts: { kind: ['ringed', 'moon', 'craters', 'stripes', 'rocket', 'star'] } },
  pixel: { label: 'Pixel', parts: { pattern: ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'] } },
  shape: { label: 'Shapes', parts: { kind: ['circles', 'triangle', 'waves', 'blocks', 'flower', 'bolt'] } },
};

export const COLOR_NAMES = Object.keys(AVATAR_COLORS);

/** A valid avatar of this style, keeping whatever still applies from `from`. */
export function withStyle(style, from) {
  const avatar = { style, color: COLOR_NAMES.includes(from?.color) ? from.color : 'violet' };
  for (const [part, choices] of Object.entries(AVATAR_STYLES[style].parts)) {
    avatar[part] = choices.includes(from?.[part]) ? from[part] : choices[0];
  }
  return avatar;
}
