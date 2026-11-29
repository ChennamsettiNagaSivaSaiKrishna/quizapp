// Background patterns for the later themes, drawn as small repeating tiles.
export const svgUrl = (svg) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
export const rgba = (hex, a) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
};
const tile = (w, h, color, opacity, width, body) => ({
  size: `${w}px ${h}px`,
  image: svgUrl(`<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}' fill='none' stroke='${color}' stroke-opacity='${opacity.toFixed(3)}' stroke-width='${width}' stroke-linecap='round' stroke-linejoin='round'>${body}</svg>`),
});
const at = (list, draw) => list.map((item) => draw(...item)).join('');

/** Returns { image, size } for one of these patterns, or null for a name drawn elsewhere. */
export function drawnPattern(name, color, alpha, dark) {
  const a = dark ? alpha * 1.15 : alpha;
  switch (name) {
    case 'Bubbles':
      return tile(190, 190, color, a * 1.4, 1.6, at([[30, 36, 16], [88, 20, 6], [140, 62, 24], [56, 108, 8], [112, 140, 13], [170, 160, 7], [24, 170, 11], [178, 14, 4]],
        (x, y, r) => `<circle cx='${x}' cy='${y}' r='${r}'/><path d='M${x - r * 0.55} ${y - r * 0.15}a${r * 0.6} ${r * 0.6} 0 0 1 ${r * 0.4} -${r * 0.4}'/>`));
    case 'Leaves':
      return tile(170, 170, color, a * 1.3, 1.6, at([[34, 40, -30], [118, 26, 50], [78, 100, 15], [146, 112, -60], [30, 140, 75], [118, 152, -10]],
        (x, y, r) => `<g transform='translate(${x} ${y}) rotate(${r})'><path d='M-18 0Q0 -15 18 0Q0 15 -18 0Z'/><path d='M-23 0H12'/></g>`));
    case 'Rings':
      return tile(120, 120, color, a * 1.1, 1.4, at([[0, 0], [120, 0], [60, 60], [0, 120], [120, 120]],
        (x, y) => `<circle cx='${x}' cy='${y}' r='14'/><circle cx='${x}' cy='${y}' r='27'/><circle cx='${x}' cy='${y}' r='40'/>`));
    case 'Argyle':
      return tile(80, 120, color, a * 1.1, 1.3, `<path d='M40 0L80 60L40 120L0 60Z'/><path d='M0 0L80 120M80 0L0 120' stroke-dasharray='3 5'/>`);
    case 'Stars':
      return tile(200, 200, color, a * 1.8, 1.4, `${at([[30, 34, 8], [132, 70, 5], [70, 150, 6], [172, 172, 9]],
        (x, y, r) => `<path d='M${x} ${y - r}Q${x} ${y} ${x + r} ${y}Q${x} ${y} ${x} ${y + r}Q${x} ${y} ${x - r} ${y}Q${x} ${y} ${x} ${y - r}Z'/>`)}${at([[84, 24], [168, 28], [18, 96], [104, 108], [188, 116], [40, 188], [128, 160], [58, 70]],
        (x, y) => `<circle cx='${x}' cy='${y}' r='1.4'/>`)}`);
    case 'Beans':
      return tile(150, 150, color, a * 1.3, 1.6, at([[30, 32, 30], [104, 24, -40], [70, 82, 75], [130, 96, 10], [28, 122, -20], [98, 132, 50]],
        (x, y, r) => `<g transform='translate(${x} ${y}) rotate(${r})'><ellipse rx='9' ry='13'/><path d='M0 -13C-5 -4 5 4 0 13'/></g>`));
    case 'Blueprint':
      return tile(96, 96, color, a * 1.2, 1, `<path d='M0 0H96M0 48H96M0 0V96M48 0V96'/><path d='M44 48h8M48 44v8' stroke-width='2'/><circle cx='48' cy='48' r='9'/><path d='M0 24H96M0 72H96M24 0V96M72 0V96' stroke-opacity='${(a * 0.45).toFixed(3)}'/>`);
    case 'Dots':
      return { size: '22px 22px', image: `radial-gradient(${rgba(color, a * 1.3)} 1.5px, transparent 2px)` };
    case 'Confetti':
      return tile(170, 170, color, a * 1.5, 3, at([[22, 30, 20], [90, 18, 110], [148, 48, 60], [54, 78, 150], [118, 96, 30], [24, 128, 80], [84, 148, 5], [152, 138, 130]],
        (x, y, r) => `<path d='M-6 0h12' transform='translate(${x} ${y}) rotate(${r})'/>`) + at([[58, 40], [128, 20], [150, 100], [60, 118], [20, 76], [120, 160]], (x, y) => `<circle cx='${x}' cy='${y}' r='1.2'/>`));
    case 'Honeycomb':
      return tile(56, 97, color, a * 1.2, 1.4, `<path d='M28 0V16L56 32V65L28 81L0 65V32L28 16M28 81V97'/>`);
    case 'Ruled paper':
      return { size: '100% 28px, 100% 100%', image: `linear-gradient(transparent 27px, ${rgba(color, a * 1.2)} 27px), linear-gradient(90deg, transparent 31px, ${rgba('#d6455d', a * 1.6)} 31px 32.5px, transparent 32.5px)` };
    case 'Chalk marks':
      return tile(220, 220, color, a * 1.3, 1.5, `<path d='M24 40h30M39 25v30'/><path d='M120 28l22 38h-44z'/><circle cx='190' cy='44' r='16'/><path d='M30 108q10-20 20 0t20 0'/><path d='M112 112h26M112 122h26'/><path d='M172 100l20 20M192 100l-20 20'/><rect x='28' y='160' width='30' height='30'/><path d='M104 190l12-30 8 30 6-16h26'/><path d='M180 164c-14 0-14 26 0 26'/>`);
    case 'Circuit':
      return tile(160, 160, color, a * 1.3, 1.4, `<path d='M0 30H44L64 50H104'/><path d='M160 30H132V84L112 104H70'/><path d='M30 160V120L50 100'/><path d='M96 160V136H138L160 114'/><path d='M0 78H20'/><path d='M96 0V18'/>${at([[108, 50], [66, 104], [53, 97], [23, 78], [96, 21]], (x, y) => `<circle cx='${x}' cy='${y}' r='3.5'/>`)}`);
    default:
      return null;
  }
}
