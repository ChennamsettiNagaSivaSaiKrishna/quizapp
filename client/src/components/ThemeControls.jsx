import { Check, Moon, Palette, Sun, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { accentOf, swatchStyle, THEMES } from '../theme/themes.js';
import { useTheme } from '../theme/ThemeContext.jsx';

export function ModeButton({ className = 'icon-btn neu' }) {
  const { dark, toggleDark } = useTheme();
  return (
    <button type="button" className={className} onClick={toggleDark} aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}>
      {dark ? <Sun /> : <Moon />}
    </button>
  );
}

export function ModeSegmented() {
  const { dark, setDark } = useTheme();
  return (
    <div className="segmented neu-in" role="group" aria-label="Light or dark">
      <button type="button" aria-pressed={!dark} onClick={() => setDark(false)}><Sun aria-hidden="true" />Light</button>
      <button type="button" aria-pressed={dark} onClick={() => setDark(true)}><Moon aria-hidden="true" />Dark</button>
    </div>
  );
}

/** Palette button with a glass menu. The menu opens upward when there is no room below. */
export function ThemeMenu() {
  const { themeId, dark, setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const [up, setUp] = useState(false);
  const wrap = useRef(null);
  const menu = useRef(null);
  const button = useRef(null);

  useLayoutEffect(() => {
    if (!open || !menu.current) return;
    // The list scrolls, so it opens with the theme in use in view.
    const list = menu.current.querySelector('.chips');
    const chosen = list.querySelector('[aria-pressed="true"]');
    list.scrollTop = chosen.offsetTop - list.offsetTop - (list.clientHeight - chosen.offsetHeight) / 2;
    setUp(false);
    // It hangs from the button's right edge. On a narrow screen that would run off the left, so shift it back.
    const left = wrap.current.getBoundingClientRect().left + menu.current.offsetLeft;
    if (left < 12) menu.current.style.right = `${left - 12}px`;
    const rect = menu.current.getBoundingClientRect();
    if (rect.bottom > window.innerHeight - 8) setUp(true);
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setOpen(false);
        button.current?.focus();
      }
    };
    const onDown = (e) => {
      if (!wrap.current?.contains(e.target)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [open]);

  return (
    <div ref={wrap} style={{ position: 'relative' }}>
      <button ref={button} type="button" className="icon-btn neu" aria-label="Theme" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((v) => !v)}>
        <Palette />
      </button>
      {open && (
        <div ref={menu} className={`theme-menu glass${up ? ' up' : ''}`} role="dialog" aria-label="Theme">
          <div className="theme-menu-head">
            Theme
            <button type="button" className="icon-btn" aria-label="Close" onClick={() => setOpen(false)}><X /></button>
          </div>
          <div className="chips">
            {THEMES.map((theme) => (
              <button key={theme.id} type="button" className="chip" aria-pressed={theme.id === themeId} onClick={() => setTheme(theme.id)}>
                <span className="ball clay" style={swatchStyle(theme, dark)}><Check aria-hidden="true" /></span>
                {theme.name}
              </button>
            ))}
          </div>
          <ModeSegmented />
        </div>
      )}
    </div>
  );
}

/** Four accent dots on the sign-in screen. */
export function QuickThemes() {
  const { themeId, dark, setTheme } = useTheme();
  return (
    <div className="quick-themes glass" role="group" aria-label="Theme">
      {THEMES.slice(0, 4).map((theme) => (
        <button key={theme.id} type="button" aria-label={theme.name} aria-pressed={theme.id === themeId}
          style={{ background: accentOf(theme, dark) }} onClick={() => setTheme(theme.id)} />
      ))}
    </div>
  );
}

export function ThemeCards() {
  const { themeId, dark, setTheme } = useTheme();
  return (
    <div className="theme-cards">
      {THEMES.map((theme) => (
        <button key={theme.id} type="button" className="theme-card clay" aria-pressed={theme.id === themeId} onClick={() => setTheme(theme.id)}>
          <span className="art" style={swatchStyle(theme, dark)} />
          <span className="lab">
            <span>{theme.name}<small>{theme.texture}</small></span>
            <span className="dot" style={{ background: accentOf(theme, dark) }} />
          </span>
        </button>
      ))}
    </div>
  );
}

export function DarkSwitch() {
  const { dark, setDark } = useTheme();
  return (
    <button type="button" className="switch neu-in" role="switch" aria-checked={dark} aria-label="Dark mode" onClick={() => setDark(!dark)}>
      <span className="knob clay" />
    </button>
  );
}
