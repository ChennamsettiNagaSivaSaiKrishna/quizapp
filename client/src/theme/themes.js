import { drawnPattern, rgba, svgUrl } from './patterns.js';

// Twenty-one themes: each pairs an accent palette with a background texture, in light and dark.
// Accents pass 4.5:1 with their on-accent text colour (Mint in light mode is just under, at 4.33).
export const THEMES = [
  { id: 'lavender', name: 'Lavender', texture: 'Doodles',
    light: { acc: '#6c5ce7', accink: '#5444d6', onacc: '#ffffff', bg: '#f1eef6', surface: '#fbf9fe', ink: '#251f3d', ink2: '#57506f', mute: '#726b88' },
    dark: { acc: '#8f84f2', accink: '#aca3f6', onacc: '#120f24', bg: '#15122a', surface: '#1f1b39', ink: '#f2eefc', ink2: '#bab2d6', mute: '#938ab1' } },
  { id: 'saffron', name: 'Saffron', texture: 'Halftone',
    light: { acc: '#b35710', accink: '#9c4b0d', onacc: '#ffffff', bg: '#f5efe7', surface: '#fffbf6', ink: '#2a1f14', ink2: '#5f4e3d', mute: '#7a6855' },
    dark: { acc: '#f0953f', accink: '#f5ad69', onacc: '#1e0f02', bg: '#19130d', surface: '#241c14', ink: '#f6ede2', ink2: '#c2b19d', mute: '#9a8a77' } },
  { id: 'teal', name: 'Teal', texture: 'Waves',
    light: { acc: '#0e7c73', accink: '#0b6b63', onacc: '#ffffff', bg: '#ecf3f2', surface: '#f9fcfb', ink: '#11211f', ink2: '#435d59', mute: '#5f7773' },
    dark: { acc: '#34c0b2', accink: '#5fd3c7', onacc: '#04211e', bg: '#0c1716', surface: '#14221f', ink: '#e6f2f0', ink2: '#a3bbb7', mute: '#7f9894' } },
  { id: 'rose', name: 'Rose', texture: 'Terrazzo',
    light: { acc: '#c2386a', accink: '#a92f5c', onacc: '#ffffff', bg: '#f6eef1', surface: '#fffafb', ink: '#2b1820', ink2: '#634a54', mute: '#7e646e' },
    dark: { acc: '#ec6f9c', accink: '#f292b5', onacc: '#2a0614', bg: '#1a0f14', surface: '#26171e', ink: '#f8eaf0', ink2: '#c9aab6', mute: '#a0838f' } },
  { id: 'mint', name: 'Mint', texture: 'Graph paper',
    light: { acc: '#1f8a5b', accink: '#19774e', onacc: '#ffffff', bg: '#edf4ef', surface: '#fafdfb', ink: '#142219', ink2: '#475d50', mute: '#62766a' },
    dark: { acc: '#4cc38a', accink: '#6fd3a2', onacc: '#052014', bg: '#0d1611', surface: '#15211a', ink: '#e7f3ec', ink2: '#a6bcae', mute: '#82998a' } },
  { id: 'cobalt', name: 'Cobalt', texture: 'Linen',
    light: { acc: '#2f56d0', accink: '#2849b6', onacc: '#ffffff', bg: '#edf0f7', surface: '#fafbfe', ink: '#141a2c', ink2: '#49526a', mute: '#656e86' },
    dark: { acc: '#6f8cff', accink: '#93a8ff', onacc: '#070d26', bg: '#0c1020', surface: '#151b2f', ink: '#e9edfa', ink2: '#a7b0cc', mute: '#828ca8' } },
  { id: 'terracotta', name: 'Terracotta', texture: 'Contours',
    light: { acc: '#b04a2b', accink: '#9a3f23', onacc: '#ffffff', bg: '#f5eee9', surface: '#fffaf6', ink: '#2a1a14', ink2: '#614a40', mute: '#7c6459' },
    dark: { acc: '#e57a57', accink: '#ef9a7e', onacc: '#2a0b02', bg: '#1a110d', surface: '#261a14', ink: '#f6e9e2', ink2: '#c4aa9e', mute: '#9c8478' } },
  { id: 'graphite', name: 'Graphite', texture: 'Grain',
    light: { acc: '#a15c00', accink: '#8f5200', onacc: '#ffffff', bg: '#f0f0ef', surface: '#fbfbfa', ink: '#18181a', ink2: '#4e4e53', mute: '#6b6b70' },
    dark: { acc: '#f0a92e', accink: '#f3b957', onacc: '#1a1203', bg: '#121213', surface: '#1c1c1e', ink: '#ededed', ink2: '#a3a3a8', mute: '#85858b' } },
  { id: 'ocean', name: 'Ocean', texture: 'Bubbles',
    light: { acc: '#0369a1', accink: '#035d8f', onacc: '#ffffff', bg: '#ebf3f8', surface: '#f8fcfe', ink: '#0d2230', ink2: '#3d5666', mute: '#566f7f' },
    dark: { acc: '#38bdf8', accink: '#6fd0fa', onacc: '#04202f', bg: '#09151d', surface: '#112230', ink: '#e4f2fa', ink2: '#a2bccb', mute: '#7e98a8' } },
  { id: 'forest', name: 'Forest', texture: 'Leaves',
    light: { acc: '#4d6b1f', accink: '#415c18', onacc: '#ffffff', bg: '#f0f2e8', surface: '#fbfcf6', ink: '#1d2311', ink2: '#4d5639', mute: '#67704f' },
    dark: { acc: '#a3c964', accink: '#bada85', onacc: '#172104', bg: '#11150c', surface: '#1b2113', ink: '#eef3e2', ink2: '#b3bd9d', mute: '#8e9879' } },
  { id: 'plum', name: 'Plum', texture: 'Rings',
    light: { acc: '#86308a', accink: '#772a7b', onacc: '#ffffff', bg: '#f4eef4', surface: '#fdfafd', ink: '#291629', ink2: '#5d445e', mute: '#775e78' },
    dark: { acc: '#d58ad8', accink: '#e2a8e4', onacc: '#290a2b', bg: '#170e18', surface: '#231724', ink: '#f6eaf6', ink2: '#c4abc5', mute: '#9d849e' } },
  { id: 'maroon', name: 'Maroon', texture: 'Argyle',
    light: { acc: '#8c2f39', accink: '#7d2831', onacc: '#ffffff', bg: '#f5eeec', surface: '#fffbfa', ink: '#2a1517', ink2: '#5f4446', mute: '#795d5f' },
    dark: { acc: '#e58f97', accink: '#eeabb1', onacc: '#2c070b', bg: '#180d0e', surface: '#241516', ink: '#f7e9ea', ink2: '#c6acae', mute: '#9f8486' } },
  { id: 'midnight', name: 'Midnight', texture: 'Stars',
    light: { acc: '#283c78', accink: '#223467', onacc: '#ffffff', bg: '#eeeff4', surface: '#fbfbfd', ink: '#14182b', ink2: '#454b66', mute: '#606680' },
    dark: { acc: '#e9c46a', accink: '#efd28c', onacc: '#231a03', bg: '#0a0d1a', surface: '#131728', ink: '#eceef8', ink2: '#abb0c8', mute: '#858ba6' } },
  { id: 'coffee', name: 'Coffee', texture: 'Beans',
    light: { acc: '#7a5236', accink: '#6b472e', onacc: '#ffffff', bg: '#f2ede8', surface: '#fdfaf7', ink: '#261b13', ink2: '#574638', mute: '#706052' },
    dark: { acc: '#d2a679', accink: '#ddbc98', onacc: '#251505', bg: '#15100c', surface: '#211a14', ink: '#f3eae1', ink2: '#bfae9f', mute: '#98887a' } },
  { id: 'slate', name: 'Slate', texture: 'Blueprint',
    light: { acc: '#3b5b7a', accink: '#32506c', onacc: '#ffffff', bg: '#eef1f4', surface: '#fbfcfd', ink: '#17202a', ink2: '#475563', mute: '#5f6d7c' },
    dark: { acc: '#8fb4d8', accink: '#abc7e2', onacc: '#0b1c2c', bg: '#0f1317', surface: '#191f25', ink: '#e8eef4', ink2: '#a7b3bf', mute: '#838f9c' } },
  { id: 'mono', name: 'Mono', texture: 'Dots',
    light: { acc: '#1f1f23', accink: '#1f1f23', onacc: '#ffffff', bg: '#f1f1f1', surface: '#fcfcfc', ink: '#141416', ink2: '#48484d', mute: '#66666c' },
    dark: { acc: '#ececef', accink: '#f4f4f5', onacc: '#141416', bg: '#0f0f10', surface: '#1a1a1c', ink: '#f0f0f2', ink2: '#acacb2', mute: '#88888e' } },
  { id: 'citrus', name: 'Citrus', texture: 'Confetti',
    light: { acc: '#527000', accink: '#476100', onacc: '#ffffff', bg: '#f4f5e9', surface: '#fdfef8', ink: '#20240f', ink2: '#505636', mute: '#69704c' },
    dark: { acc: '#c6f03c', accink: '#d3f46a', onacc: '#1a2200', bg: '#12140a', surface: '#1c1f11', ink: '#f1f5e0', ink2: '#b6bd9b', mute: '#909877' } },
  { id: 'honey', name: 'Honey', texture: 'Honeycomb',
    light: { acc: '#8a6100', accink: '#775300', onacc: '#ffffff', bg: '#f8f2e2', surface: '#fffcf2', ink: '#2a220c', ink2: '#5d5134', mute: '#766a4b' },
    dark: { acc: '#f5c542', accink: '#f8d470', onacc: '#241a00', bg: '#17130a', surface: '#231e11', ink: '#f7f0dc', ink2: '#c2b794', mute: '#9b9071' } },
  { id: 'notebook', name: 'Notebook', texture: 'Ruled paper',
    light: { acc: '#1d4ed8', accink: '#1a45bf', onacc: '#ffffff', bg: '#f6f3ea', surface: '#fffdf6', ink: '#1b2038', ink2: '#474d68', mute: '#62687f' },
    dark: { acc: '#8aadff', accink: '#a8c2ff', onacc: '#08153a', bg: '#13141a', surface: '#1d1f27', ink: '#ecedf4', ink2: '#adb0c0', mute: '#888b9d' } },
  { id: 'chalkboard', name: 'Chalkboard', texture: 'Chalk marks',
    light: { acc: '#2f5d50', accink: '#284f44', onacc: '#ffffff', bg: '#ecf1ee', surface: '#f9fcfa', ink: '#14231e', ink2: '#43574f', mute: '#5b6f67' },
    dark: { acc: '#f0e08c', accink: '#f4e8a9', onacc: '#221e02', bg: '#14211d', surface: '#1d2d28', ink: '#eef4f0', ink2: '#b4c6be', mute: '#90a49b' } },
  { id: 'circuit', name: 'Circuit', texture: 'Circuit',
    light: { acc: '#0b7285', accink: '#096373', onacc: '#ffffff', bg: '#ebf2f2', surface: '#f8fcfc', ink: '#0c2023', ink2: '#3d5559', mute: '#566e72' },
    dark: { acc: '#2ee6a8', accink: '#66edc0', onacc: '#022418', bg: '#080f10', surface: '#101c1d', ink: '#e2f4ef', ink2: '#9fbbb5', mute: '#7b9892' } },
];

