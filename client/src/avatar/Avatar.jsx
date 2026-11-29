// Avatars are drawn here from a few named choices. No uploads, no raw markup.
import { useId } from 'react';
import { AVATAR_COLORS, AVATAR_STYLES } from './parts.js';

const INK = '#2a2140';
const line = { fill: 'none', stroke: INK, strokeWidth: 4, strokeLinecap: 'round', strokeLinejoin: 'round' };
const SKIN = { light: '#f6d3b8', tan: '#e0ac80', brown: '#b57a52', deep: '#7c4f33' };

const BuddyEyes = {
  dots: <><circle cx="38" cy="48" r="4.5" fill={INK} /><circle cx="62" cy="48" r="4.5" fill={INK} /></>,
  happy: <path d="M32 50q6-8 12 0M56 50q6-8 12 0" {...line} />,
  wink: <><circle cx="38" cy="48" r="4.5" fill={INK} /><path d="M56 48h12" {...line} /></>,
  glasses: <><circle cx="38" cy="48" r="3.5" fill={INK} /><circle cx="62" cy="48" r="3.5" fill={INK} /><path d="M28 48a10 10 0 1 0 20 0a10 10 0 1 0-20 0M52 48a10 10 0 1 0 20 0a10 10 0 1 0-20 0M48 46h4" {...line} strokeWidth={2.5} /></>,
};
const BuddyMouth = {
  smile: <path d="M40 64q10 9 20 0" {...line} />,
  grin: <path d="M37 62h26q-3 14-13 14t-13-14z" fill={INK} />,
  flat: <path d="M42 67h16" {...line} />,
  open: <ellipse cx="50" cy="68" rx="6" ry="7" fill={INK} />,
};
const BuddyHat = {
  none: null,
  cap: <><path d="M22 32q4-22 28-22t28 22z" fill={INK} /><path d="M62 30h28q2 6-6 6H66z" fill={INK} /></>,
  headphones: <><path d="M14 52q0-40 36-40t36 40" {...line} strokeWidth={6} /><rect x="7" y="46" width="12" height="22" rx="6" fill={INK} /><rect x="81" y="46" width="12" height="22" rx="6" fill={INK} /></>,
  bun: <><circle cx="50" cy="13" r="12" fill={INK} /><path d="M20 38q5-22 30-22t30 22q-16-10-30-10t-30 10z" fill={INK} /></>,
};

function buddy(a, color, shade) {
  return <><circle cx="50" cy="52" r="40" fill={color} /><circle cx="50" cy="52" r="40" fill={shade} />{BuddyEyes[a.eyes]}{BuddyMouth[a.mouth]}{BuddyHat[a.hat]}</>;
}

function people(a, color, shade) {
  const skin = SKIN[a.skin];
  const hair = '#2b1d16';
  return (
    <>
      <circle cx="50" cy="50" r="48" fill={color} />
      <circle cx="50" cy="50" r="48" fill={shade} />
      {a.hair === 'long' && <path d="M22 48q0-32 28-32t28 32v32H22z" fill={hair} />}
      {a.hair === 'hijab' && <path d="M18 54q0-42 32-42t32 42q0 28-12 40H30Q18 82 18 54z" fill={INK} />}
      <path d="M24 100q4-24 26-24t26 24z" fill={INK} />
      {a.hair !== 'hijab' && <rect x="43" y="62" width="14" height="18" rx="6" fill={skin} />}
      <ellipse cx="50" cy="48" rx={a.hair === 'hijab' ? 19 : 22} ry={a.hair === 'hijab' ? 23 : 25} fill={skin} />
      {a.hair === 'short' && <path d="M27 44q-2-24 23-24t23 24q-8-12-23-12t-23 12z" fill={hair} />}
      {a.hair === 'long' && <path d="M27 46q0-26 23-26t23 26q-14-4-22-16q-8 12-24 16z" fill={hair} />}
      {a.hair === 'curly' && [[32, 32], [40, 24], [50, 21], [60, 24], [68, 32], [73, 42], [27, 42]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="9" fill={hair} />)}
      {a.hair === 'bun' && <><circle cx="50" cy="17" r="10" fill={hair} /><path d="M27 44q0-22 23-22t23 22q-10-10-23-10t-23 10z" fill={hair} /></>}
      {a.hair === 'turban' && <><path d="M25 42q-2-32 25-32t25 32q-12-9-25-9t-25 9z" fill="#c9522f" /><path d="M28 33q22-20 44 0M34 23q18-12 32 4" {...line} stroke="#fff" strokeOpacity=".45" strokeWidth={2.5} /></>}
      <circle cx="42" cy="49" r="3" fill={INK} /><circle cx="58" cy="49" r="3" fill={INK} />
      <path d="M43 60q7 6 14 0" {...line} strokeWidth={2.5} />
      {a.extra === 'glasses' && <path d="M34 49a8 8 0 1 0 16 0a8 8 0 1 0-16 0M50 49a8 8 0 1 0 16 0a8 8 0 1 0-16 0" {...line} strokeWidth={2} />}
      {a.extra === 'beard' && <path d="M29 52q2 24 21 24t21-24q-4 10-10 9q-5-6-11-2q-6-4-11 2q-6 1-10-9z" fill={hair} />}
      {a.extra === 'bindi' && <circle cx="50" cy="39" r="2.6" fill="#c4213c" />}
    </>
  );
}

