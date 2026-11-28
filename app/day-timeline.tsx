"use client";
// Dia como linha do tempo: cartões compactos, trechos editáveis entre paradas,
// arrastar para reordenar e folha de edição aberta pelo TripApp.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  Footprints, Bus, TramFront, TrainFront, Train, CarTaxiFront, Car, CableCar, Plane, EyeOff, Eye,
  Luggage, BedDouble, Coffee, GripVertical, Ellipsis, ChevronDown, ChevronLeft, ChevronRight, Minus, Plus,
  Ticket, Landmark, MapPin, Wallet, Pencil, Check, ExternalLink, ArrowUp, ArrowDown, Copy, Route, Hotel, X,
} from 'lucide-react';
import type { TripState, Day, Place, Stop } from '../lib/trip-types';
import { money, dateLabel, cityNames, mapsUrl, directionsUrl, walking, routeNumber, categories, daysFor,people} from '../lib/trip-utils';
import { dateExpenses, sumDateExpenses, durationText } from '../lib/itinerary-analysis';
import { parseStayDetails, stayDetailsKey } from '../lib/hotel-details';
import { isLuggageStop, stopIconKey } from '../lib/trip-icon-keys';
import { TRIP_ICONS } from './trip-icons';

type Patch = (bucket: string, key: string, value: any, baseValue: any, summary: string) => Promise<boolean>;

export const TRAVEL_MODES = [
  { id: 'walking', label: 'A pé', icon: Footprints },
  { id: 'bus', label: 'Ônibus', icon: Bus },
  { id: 'tram', label: 'Tram', icon: TramFront },
  { id: 'metro', label: 'Metrô', icon: TrainFront },
  { id: 'train', label: 'Trem', icon: Train },
  { id: 'transit', label: 'Transporte público', icon: Route },
  { id: 'taxi', label: 'Táxi', icon: CarTaxiFront },
  { id: 'driving', label: 'Carro', icon: Car },
  { id: 'funicular', label: 'Funicular', icon: CableCar },
  { id: 'flight', label: 'Voo', icon: Plane },
] as const;
const modeMeta = (id?: string) => TRAVEL_MODES.find(m => m.id === (id || 'walking')) || TRAVEL_MODES[0];
const QUICK_MINUTES = [5, 10, 15, 20, 30, 45, 60, 90];

export { isLuggageStop };
const stopIcon = (s: Stop, p?: Place) => TRIP_ICONS[stopIconKey(s, p)];

const rangeText = (min: number, max: number) => (max > min ? `${min} a ${max} min` : `${min} min`);

/** Cidade onde o casal dorme nesta data (a estadia cobre a noite de `date`). */
function nightCity(state: TripState, scenario: string, date: string) {
  return Object.values(state.cities).find(c => {
    const arrival = c.arrival;
    return arrival <= date && date < c.departure;
  });
}

/* ------------------------------------------------------------------ */
/* Faixa horizontal de dias                                             */
/* ------------------------------------------------------------------ */
const weekday = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', timeZone: 'UTC' });
const monthShort = new Intl.DateTimeFormat('pt-BR', { month: 'short', timeZone: 'UTC' });
export function DayStrip({ days, current, go }: { days: Day[]; current: string; go: (id: string) => void }) {
  const scroller = useRef<HTMLDivElement>(null);
  const index = days.findIndex(d => d.id === current);
  useEffect(() => {
    const box = scroller.current, active = box?.querySelector<HTMLElement>('[aria-current="date"]');
    if (box && active) box.scrollTo({ left: active.offsetLeft - box.clientWidth / 2 + active.clientWidth / 2, behavior: 'smooth' });
  }, [current]);
  return (
    <nav className="day-strip" aria-label="Dias da viagem">
      <button className="day-strip-arrow" aria-label="Dia anterior" disabled={index <= 0} onClick={() => go(days[index - 1].id)}><ChevronLeft size={20} /></button>
      <div className="day-strip-scroll" ref={scroller}>
        {days.map((d, i) => {
          const date = new Date(d.date + 'T12:00:00Z'), first = i === 0 || days[i - 1].date.slice(5, 7) !== d.date.slice(5, 7);
          return (
            <button key={d.id} data-city={d.city} aria-current={d.id === current ? 'date' : undefined}
              aria-label={dateLabel(d.date) + ', ' + cityNames[d.city] + ': ' + d.title} onClick={() => go(d.id)}>
              <span className="ds-week">{first ? monthShort.format(date).replace('.', '') : weekday.format(date).replace('.', '')}</span>
              <span className="ds-num">{d.date.slice(8)}</span>
              <span className="ds-city">{cityNames[d.city]}</span>
            </button>
          );
        })}
      </div>
      <button className="day-strip-arrow" aria-label="Dia seguinte" disabled={index < 0 || index >= days.length - 1} onClick={() => go(days[index + 1].id)}><ChevronRight size={20} /></button>
    </nav>
  );
}