const SEMANTIC = {
  light: { good: '#23955a', warn: '#d99a0b', bad: '#e5484d' },
  dark: { good: '#4cc38a', warn: '#f4b400', bad: '#ef5b60' },
};

const CONTOURS = (() => {
  let paths = '';
  for (let k = 1; k <= 6; k += 1) {
    const r = 18 + k * 18;
    let d = '';
    for (let i = 0; i <= 48; i += 1) {
      const a = (i / 48) * Math.PI * 2;
      const rr = r + Math.sin(a * 3 + k) * 6 + Math.cos(a * 5) * 3;
      d += `${i ? 'L' : 'M'}${(140 + rr * Math.cos(a)).toFixed(1)} ${(140 + rr * Math.sin(a)).toFixed(1)}`;
    }
    paths += `<path d='${d}Z'/>`;
  }
  return paths;
})();
const TERRAZZO = [[20, 30, 9, 5, 20], [90, 18, 6, 4, 60], [150, 50, 10, 6, -30], [40, 100, 5, 5, 0], [120, 110, 12, 7, 40], [180, 140, 6, 4, 10],
  [60, 160, 9, 6, -50], [150, 180, 5, 3, 80], [20, 190, 7, 4, 30], [100, 60, 4, 4, 0], [190, 90, 4, 3, 0], [80, 130, 3, 3, 0]];