function animal(a, color, shade) {
  const eyes = <><circle cx="38" cy="50" r="4.5" fill={INK} /><circle cx="62" cy="50" r="4.5" fill={INK} /></>;
  const head = (fill) => <><circle cx="50" cy="56" r="34" fill={fill} /><circle cx="50" cy="56" r="34" fill={shade} /></>;
  const nose = <><path d="M45 61h10l-5 6z" fill={INK} /><path d="M50 67q-4 7-10 3M50 67q4 7 10 3" {...line} strokeWidth={2.5} /></>;
  switch (a.kind) {
    case 'cat': return <><path d="M20 46L22 10l24 18zM80 46L78 10L54 28z" fill={color} />{head(color)}{eyes}{nose}<path d="M10 60h18M12 70l17-4M90 60H72M88 70l-17-4" {...line} strokeWidth={2} /></>;
    case 'bear': return <><circle cx="24" cy="28" r="14" fill={color} /><circle cx="76" cy="28" r="14" fill={color} />{head(color)}<ellipse cx="50" cy="68" rx="16" ry="13" fill="#fff" fillOpacity=".6" />{eyes}{nose}</>;
    case 'panda': return <><circle cx="24" cy="28" r="14" fill={INK} /><circle cx="76" cy="28" r="14" fill={INK} />{head('#fdfcfa')}<ellipse cx="37" cy="51" rx="11" ry="13" fill={color} /><ellipse cx="63" cy="51" rx="11" ry="13" fill={color} />{eyes}{nose}</>;
    case 'fox': return <><path d="M16 50L18 8l28 24zM84 50L82 8L54 32z" fill={color} />{head(color)}<path d="M18 62q20 0 32 20q12-20 32-20q-8 28-32 28t-32-28z" fill="#fff" fillOpacity=".85" />{eyes}<circle cx="50" cy="72" r="5" fill={INK} /></>;
    case 'rabbit': return <><ellipse cx="36" cy="22" rx="9" ry="22" fill={color} /><ellipse cx="64" cy="22" rx="9" ry="22" fill={color} /><ellipse cx="36" cy="22" rx="4" ry="15" fill="#fff" fillOpacity=".55" /><ellipse cx="64" cy="22" rx="4" ry="15" fill="#fff" fillOpacity=".55" />{head(color)}{eyes}{nose}</>;
    case 'frog': return <><circle cx="30" cy="30" r="15" fill={color} /><circle cx="70" cy="30" r="15" fill={color} />{head(color)}<circle cx="30" cy="30" r="9" fill="#fff" /><circle cx="70" cy="30" r="9" fill="#fff" /><circle cx="30" cy="31" r="4.5" fill={INK} /><circle cx="70" cy="31" r="4.5" fill={INK} /><path d="M28 66q22 18 44 0" {...line} /></>;
    case 'owl': return <><path d="M18 40L24 12l20 16zM82 40L76 12L56 28z" fill={color} />{head(color)}<circle cx="36" cy="50" r="14" fill="#fff" /><circle cx="64" cy="50" r="14" fill="#fff" />{eyes}<path d="M44 60h12l-6 11z" fill="#e8a03a" /></>;
    default: return <>{head(INK)}<path d="M50 34q-30-8-26 22q4 32 26 32t26-32q4-30-26-22z" fill="#fff" />{eyes}<path d="M42 60h16l-8 10z" fill="#e8a03a" /><circle cx="34" cy="64" r="5" fill={color} /><circle cx="66" cy="64" r="5" fill={color} /></>;
  }
}

