"use client";
import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Download, Footprints } from 'lucide-react';
import type { TripState } from '../lib/trip-types';
import { fetchWalk, hasSavedWalk, tripWalkLegs } from '../lib/walk-routes';
import { TRANSITOUS_SOURCES, WALK_DAILY_LIMIT } from '../lib/transit-plan';
import './offline-maps-panel.css';

/**
 * Salva no aparelho as caminhadas de todos os dias (Transitous), para o mapa mostrar o caminho
 * pelas ruas mesmo sem internet. Só roda quando a pessoa toca no botão, um trecho por vez.
 */
export default function OfflineWalksPanel({ state, online }: { state: TripState; online: boolean }) {
  const legs = useMemo(() => tripWalkLegs(state, Object.values(state.days).sort((a, b) => a.date.localeCompare(b.date))), [state]);
  const [saved, setSaved] = useState(0), [job, setJob] = useState<{ done: number; total: number } | null>(null), [message, setMessage] = useState('');
  const stop = useRef<AbortController | null>(null);
  const count = () => legs.filter(l => hasSavedWalk(l.key)).length;
  useEffect(() => { setSaved(count()); }, [legs]);
  useEffect(() => () => stop.current?.abort(), []);
  const missing = legs.filter(l => !hasSavedWalk(l.key));
  async function saveAll() {
    if (job || !online || !missing.length) return;
    const ctrl = new AbortController(); stop.current = ctrl; setMessage('');
    let done = 0; setJob({ done, total: missing.length });
    for (const l of missing) {
      if (ctrl.signal.aborted) break;
      try { await fetchWalk(l, { online: true, signal: ctrl.signal }); } catch { /* segue para o próximo trecho */ }
      done++; setJob({ done, total: missing.length }); setSaved(count());
    }
    const left = legs.length - count();
    setJob(null);
    setMessage(ctrl.signal.aborted ? 'Parado. O que já foi salvo continua no aparelho.' : left ? `${left} ${left === 1 ? 'trecho ficou' : 'trechos ficaram'} sem caminho salvo (lugar longe de ruas ou limite de ${WALK_DAILY_LIMIT} por dia). Tentem de novo mais tarde.` : 'Todas as caminhadas estão salvas neste aparelho.');
  }
  return <details className="offline-maps-download">
    <summary><span className="offline-card-icon"><Footprints size={25} /></span><span><strong>Caminhadas para levar sem sinal</strong><small>{saved} de {legs.length} trechos a pé salvos neste aparelho</small></span><ChevronDown size={20} className="offline-maps-chevron" /></summary>
    <div className="offline-maps-download-body" aria-busy={!!job}>
      <p>Salva o caminho pelas ruas, o tempo e as ruas principais de cada trecho a pé do roteiro. Sem internet, o mapa do app e a viagem salva usam esses caminhos. Trechos que não foram salvos usam as ruas do mapa baixado da cidade.</p>
      <div className="offline-maps-download-toolbar">
        <div><strong>{missing.length ? `Faltam ${missing.length} ${missing.length === 1 ? 'trecho' : 'trechos'}` : 'Tudo salvo'}</strong><small>Leva cerca de {Math.max(1, Math.ceil(missing.length * 1.3 / 60))} min · um trecho por vez</small></div>
        {job ? <button className="button" onClick={() => stop.current?.abort()}>Parar</button>
          : <button className="button green" disabled={!online || !missing.length} onClick={() => void saveAll()}>{missing.length ? <><Download size={17} />Salvar caminhadas</> : <><Check size={17} />Tudo salvo</>}</button>}
      </div>
      {!online && <p className="offline-maps-hint">Vocês estão sem conexão. Para salvar as caminhadas que faltam, conectem-se à internet.</p>}
      {job && <div className="offline-maps-download-progress" role="status" aria-live="polite"><strong>Salvando caminhadas…</strong><span>{job.done} de {job.total} concluídos</span><progress max={job.total} value={job.done} aria-label="Caminhadas salvas" /></div>}
      {message && <p className="offline-success" role="status">{message}</p>}
      <p className="offline-maps-hint">Caminhos calculados pelo <a href={TRANSITOUS_SOURCES} target="_blank" rel="noopener noreferrer">Transitous</a> com dados do OpenStreetMap. As linhas de ônibus, bonde e metrô ficam salvas quando vocês tocam em "Ver linhas" no mapa.</p>
    </div>
  </details>;
}
