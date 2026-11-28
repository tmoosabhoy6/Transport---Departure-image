import { useId } from 'react'
import { Alert, ChevronDown, ChevronUp, Copy, Plus, Trash, X } from './icons'
import {
  AIRPORTS,
  type Group,
  type Mode,
  type Pickup,
  POINTS,
  VEHICLES,
  addDays,
  hasTime,
  namedGroups,
  newGroup,
  shortDate,
  timeLabel,
  totalPax,
  vehicleLabel,
} from './model'

const HOURS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]
const MINUTES = [0, 15, 30, 45]

interface Props {
  pickup: Pickup
  index: number
  count: number
  mode: Mode
  open: boolean
  today: string
  warnings: string[]
  onToggle: () => void
  onChange: (p: Pickup) => void
  onMove: (dir: -1 | 1) => void
  onDuplicate: () => void
  onDelete: () => void
  onGroupNamesUsed: (names: string[]) => void
}

export function PickupCard(props: Props) {
  const { pickup: p, index, count, mode, open, today, warnings, onChange } = props
  const uidBase = useId()
  const set = (patch: Partial<Pickup>) => onChange({ ...p, ...patch })
  const pax = totalPax(p)
  const groups = namedGroups(p)
  const pointLabel = mode === 'departures' ? 'Pickup point' : 'Drop point'

  return (
    <article className={`card${open ? ' is-open' : ''}`} aria-label={`Pickup ${index + 1}`}>
      <div className="card-head">
        <button type="button" className="card-summary" onClick={props.onToggle} aria-expanded={open}>
          <span className="sum-time">
            <span className="sum-clock">{timeLabel(p)}</span>
            <span className="sum-mer">{hasTime(p) ? p.meridiem : ''}</span>
          </span>
          <span className="sum-main">
            <span className="sum-line1">
              {p.flight.trim() || <em>No flight</em>}
              <span className="sum-dim"> · {shortDate(p.date)}</span>
            </span>
            <span className="sum-line2">
              {groups.length ? groups.map((g) => g.name.trim() || '?').join(', ') : <em>No groups</em>}
            </span>
            {warnings.length > 0 && (
              <span className="sum-warn">
                <Alert size={14} />
                <span>{warnings.length === 1 ? warnings[0] : `${warnings.length} things to check`}</span>
              </span>
            )}
          </span>
          <span className="sum-pax">
            <b>{pax}</b>
            <span>pax</span>
          </span>
        </button>
        <div className="card-tools card-tools-head">
          <button type="button" className="icon-btn" onClick={() => props.onMove(-1)} disabled={index === 0} aria-label="Move up">
            <ChevronUp size={20} />
          </button>
          <button type="button" className="icon-btn" onClick={() => props.onMove(1)} disabled={index === count - 1} aria-label="Move down">
            <ChevronDown size={20} />
          </button>
          <button type="button" className="icon-btn" onClick={props.onDuplicate} aria-label="Duplicate pickup">
            <Copy size={18} />
          </button>
          <button type="button" className="icon-btn is-danger" onClick={props.onDelete} aria-label="Delete pickup">
            <Trash size={18} />
          </button>
        </div>
      </div>

      {open && (
        <div className="card-body">
          <div className="card-tools card-tools-body" role="group" aria-label="Pickup actions">
            <button type="button" className="btn btn-quiet" onClick={() => props.onMove(-1)} disabled={index === 0}>
              <ChevronUp size={18} /> Up
            </button>
            <button type="button" className="btn btn-quiet" onClick={() => props.onMove(1)} disabled={index === count - 1}>
              <ChevronDown size={18} /> Down
            </button>
            <button type="button" className="btn btn-quiet" onClick={props.onDuplicate} aria-label="Duplicate pickup">
              <Copy size={16} /> Copy
            </button>
            <button type="button" className="btn btn-quiet is-danger" onClick={props.onDelete}>
              <Trash size={16} /> Delete
            </button>
          </div>
          {/* Date */}
          <fieldset className="field">
            <legend>Date</legend>
            <div className="row-wrap">
              <Chip on={p.date === today} onClick={() => set({ date: today })}>
                Today
              </Chip>
              <Chip on={p.date === addDays(today, 1)} onClick={() => set({ date: addDays(today, 1) })}>
                Tomorrow
              </Chip>
              <input
                className="input date-input"
                type="date"
                value={p.date}
                onChange={(e) => e.target.value && set({ date: e.target.value })}
                aria-label="Pickup date"
              />
            </div>
          </fieldset>

          {/* Time */}
          <fieldset className="field">
            <legend>Time</legend>
            <div className="time-grid" role="group" aria-label="Hour">
              {HOURS.map((h) => (
                <Chip key={h} on={p.hour === h} onClick={() => set({ hour: h, minute: p.minute ?? 0 })} className="chip-num">
                  {h}
                </Chip>
              ))}
            </div>
            <div className="row-wrap time-row">
              <div className="seg" role="group" aria-label="Minutes">
                {MINUTES.map((m) => (
                  <Chip key={m} on={p.minute === m} onClick={() => set({ minute: m })} className="chip-num">
                    :{String(m).padStart(2, '0')}
                  </Chip>
                ))}
              </div>
              <input
                className="input min-input"
                type="number"
                inputMode="numeric"
                min={0}
                max={59}
                placeholder="min"
                aria-label="Exact minutes"
                value={p.minute != null && !MINUTES.includes(p.minute) ? p.minute : ''}
                onChange={(e) => {
                  const v = e.target.value === '' ? null : Math.max(0, Math.min(59, Number(e.target.value)))
                  set({ minute: v })
                }}
              />
              <div className="seg" role="group" aria-label="AM or PM">
                <Chip on={p.meridiem === 'AM'} onClick={() => set({ meridiem: 'AM' })}>
                  AM
                </Chip>
                <Chip on={p.meridiem === 'PM'} onClick={() => set({ meridiem: 'PM' })}>
                  PM
                </Chip>
              </div>
            </div>
          </fieldset>

          {/* Flight */}
          <div className="field">
            <label htmlFor={`${uidBase}-flight`}>Flight number</label>
            <input
              id={`${uidBase}-flight`}
              className="input input-caps"
              value={p.flight}
              placeholder="TK 303"
              autoCapitalize="characters"
              autoComplete="off"
              spellCheck={false}
              onChange={(e) => set({ flight: e.target.value.toUpperCase() })}
            />
          </div>

          {/* Airport */}
          <PresetOrOther
            legend="Airport"
            value={p.airport}
            presets={AIRPORTS.map((a) => ({ value: a.name, label: a.label, hint: a.code }))}
            placeholder="Airport name"
            onChange={(airport) => set({ airport })}
          />

          {/* Pickup / drop point */}
          <PresetOrOther
            legend={pointLabel}
            value={p.point}
            presets={POINTS.map((x) => ({ value: x, label: x }))}
            placeholder={`${pointLabel} name`}
            onChange={(point) => set({ point })}
          />

          {/* Vehicle */}
          <fieldset className="field">
            <legend>
              Vehicle <span className="legend-note">tap more than one for combos</span>
            </legend>
            <div className="row-wrap">
              {VEHICLES.map((v) => {
                const on = p.vehicles.includes(v)
                return (
                  <Chip
                    key={v}
                    on={on}
                    onClick={() => set({ vehicles: on ? p.vehicles.filter((x) => x !== v) : [...p.vehicles, v] })}
                  >
                    {v}
                  </Chip>
                )
              })}
            </div>
            <input
              className="input"
              value={p.vehicleExtra}
              placeholder="Other vehicle, e.g. GMC"
              aria-label="Other vehicle"
              onChange={(e) => set({ vehicleExtra: e.target.value })}
            />
            {vehicleLabel(p) && <p className="field-out">Shows as “{vehicleLabel(p)}”</p>}
          </fieldset>

          {/* Groups */}
          <fieldset className="field">
            <legend>Groups</legend>
            <div className="groups">
              {p.groups.map((g, gi) => (
                <GroupRow
                  key={g.id}
                  group={g}
                  autoFocus={gi === p.groups.length - 1 && gi > 0 && g.name === ''}
                  canRemove={p.groups.length > 1}
                  label={`Group ${gi + 1}`}
                  onChange={(ng) => set({ groups: p.groups.map((x) => (x.id === g.id ? ng : x)) })}
                  onRemove={() => set({ groups: p.groups.filter((x) => x.id !== g.id) })}
                  onBlurName={() => props.onGroupNamesUsed([g.name])}
                />
              ))}
            </div>
            <div className="groups-foot">
              <button type="button" className="btn btn-quiet" aria-label="Add group" onClick={() => set({ groups: [...p.groups, newGroup()] })}>
                <Plus size={18} /> group
              </button>
              <p className="pax-total">
                Total <b>{pax}</b> pax
              </p>
            </div>
          </fieldset>

          {warnings.length > 0 && (
            <ul className="warnings" aria-label="Check these">
              {warnings.map((w) => (
                <li key={w}>
                  <Alert size={16} />
                  {w}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </article>
  )
}

function Chip({
  on,
  onClick,
  children,
  className = '',
}: {
  on: boolean
  onClick: () => void
  children: React.ReactNode
  className?: string
}) {
  return (
    <button type="button" className={`chip ${className}${on ? ' is-on' : ''}`} aria-pressed={on} onClick={onClick}>
      {children}
    </button>
  )
}

function PresetOrOther({
  legend,
  value,
  presets,
  placeholder,
  onChange,
}: {
  legend: string
  value: string
  presets: { value: string; label: string; hint?: string }[]
  placeholder: string
  onChange: (v: string) => void
}) {
  const isPreset = presets.some((x) => x.value === value)
  const other = !isPreset
  return (
    <fieldset className="field">
      <legend>{legend}</legend>
      <div className="row-wrap">
        {presets.map((x) => (
          <Chip key={x.value} on={value === x.value} onClick={() => onChange(x.value)}>
            {x.label}
            {x.hint && <span className="chip-hint">{x.hint}</span>}
          </Chip>
        ))}
        <Chip on={other} onClick={() => !other && onChange('')}>
          Other
        </Chip>
      </div>
      {other && (
        <input
          className="input"
          value={value}
          placeholder={placeholder}
          aria-label={`${legend} (other)`}
          autoFocus={value === ''}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </fieldset>
  )
}

function GroupRow({
  group,
  canRemove,
  label,
  autoFocus,
  onChange,
  onRemove,
  onBlurName,
}: {
  group: Group
  canRemove: boolean
  label: string
  autoFocus: boolean
  onChange: (g: Group) => void
  onRemove: () => void
  onBlurName: () => void
}) {
  return (
    <div className="group-row">
      <input
        className="input input-caps group-name"
        value={group.name}
        list="group-names"
        placeholder="Group name"
        aria-label={`${label} name`}
        autoCapitalize="characters"
        autoComplete="off"
        spellCheck={false}
        autoFocus={autoFocus}
        onChange={(e) => onChange({ ...group, name: e.target.value.toUpperCase() })}
        onBlur={onBlurName}
      />
      <input
        className="input group-pax"
        type="number"
        inputMode="numeric"
        min={0}
        placeholder="Pax"
        aria-label={`${label} pax`}
        value={group.pax ?? ''}
        onChange={(e) => onChange({ ...group, pax: e.target.value === '' ? null : Math.max(0, Math.floor(Number(e.target.value))) })}
      />
      <button type="button" className="icon-btn" onClick={onRemove} disabled={!canRemove} aria-label={`Remove ${label.toLowerCase()}`}>
        <X size={18} />
      </button>
    </div>
  )
}