/* ------------------------------------------------------------------ */
/* Trecho entre duas paradas                                            */
/* ------------------------------------------------------------------ */
function LegEditor({ stop, from, to, estimate, saving, online, onSave, onClose }: {
  stop: Stop; from: Place; to: Place; estimate: { min: number; max: number } | null; saving: boolean; online: boolean;
  onSave: (fields: Partial<Stop> & Record<string, any>) => Promise<boolean>; onClose: () => void;
}) {
  const s = stop as Stop & { travelNote?: string; travelHidden?: boolean };
  const [mode, setMode] = useState(s.travelMode || 'walking');
  const [min, setMin] = useState<number | null>(s.travelMin ?? null);
  const [max, setMax] = useState<number | null>(s.travelMax ?? s.travelMin ?? null);
  const [note, setNote] = useState(s.travelNote || '');
  const [hidden, setHidden] = useState(!!s.travelHidden);
  const custom = min != null;
  const shownMin = min ?? estimate?.min ?? 0, shownMax = Math.max(max ?? estimate?.max ?? shownMin, shownMin);
  const bump = (which: 'min' | 'max', delta: number) => {
    const base = which === 'min' ? shownMin : shownMax, next = Math.max(0, Math.min(1440, base + delta));
    if (which === 'min') { setMin(next); setMax(Math.max(next, shownMax)); } else { setMin(Math.min(shownMin, next)); setMax(next); }
  };
  const dirty = mode !== (s.travelMode || 'walking') || min !== (s.travelMin ?? null) || (min != null && max !== (s.travelMax ?? s.travelMin ?? null)) || note !== (s.travelNote || '') || hidden !== !!s.travelHidden;
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const fields: Record<string, any> = { travelMode: mode, travelMin: min == null ? undefined : shownMin, travelMax: min == null ? undefined : shownMax, travelNote: note.trim() || undefined, travelHidden: hidden || undefined };
    if (await onSave(fields)) onClose();
  }
  return (
    <form className="leg-editor" onSubmit={submit} aria-label={'Trecho até ' + (stop.title || to.name)}>
      <div className="leg-editor-head">
        <strong>Trecho até {stop.title || to.name}<small className="leg-from">saindo de {from.name}</small></strong>
        <button type="button" className="leg-icon-button" aria-label="Fechar sem salvar" onClick={onClose}><X size={18} /></button>
      </div>
      <fieldset className="leg-modes"><legend>Meio de transporte</legend>
        {TRAVEL_MODES.map(m => { const Icon = m.icon; return (
          <button type="button" key={m.id} aria-pressed={mode === m.id} className={mode === m.id ? 'active' : ''} onClick={() => setMode(m.id)}><Icon size={17} />{m.label}</button>
        ); })}
      </fieldset>
      <fieldset className="leg-time"><legend>Tempo de deslocamento</legend>
        <div className="leg-quick">
          {QUICK_MINUTES.map(n => <button type="button" key={n} aria-pressed={custom && shownMin === n && shownMax === n} className={custom && shownMin === n && shownMax === n ? 'active' : ''} onClick={() => { setMin(n); setMax(n); }}>{durationText(n)}</button>)}
        </div>
        <div className="leg-steppers">
          {(['min', 'max'] as const).map(which => (
            <div className="leg-stepper" key={which}>
              <span>{which === 'min' ? 'De' : 'Até'}</span>
              <button type="button" aria-label={(which === 'min' ? 'Diminuir mínimo' : 'Diminuir máximo') + ' em 5 minutos'} onClick={() => bump(which, -5)}><Minus size={16} /></button>
              <input inputMode="numeric" aria-label={which === 'min' ? 'Minutos, mínimo' : 'Minutos, máximo'} value={which === 'min' ? shownMin : shownMax}
                onChange={e => { const n = Math.max(0, Math.min(1440, Number(e.target.value.replace(/\D/g, '')) || 0)); if (which === 'min') { setMin(n); setMax(Math.max(n, shownMax)); } else { setMin(Math.min(shownMin, n)); setMax(n); } }} />
              <button type="button" aria-label={(which === 'min' ? 'Aumentar mínimo' : 'Aumentar máximo') + ' em 5 minutos'} onClick={() => bump(which, 5)}><Plus size={16} /></button>
            </div>
          ))}
        </div>
        <p className="leg-hint">
          {custom ? 'Tempo definido por vocês.' : estimate ? `Estimativa a pé pela distância: ${rangeText(estimate.min, estimate.max)}.` : 'Sem estimativa automática para este trecho.'}
          {custom && <button type="button" className="leg-link" onClick={() => { setMin(null); setMax(null); }}>Voltar à estimativa</button>}
        </p>
      </fieldset>
      <label className="leg-note"><span>Observação do trecho</span>
        <input value={note} maxLength={300} placeholder="Ex.: ônibus 131R, comprar bilhete na tabacaria" onChange={e => setNote(e.target.value)} />
      </label>
      <div className="leg-editor-foot">
        <a className="leg-link" href={directionsUrl(from.address, to.address, mode)} target="_blank" rel="noreferrer">Ver opções no Google Maps<ExternalLink size={13} /></a>
        <button type="button" className="leg-link" aria-pressed={hidden} onClick={() => setHidden(v => !v)}>{hidden ? <><Eye size={15} />Mostrar trecho</> : <><EyeOff size={15} />Esconder trecho</>}</button>
        <span className="leg-spacer" />
        <button type="button" className="button" onClick={onClose}>Cancelar</button>
        <button className="button green" disabled={!online || saving || !dirty}>{saving ? 'Salvando…' : 'Salvar trecho'}</button>
      </div>
    </form>
  );
}