function robot(a, color, shade) {
  return (
    <>
      {a.top === 'antenna' && <><path d="M50 28V12" {...line} /><circle cx="50" cy="10" r="6" fill={color} /></>}
      {a.top === 'twin' && <><path d="M34 28L24 10M66 28l10-18" {...line} /><circle cx="24" cy="10" r="5" fill={color} /><circle cx="76" cy="10" r="5" fill={color} /></>}
      <rect x="16" y="26" width="68" height="62" rx="18" fill={color} /><rect x="16" y="26" width="68" height="62" rx="18" fill={shade} />
      {a.top === 'bolts' && <><rect x="6" y="46" width="12" height="20" rx="4" fill={INK} /><rect x="82" y="46" width="12" height="20" rx="4" fill={INK} /></>}
      {a.eyes === 'round' && <><circle cx="37" cy="50" r="9" fill="#fff" /><circle cx="63" cy="50" r="9" fill="#fff" /><circle cx="37" cy="50" r="4" fill={INK} /><circle cx="63" cy="50" r="4" fill={INK} /></>}
      {a.eyes === 'visor' && <><rect x="26" y="42" width="48" height="17" rx="8.5" fill={INK} /><circle cx="40" cy="50.5" r="3.5" fill="#7ef0d8" /><circle cx="60" cy="50.5" r="3.5" fill="#7ef0d8" /></>}
      {a.eyes === 'square' && <><rect x="29" y="42" width="15" height="15" rx="3" fill={INK} /><rect x="56" y="42" width="15" height="15" rx="3" fill={INK} /></>}
      {a.eyes === 'single' && <><circle cx="50" cy="50" r="13" fill="#fff" /><circle cx="50" cy="50" r="6" fill={INK} /></>}
      <rect x="34" y="68" width="32" height="10" rx="5" fill="#fff" fillOpacity=".8" /><path d="M42 68v10M50 68v10M58 68v10" {...line} strokeWidth={1.5} />
    </>
  );
}

