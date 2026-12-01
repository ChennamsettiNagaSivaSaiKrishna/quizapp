// Small shared pieces for labs: the countdown, times for the form, and status words.
import { useEffect, useState } from 'react';
import { API } from '../../api/client.js';
import { Tag } from '../teams/parts.jsx';

export const SHOTS = { faculty: `${API}/labs/shots`, student: `${API}/lab/shots` };

/** "1:24:10" or "4:09". */
export function clock(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/** The time now, by the server's clock when known (`serverNow` with the moment it was read), ticking every second. */
export function useNow(serverNow = null, readAt = null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return serverNow && readAt ? new Date(serverNow).getTime() + (now - readAt) : now;
}

const pad = (n) => String(n).padStart(2, '0');
/** A date and a time for the form's inputs, in this device's time zone. */
export function parts(value) {
  const d = value ? new Date(value) : null;
  return d ? { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${pad(d.getMinutes())}` } : { date: '', time: '' };
}
export const joined = (date, time) => (date && time ? new Date(`${date}T${time}`).toISOString() : null);

const timeText = new Intl.DateTimeFormat('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
const dayText = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
/** "Tue, 2 Dec · 10:00 am to 12:00 pm". */
export const span = (lab) => `${dayText.format(new Date(lab.opensAt))} · ${timeText.format(new Date(lab.opensAt))} to ${timeText.format(new Date(lab.lastClose ?? lab.closesAt))}`;
export const at = (value) => timeText.format(new Date(value));

/** Open (with the time left), opening later, or closed. */
export function StateTag({ lab, now }) {
  if (lab.state === 'upcoming') return <Tag>Opens {dayText.format(new Date(lab.opensAt))}, {at(lab.opensAt)}</Tag>;
  const close = new Date(lab.lastClose ?? lab.closesAt).getTime();
  if (close > now) return <Tag kind="info">{clock(close - now)} left</Tag>;
  return <Tag>Closed</Tag>;
}

export const WORK_TEXT = { sent: 'Sent, to check', checked: 'Marked', back: 'Sent back' };

/** "18 / 30 + 4 extra": extra marks are added beside the problems' total. */
export const scoreText = (total, max, extra) => `${total} / ${max}${extra ? ` + ${extra} extra` : ''}`;