function LegRow({ stop, from, to, open, onToggle, children }: { stop: Stop; from: Place; to: Place; open: boolean; onToggle: () => void; children?: ReactNode }) {
  const s = stop as Stop & { travelNote?: string; travelHidden?: boolean };
  const meta = modeMeta(s.travelMode), Icon = meta.icon;
  const est = s.travelMin != null ? { min: s.travelMin, max: s.travelMax ?? s.travelMin } : (!s.travelMode || s.travelMode === 'walking') ? walking(from, to) : null;
  if (s.travelHidden && !open) return (
    <div className="leg leg-hidden"><button className="leg-line" onClick={onToggle} aria-label={'Trecho escondido até ' + (stop.title || to.name) + '. Tocar para editar'}><EyeOff size={13} /></button></div>
  );
  return (
    <div className={'leg' + (open ? ' leg-open' : '')}>
      <div className="leg-line">
        <button className="leg-summary" onClick={onToggle} aria-expanded={open} aria-label={`Trecho: ${meta.label}${est ? ', ' + rangeText(est.min, est.max) : ''}. Tocar para personalizar`}>
          <Icon size={15} aria-hidden="true" />
          <span className="leg-mode">{meta.label}</span>
          {est && <span className="leg-minutes">{rangeText(est.min, est.max)}{s.travelMin == null && <small> aprox.</small>}</span>}
          {s.travelNote && <span className="leg-note-text">{s.travelNote}</span>}
          <Pencil size={13} className="leg-edit-hint" aria-hidden="true" />
        </button>
        <a className="leg-route" href={directionsUrl(from.address, to.address, s.travelMode || 'walking')} target="_blank" rel="noreferrer" aria-label={'Abrir rota até ' + to.name + ' no Google Maps'}>Rota<ExternalLink size={12} /></a>
      </div>
      {children}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Cartão da hospedagem e gastos do dia                                 */
/* ------------------------------------------------------------------ */
function StayCard({ state, scenario, day, openHotel }: { state: TripState; scenario: string; day: Day; openHotel: (city: string) => void }) {
  const city = nightCity(state, scenario, day.date), hotel = city ? state.places[city.hotelId] : null;
  // Noite ainda em aberto (ex.: um dia de conexão na chegada): mostra "a definir" e, como sugestão,
  // a hospedagem já cadastrada nessa cidade.
  const last = daysFor(state, scenario).at(-1)?.id === day.id, open = state.cities[day.city], likely = open ? state.places[open.hotelId] : undefined;
  if (!city && !last && open) return (
    <section className="stay-card stay-card-open" data-city={day.city} aria-label="Hospedagem desta noite">
      <span className="stay-card-icon"><BedDouble size={20} /></span>
      <div className="stay-card-body">
        <span className="stay-card-label">Pernoite em {open.name} · a definir</span>
        <strong>{likely ? likely.name + ' (provável)' : 'Hospedagem a definir'}</strong>
        <span className="stay-card-times">{likely ? 'Mesmo hotel da volta. Fechar depois de escolher o voo.' : 'Sem hospedagem cadastrada para esta noite.'}</span>
      </div>
      {likely && <div className="stay-card-actions">
        <button className="text-button" onClick={() => openHotel(open.id)}><Hotel size={15} />Detalhes</button>
        <a className="text-button" href={mapsUrl(likely.address)} target="_blank" rel="noreferrer"><MapPin size={15} />Mapa</a>
      </div>}
    </section>
  );
  if (!city || !hotel) return null;
  let breakfast = '';
  try { breakfast = parseStayDetails(state.settings[stayDetailsKey(city.id)]).breakfast; } catch { breakfast = ''; }
  const short = breakfast.length > 110 ? breakfast.slice(0, 107).trimEnd() + '…' : breakfast;
  const moving = city.id !== day.city;
  return (
    <section className="stay-card" data-city={city.id} aria-label="Hospedagem desta noite">
      <span className="stay-card-icon"><BedDouble size={20} /></span>
      <div className="stay-card-body">
        <span className="stay-card-label">{moving ? 'Pernoite em ' + city.name : 'Pernoite'}</span>
        <strong>{hotel.name}</strong>
        <span className="stay-card-times">Check-in {city.checkin || 'a confirmar'} · check-out {city.checkout || 'a confirmar'}</span>
        <span className={'stay-card-breakfast' + (breakfast ? '' : ' unknown')}><Coffee size={14} />{breakfast ? (/^caf[eé]/i.test(short) ? short : 'Café da manhã: ' + short) : 'Café da manhã: a confirmar'}</span>
      </div>
      <div className="stay-card-actions">
        <button className="text-button" onClick={() => openHotel(city.id)}><Hotel size={15} />Detalhes</button>
        <a className="text-button" href={mapsUrl(hotel.address)} target="_blank" rel="noreferrer"><MapPin size={15} />Mapa</a>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Linha do tempo                                                       */
/* ------------------------------------------------------------------ */
export default function DayTimeline({
  state, scenario, day, online, saving, patch, editStop, editDay, editBudget, addExpense, organize, openHotel,
  selected, focusRequest, onShowOnMap, notesExpanded, sharedHint, extras,
}: {
  state: TripState; scenario: string; day: Day; online: boolean; saving: boolean; patch: Patch;
  editStop: (s?: Stop) => void; editDay: () => void; editBudget: (item: any) => void; addExpense: () => void;
  organize: (s: Stop) => void; openHotel: (city: string) => void;
  selected: string; focusRequest: { id: string; n: number } | null; onShowOnMap: (placeId: string) => void;
  notesExpanded: boolean; sharedHint: string; extras?: ReactNode;
}) {
  const [legOpen, setLegOpen] = useState(''), [moreOpen, setMoreOpen] = useState<Record<string, boolean>>({}), [menuOpen, setMenuOpen] = useState(''), [costOpen, setCostOpen] = useState(false);
  const [order, setOrder] = useState<string[] | null>(null);
  const list = useRef<HTMLOListElement>(null), drag = useRef<{ id: string; start: string } | null>(null);
  const byId = useMemo(() => Object.fromEntries(day.stops.map(s => [s.id, s])), [day.stops]);
  const stops = order ? order.map(id => byId[id]).filter(Boolean) : day.stops;
  const city = state.cities[day.city], hotel = city ? state.places[city.hotelId] : undefined;
  const rows = dateExpenses(state, scenario, day.date), cost = sumDateExpenses(rows);

  useEffect(() => { setLegOpen(''); setMenuOpen(''); setCostOpen(false); orderRef.current = null; setOrder(null); setMoreOpen({}); }, [day.id]);
  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: Event) => { if (!(e.target as HTMLElement).closest?.('.tl-menu-wrap')) setMenuOpen(''); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOpen(''); };
    document.addEventListener('pointerdown', close); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', key); };
  }, [menuOpen]);
  // Pino tocado no mapa: rola até o cartão correspondente.
  useEffect(() => {
    if (!focusRequest) return;
    // Espera a troca de tela (que volta a página ao topo) antes de rolar até o cartão.
    const t = setTimeout(() => {
      const card = list.current?.querySelector<HTMLElement>(`[data-place="${CSS.escape(focusRequest.id)}"]`);
      card?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 250);
    return () => clearTimeout(t);
  }, [focusRequest]);

  const saveStop = (id: string, fields: Record<string, any>, summary: string) => {
    const next = structuredClone(day);
    next.stops = next.stops.map(s => {
      if (s.id !== id) return s;
      const merged: any = { ...s, ...fields };
      for (const k of Object.keys(fields)) if (fields[k] === undefined) delete merged[k];
      return merged;
    });
    return patch('days', day.id, next, day, summary);
  };
  const move = (index: number, delta: number) => {
    const j = index + delta; if (j < 0 || j >= day.stops.length) return;
    const next = structuredClone(day);[next.stops[index], next.stops[j]] = [next.stops[j], next.stops[index]];
    setMenuOpen(''); patch('days', day.id, next, day, 'Reordenou paradas');
  };

  /* Arrastar pela alça: funciona com dedo e mouse. Os eventos são ouvidos na janela, porque o
     React move o cartão no DOM durante o arrasto e o elemento perderia a captura do ponteiro. */
  const orderRef = useRef<string[] | null>(null), latest = useRef({ day, byId, patch });
  latest.current = { day, byId, patch };
  const applyOrder = (next: string[] | null) => { orderRef.current = next; setOrder(next); };
  function dragStart(e: React.PointerEvent, id: string) {
    if (!online || saving || day.stops.length < 2 || drag.current) return;
    e.preventDefault();
    drag.current = { id, start: day.stops.map(s => s.id).join('|') }; applyOrder(day.stops.map(s => s.id)); setLegOpen(''); setMenuOpen('');
    const pointer = e.pointerId;
    const onMove = (ev: PointerEvent) => { if (ev.pointerId === pointer) { ev.preventDefault(); dragMove(ev.clientY); } };
    const onEnd = (ev: PointerEvent) => {
      if (ev.pointerId !== pointer) return;
      window.removeEventListener('pointermove', onMove); window.removeEventListener('pointerup', onEnd); window.removeEventListener('pointercancel', onEnd);
      dragEnd(ev.type === 'pointercancel');
    };
    window.addEventListener('pointermove', onMove, { passive: false }); window.addEventListener('pointerup', onEnd); window.addEventListener('pointercancel', onEnd);
  }
  function dragMove(y: number) {
    const current = drag.current; if (!current || !list.current) return;
    const cards = [...list.current.querySelectorAll<HTMLElement>('[data-stop-id]')].filter(c => c.dataset.stopId !== current.id);
    let target = cards.findIndex(c => { const r = c.getBoundingClientRect(); return y < r.top + r.height / 2; });
    if (target < 0) target = cards.length;
    const prev = orderRef.current || latest.current.day.stops.map(s => s.id), base = prev.filter(id => id !== current.id), before = cards[target]?.dataset.stopId;
    const at = before ? base.indexOf(before) : base.length, next = [...base.slice(0, at), current.id, ...base.slice(at)];
    if (next.join('|') !== prev.join('|')) applyOrder(next);
    if (y < 90) window.scrollBy(0, -14); else if (y > window.innerHeight - 130) window.scrollBy(0, 14);
  }
  async function dragEnd(cancelled = false) {
    const current = drag.current, ids = orderRef.current; drag.current = null;
    const { day: d, byId: map, patch: save } = latest.current;
    if (cancelled || !current || !ids || ids.join('|') === current.start || d.stops.map(s => s.id).join('|') !== current.start) { applyOrder(null); return; }
    const next = structuredClone(d); next.stops = ids.map(id => structuredClone(map[id]));
    await save('days', d.id, next, d, 'Reordenou paradas');
    applyOrder(null);
  }

  const toggleDone = (s: Stop) => saveStop(s.id, { status: s.status === 'done' ? 'planned' : 'done' }, s.status === 'done' ? 'Desmarcou uma visita' : 'Marcou uma visita como feita');

  return (
    <section className="day-timeline-v2" aria-label={'Roteiro de ' + dateLabel(day.date)}>
      <header className="tl-head" data-city={day.city}>
        <span className="tl-eyebrow">{dateLabel(day.date)}</span>
        <h1><span className="tl-city">{cityNames[day.city]}</span><span className="tl-day-title">{day.title}</span></h1>
        <div className="tl-head-chips">
          <button className="tl-chip tl-cost" aria-expanded={costOpen} onClick={() => setCostOpen(v => !v)}>
            <Wallet size={15} />Custo do dia: {money(cost.total)}<ChevronDown size={15} className={costOpen ? 'flip' : ''} />
          </button>
          <span className="tl-chip quiet" title={sharedHint}>{day.stops.length} {day.stops.length === 1 ? 'parada' : 'paradas'}</span>
          <button className="tl-chip quiet" disabled={!online} onClick={editDay}><Pencil size={14} />Editar dia</button>
        </div>
        {costOpen && (
          <div className="tl-cost-list">
            <p className="tl-cost-split">{people.p1} {money(cost.p1)} · {people.p2} {money(cost.p2)}{cost.unknown > 0 ? ` · ${cost.unknown} sem valor` : ''}</p>
            {rows.length === 0 && <p className="tl-empty">Nenhum gasto nesta data.</p>}
            {rows.map(r => (
              <button key={r.item.id} className="tl-cost-row" disabled={!online} onClick={() => editBudget(r.item)}>
                <span><strong>{r.item.label}</strong><small>{categories[r.item.category]}{r.nightly ? ' · por noite' : ''}{r.item.paid ? ' · pago' : ''}</small></span>
                <b>{r.parts.total === null ? 'a informar' : money(r.parts.total)}</b>
              </button>
            ))}
            <button className="text-button" disabled={!online} onClick={addExpense}><Plus size={15} />Registrar gasto deste dia</button>
          </div>
        )}
      </header>

      <StayCard state={state} scenario={scenario} day={day} openHotel={openHotel} />
      {day.notes && <p className="tl-day-notes">{day.notes}</p>}

      <ol className={'tl-list' + (order ? ' is-dragging' : '')} ref={list}>
        {stops.map((s, i) => {
          const p = state.places[s.placeId];
          // Paradas com o mesmo horário acontecem em paralelo (ex.: cada um pega um transporte):
          // o trecho de cada uma sai da parada anterior ao grupo, não da outra parada paralela.
          let groupStart = i; while (groupStart > 0 && s.time && stops[groupStart - 1].time === s.time) groupStart--;
          const parallel = groupStart < i;
          const prev = stops.slice(0, groupStart).map(x => state.places[x.placeId]).filter(Boolean).at(-1) || (p?.city === day.city ? hotel : undefined);
          const est = prev && p ? walking(prev, p) : null;
          const Icon = stopIcon(s, p), luggage = isLuggageStop(s, p), reserved = s.status === 'reserved', number = routeNumber(stops, i);
          const hasMore = !!(s.notes || p?.note || p?.address);
          const showMore = moreOpen[s.id] ?? (notesExpanded && !!s.notes);
          const dragging = drag.current?.id === s.id && !!order;
          return (
            <li key={s.id} className={'tl-item' + (parallel ? ' parallel' : '')}>
              {parallel && <div className="tl-parallel" aria-label="Ao mesmo tempo que a parada anterior">ao mesmo tempo, às {s.time}</div>}
              {p && prev && p.id !== prev.id && (
                <LegRow stop={s} from={prev} to={p} open={legOpen === s.id} onToggle={() => setLegOpen(legOpen === s.id ? '' : s.id)}>
                  {legOpen === s.id && <LegEditor stop={s} from={prev} to={p} estimate={est} online={online} saving={saving}
                    onClose={() => setLegOpen('')} onSave={fields => saveStop(s.id, fields, 'Ajustou o trecho até ' + (s.title || p.name))} />}
                </LegRow>
              )}
              <article data-stop-id={s.id} data-place={p?.id || ''}
                className={'tl-card' + (s.status === 'done' ? ' done' : '') + (luggage ? ' luggage' : '') + (reserved ? ' reserved' : '') + (selected && selected === p?.id ? ' focused' : '') + (dragging ? ' dragging' : '')}
                onClick={e => { if ((e.target as HTMLElement).closest('button,a,input,summary,.tl-more')) return; if (online) editStop(s); }}>
                <div className="tl-time"><span>{s.time || 'Livre'}</span>{s.duration > 0 && <small>{durationText(s.duration)}</small>}</div>
                <button className={'tl-dot' + (s.status === 'done' ? ' checked' : '')} disabled={!online || saving}
                  aria-label={(s.status === 'done' ? 'Desmarcar visita: ' : 'Marcar como feita: ') + (s.title || p?.name || 'parada')} onClick={() => toggleDone(s)}>
                  {s.status === 'done' ? <Check size={16} /> : <Icon size={16} />}
                  {number && <b className="tl-number" aria-hidden="true">{number}</b>}
                </button>
                <div className="tl-main">
                  <h2><button className="tl-title" disabled={!online} onClick={() => editStop(s)}>{s.title || p?.name || 'Tempo livre'}</button></h2>
                  {(s.title && p && s.title !== p.name) && <span className="tl-place">{p.name}</span>}
                  <div className="tl-tags">
                    {reserved && <span className="tl-tag reserved"><Check size={12} />Reservado</span>}
                    {luggage && <span className="tl-tag luggage"><Luggage size={12} />Malas</span>}
                    {s.costNote && <span className="tl-tag cost">{s.costNote}</span>}
                  </div>
                  {hasMore && <button className="tl-more-toggle" aria-expanded={showMore} onClick={() => setMoreOpen(m => ({ ...m, [s.id]: !showMore }))}>{showMore ? 'ver menos' : 'ver mais'}<ChevronDown size={14} className={showMore ? 'flip' : ''} /></button>}
                  {showMore && (
                    <div className="tl-more">
                      {s.notes && <p>{s.notes}</p>}
                      {p?.note && <p className="tl-place-note">{p.note}</p>}
                      <div className="tl-more-links">
                        {p && <a href={mapsUrl(p.address)} target="_blank" rel="noreferrer"><MapPin size={14} />{p.address || 'Abrir endereço'}</a>}
                        {p?.source && /^https:/.test(p.source) && <a href={p.source} target="_blank" rel="noreferrer">Site oficial<ExternalLink size={12} /></a>}
                      </div>
                    </div>
                  )}
                </div>
                <div className="tl-side">
                  <button className="tl-grip" aria-label={'Arrastar para reordenar: ' + (s.title || p?.name || 'parada')} disabled={!online || saving}
                    onPointerDown={e => dragStart(e, s.id)}
                    onKeyDown={e => { if (e.key === 'ArrowUp') { e.preventDefault(); move(i, -1); } else if (e.key === 'ArrowDown') { e.preventDefault(); move(i, 1); } }}>
                    <GripVertical size={18} />
                  </button>
                  <div className="tl-menu-wrap">
                    <button className="tl-menu-button" aria-haspopup="menu" aria-expanded={menuOpen === s.id} aria-label={'Mais opções: ' + (s.title || p?.name || 'parada')} onClick={() => setMenuOpen(menuOpen === s.id ? '' : s.id)}><Ellipsis size={18} /></button>
                    {menuOpen === s.id && (
                      <div className="tl-menu" role="menu">
                        <button role="menuitem" disabled={!online} onClick={() => { setMenuOpen(''); editStop(s); }}><Pencil size={15} />Editar parada</button>
                        {p && <button role="menuitem" onClick={() => { setMenuOpen(''); onShowOnMap(p.id); }}><MapPin size={15} />Ver no mapa</button>}
                        <button role="menuitem" disabled={!online || saving} onClick={() => { setMenuOpen(''); organize(s); }}><Copy size={15} />Mover ou copiar para outro dia</button>
                        <button role="menuitem" disabled={!online || saving || i === 0} onClick={() => move(i, -1)}><ArrowUp size={15} />Subir</button>
                        <button role="menuitem" disabled={!online || saving || i === stops.length - 1} onClick={() => move(i, 1)}><ArrowDown size={15} />Descer</button>
                        <button role="menuitem" disabled={!online || saving} onClick={() => { setMenuOpen(''); toggleDone(s); }}><Check size={15} />{s.status === 'done' ? 'Desmarcar visita' : 'Marcar como feita'}</button>
                      </div>
                    )}
                  </div>
                </div>
              </article>
            </li>
          );
        })}
      </ol>
      <button className="tl-add" disabled={!online} onClick={() => editStop()}><Plus size={18} />Adicionar parada</button>
      {day.luggage && <div className="tl-luggage"><Luggage size={18} /><div><strong>Como ficam as malas</strong><p>{day.luggage}</p></div></div>}
      {extras && <details className="tl-extras"><summary>Ajustes e resumo do dia<ChevronDown size={16} /></summary><p className="tl-hint">{sharedHint}</p>{extras}</details>}
      <p className="tl-footnote">Para mudar transporte ou tempo, toquem no trecho. Para mudar a ordem, arrastem pela alça. Só bilhetes e reservas têm horário fixo.</p>
      <button className="tl-fab" aria-label="Adicionar parada neste dia" disabled={!online} onClick={() => editStop()}><Plus size={26} /></button>
    </section>
  );
}
