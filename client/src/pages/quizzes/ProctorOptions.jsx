// What proctoring checks: "Change what it checks" on the wizard's last step, and the rules in Settings.
// A quiz left untouched follows the rules in Settings.
import { RotateCcw } from 'lucide-react';

const FULLSCREEN = [['off', 'Off'], ['record', 'Record'], ['strict', 'Strict']];
const CLIPBOARD = [['off', 'Allow'], ['warn', 'Warn'], ['record', 'Warn and record']];
const CHECKS = [
  ['noFace', 'No face in view', []],
  ['manyFaces', 'More than one face', []],
  ['lookAway', 'Looking away', [['degrees', 'Turned (degrees)', 20, 70]]],
  ['phone', 'Phone in view', [['confidence', 'Sure (%)', 20, 90]]],
];

function Segments({ title, options, value, onChange }) {
  return (
    <>
      <h4>{title}</h4>
      <div className="pr-seg" role="group" aria-label={title}>
        {options.map(([id, label]) => <button key={id} type="button" className="pick" aria-pressed={value === id} onClick={() => onChange(id)}>{label}</button>)}
      </div>
    </>
  );
}

/** A number the server will check again; an empty box is kept as typed until saving. */
function Amount({ label, value, min, max, onChange }) {
  return (
    <label>
      {label}
      <input type="number" inputMode="numeric" min={min} max={max} value={value} onChange={(e) => onChange(e.target.value === '' ? '' : Number(e.target.value))} />
    </label>
  );
}

export function ProctorOptions({ value, full, onChange, onReset, resetLabel = 'Use the defaults again' }) {
  const set = (key, next) => onChange({ ...value, [key]: next });
  const setCheck = (name, key, next) => set('checks', { ...value.checks, [name]: { ...value.checks[name], [key]: next } });

  return (
    <div className="pr-group">
      <div className="toggle-row neu-in">
        <span><strong>Camera required</strong><small>Without it the student cannot begin</small></span>
        <button type="button" className="switch neu-in" role="switch" aria-checked={value.cameraRequired} aria-label="Camera required" onClick={() => set('cameraRequired', !value.cameraRequired)}><span className="knob clay" /></button>
      </div>
      <Segments title="Fullscreen" options={FULLSCREEN} value={value.fullscreen} onChange={(next) => set('fullscreen', next)} />
      <Segments title="Copy, paste and right-click" options={CLIPBOARD} value={value.clipboard} onChange={(next) => set('clipboard', next)} />
      {full && (
        <>
          <h4>Photos per attempt (0 to 10)</h4>
          <div className="pr-photos-count">
            <input type="number" inputMode="numeric" min="0" max="10" aria-label="Photos per attempt" value={value.photos} onChange={(e) => set('photos', e.target.value === '' ? '' : Number(e.target.value))} />
          </div>
        </>
      )}
      <h4>Face and phone checks</h4>
      {CHECKS.map(([name, title, extra]) => {
        const check = value.checks[name];
        return (
          <div key={name} className="pr-check">
            <div className="pr-check-head">
              <button type="button" className="switch neu-in" role="switch" aria-checked={check.on} aria-label={title} onClick={() => setCheck(name, 'on', !check.on)}><span className="knob clay" /></button>
              <span>{title}</span>
            </div>
            {check.on && (
              <div className="pr-nums">
                <Amount label="After (seconds)" value={check.seconds} min={1} max={60} onChange={(next) => setCheck(name, 'seconds', next)} />
                {extra.map(([key, label, min, max]) => <Amount key={key} label={label} value={check[key]} min={min} max={max} onChange={(next) => setCheck(name, key, next)} />)}
                <label><input type="checkbox" checked={check.tell} onChange={(e) => setCheck(name, 'tell', e.target.checked)} />Tell the student</label>
              </div>
            )}
          </div>
        );
      })}
      <button type="button" className="btn btn-soft btn-sm self-start" onClick={onReset}><RotateCcw aria-hidden="true" />{resetLabel}</button>
    </div>
  );
}