function planet(a, color, shade) {
  const sky = <circle cx="50" cy="50" r="48" fill="#231c44" />;
  const stars = [[16, 30], [78, 18], [86, 62], [22, 76], [52, 12], [68, 86]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.8" fill="#fff" />);
  const globe = (r) => <><circle cx="50" cy="50" r={r} fill={color} /><circle cx="50" cy="50" r={r} fill={shade} /></>;
  let body;
  switch (a.kind) {
    case 'ringed': body = <>{globe(25)}<ellipse cx="50" cy="52" rx="42" ry="11" transform="rotate(-16 50 52)" fill="none" stroke="#f4d58a" strokeWidth="5" strokeDasharray="120 60" strokeDashoffset="-4" /></>; break;
    case 'moon': body = <><circle cx="50" cy="50" r="30" fill={color} /><circle cx="63" cy="40" r="26" fill="#231c44" /></>; break;
    case 'craters': body = <>{globe(32)}<circle cx="40" cy="40" r="8" fill="#000" fillOpacity=".18" /><circle cx="62" cy="56" r="11" fill="#000" fillOpacity=".18" /><circle cx="42" cy="66" r="5" fill="#000" fillOpacity=".18" /></>; break;
    case 'stripes': body = <>{globe(32)}<path d="M20 40q30 10 60 0M19 54q31 12 62 0M26 69q24 8 48 0" fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="5" /></>; break;
    case 'rocket': body = <><path d="M50 14q20 18 14 52H36Q30 32 50 14z" fill="#fdfcfa" /><circle cx="50" cy="40" r="8" fill={color} stroke={INK} strokeWidth="3" /><path d="M36 52L22 74l16-6zM64 52l14 22l-16-6z" fill={color} /><path d="M42 68q8 24 16 0z" fill="#f0a04a" /></>; break;
    default: body = <><path d="M50 16l10 22l24 3l-18 16l5 24l-21-12l-21 12l5-24l-18-16l24-3z" fill={color} stroke={color} strokeWidth="6" strokeLinejoin="round" /><circle cx="43" cy="50" r="3" fill={INK} /><circle cx="57" cy="50" r="3" fill={INK} /><path d="M43 59q7 6 14 0" {...line} strokeWidth={2.5} /></>;
  }
  return <>{sky}{stars}{body}</>;
}

// Each pattern is five rows of the left three columns; the right two mirror the left.
const PIXELS = {
  one: ['010', '111', '101', '111', '010'], two: ['101', '111', '011', '111', '100'], three: ['001', '011', '111', '101', '011'], four: ['110', '011', '111', '001', '111'],
  five: ['011', '101', '111', '010', '101'], six: ['100', '110', '011', '111', '010'], seven: ['111', '010', '111', '101', '001'], eight: ['010', '101', '010', '111', '110'],
};
function pixel(a, color) {
  const cells = [];
  PIXELS[a.pattern].forEach((row, y) => {
    [row[0], row[1], row[2], row[1], row[0]].forEach((on, x) => {
      if (on === '1') cells.push(<rect key={`${x}-${y}`} x={20 + x * 12} y={20 + y * 12} width="12.4" height="12.4" fill={color} />);
    });
  });
  return <><circle cx="50" cy="50" r="48" fill="#fdfcfa" /><circle cx="50" cy="50" r="48" fill={color} fillOpacity=".18" />{cells}</>;
}

function shape(a, color) {
  const base = <circle cx="50" cy="50" r="48" fill={color} />;
  const white = { fill: '#fff', fillOpacity: 0.9 };
  switch (a.kind) {
    case 'circles': return <>{base}<circle cx="40" cy="44" r="20" {...white} /><circle cx="62" cy="60" r="16" fill={INK} fillOpacity=".85" /></>;
    case 'triangle': return <>{base}<path d="M50 20l30 52H20z" {...white} /><path d="M50 44l15 28H35z" fill={INK} fillOpacity=".85" /></>;
    case 'waves': return <>{base}<path d="M14 38q12-12 24 0t24 0t24 0M14 54q12-12 24 0t24 0t24 0M14 70q12-12 24 0t24 0t24 0" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" /></>;
    case 'blocks': return <>{base}<rect x="22" y="22" width="26" height="26" rx="6" {...white} /><rect x="52" y="52" width="26" height="26" rx="6" {...white} /><rect x="52" y="22" width="26" height="26" rx="13" fill={INK} fillOpacity=".85" /></>;
    case 'flower': return <>{base}{[0, 60, 120, 180, 240, 300].map((turn) => <ellipse key={turn} cx="50" cy="29" rx="11" ry="18" transform={`rotate(${turn} 50 50)`} {...white} />)}<circle cx="50" cy="50" r="11" fill={INK} /></>;
    default: return <>{base}<path d="M56 14L26 56h20l-6 30l34-46H52z" {...white} /></>;
  }
}

const DRAW = { buddy, people, animal, robot, planet, pixel, shape };

export function isAvatar(avatar) {
  const style = AVATAR_STYLES[avatar?.style];
  return Boolean(style && AVATAR_COLORS[avatar.color] && Object.entries(style.parts).every(([part, choices]) => choices.includes(avatar[part])));
}

export function AvatarArt({ avatar }) {
  const gradient = `shade-${useId().replace(/:/g, '')}`;
  return (
    <svg viewBox="0 0 100 100" width="100%" height="100%" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id={gradient} cx="35%" cy="28%" r="80%">
          <stop offset="0" stopColor="#fff" stopOpacity=".45" />
          <stop offset=".6" stopColor="#fff" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity=".14" />
        </radialGradient>
      </defs>
      {DRAW[avatar.style](avatar, AVATAR_COLORS[avatar.color], `url(#${gradient})`)}
    </svg>
  );
}

export const initials = (name = '') =>
  name.replace(/^(dr|prof|mr|ms|mrs)\.?\s+/i, '').split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase();

/** The person's chosen avatar, or their initials. */
export function UserAvatar({ user, className = '' }) {
  if (isAvatar(user.avatar)) {
    return <span className={`avatar art ${className}`} aria-hidden="true"><AvatarArt avatar={user.avatar} /></span>;
  }
  return <span className={`avatar clay ${className}`} aria-hidden="true">{initials(user.name)}</span>;
}