/** Returns { image, size } for CSS background-image / background-size. */
export function texture(name, color, alpha, dark) {
  const drawn = drawnPattern(name, color, alpha, dark);
  if (drawn) return drawn;
  const a = dark ? alpha * 1.35 : alpha;
  switch (name) {
    case 'Doodles':
      return { size: '180px 180px', image: svgUrl(`<svg xmlns='http://www.w3.org/2000/svg' width='180' height='180' fill='none' stroke='${color}' stroke-opacity='${a * 1.4}' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><circle cx='30' cy='34' r='9'/><path d='M120 22v16M112 30h16'/><path d='M66 96l12-20 12 20z'/><path d='M120 112c8-8 16 8 24 0s16 8 24 0'/><path d='M14 136c10 4 18-10 28-4'/><rect x='96' y='140' width='16' height='16' rx='4' transform='rotate(18 104 148)'/><path d='M156 56l3 7 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z'/><circle cx='58' cy='162' r='2'/></svg>`) };
    case 'Halftone':
      return { size: '14px 14px', image: `radial-gradient(${rgba(color, a * 1.6)} 1.4px, transparent 1.8px)` };
    case 'Waves':
      return { size: '120px 30px', image: svgUrl(`<svg xmlns='http://www.w3.org/2000/svg' width='120' height='30' fill='none' stroke='${color}' stroke-opacity='${a * 1.3}' stroke-width='1.6'><path d='M0 10q15-8 30 0t30 0t30 0t30 0'/><path d='M0 25q15-8 30 0t30 0t30 0t30 0' stroke-opacity='${a * 0.6}'/></svg>`) };
    case 'Terrazzo':
      return { size: '210px 210px', image: svgUrl(`<svg xmlns='http://www.w3.org/2000/svg' width='210' height='210'>${TERRAZZO.map(([x, y, rx, ry, rot], i) => `<ellipse cx='${x}' cy='${y}' rx='${rx}' ry='${ry}' transform='rotate(${rot} ${x} ${y})' fill='${color}' fill-opacity='${(a * [1.6, 1, 0.6][i % 3]).toFixed(3)}'/>`).join('')}</svg>`) };
    case 'Graph paper':
      return { size: '48px 48px, 48px 48px, 12px 12px, 12px 12px', image: [
        `linear-gradient(${rgba(color, a * 1.1)} 1px, transparent 1px)`, `linear-gradient(90deg, ${rgba(color, a * 1.1)} 1px, transparent 1px)`,
        `linear-gradient(${rgba(color, a * 0.45)} 1px, transparent 1px)`, `linear-gradient(90deg, ${rgba(color, a * 0.45)} 1px, transparent 1px)`].join(', ') };
    case 'Linen':
      return { size: 'auto', image: `repeating-linear-gradient(45deg, ${rgba(color, a)} 0 1px, transparent 1px 7px), repeating-linear-gradient(-45deg, ${rgba(color, a * 0.55)} 0 1px, transparent 1px 7px)` };
    case 'Contours':
      return { size: '280px 280px', image: svgUrl(`<svg xmlns='http://www.w3.org/2000/svg' width='280' height='280' fill='none' stroke='${color}' stroke-opacity='${a * 1.3}' stroke-width='1.4'>${CONTOURS}</svg>`) };
    default: {
      const n = parseInt(color.slice(1), 16);
      const [r, g, b] = [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
      return { size: '180px 180px', image: svgUrl(`<svg xmlns='http://www.w3.org/2000/svg' width='180' height='180'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 ${r} 0 0 0 0 ${g} 0 0 0 0 ${b} 0 0 0 ${(a * 9).toFixed(2)} -0.9'/></filter><rect width='100%' height='100%' filter='url(#n)'/></svg>`) };
    }
  }
}

export const findTheme = (id) => THEMES.find((theme) => theme.id === id) || THEMES[0];

/** Writes the theme's tokens onto <html>. */
export function applyTheme({ themeId, dark }) {
  const theme = findTheme(themeId);
  const palette = dark ? theme.dark : theme.light;
  const strong = texture(theme.texture, palette.acc, 0.16, dark);
  const soft = texture(theme.texture, palette.acc, 0.07, dark);
  const onAccent = texture(theme.texture, '#ffffff', 0.3, false);
  const root = document.documentElement;
  const tokens = { ...palette, ...SEMANTIC[dark ? 'dark' : 'light'], tex: strong.image, 'tex-soft': soft.image, 'tex-on-acc': onAccent.image, 'tex-size': strong.size };
  for (const [name, value] of Object.entries(tokens)) root.style.setProperty(`--${name}`, value);
  root.classList.toggle('dark', dark);
  root.style.colorScheme = dark ? 'dark' : 'light';
}

/** Small preview art for a theme card or chip. */
export function swatchStyle(theme, dark) {
  const palette = dark ? theme.dark : theme.light;
  const art = texture(theme.texture, palette.acc, 0.22, dark);
  return { backgroundColor: palette.bg, backgroundImage: art.image, backgroundSize: art.size };
}
export const accentOf = (theme, dark) => (dark ? theme.dark : theme.light).acc;
