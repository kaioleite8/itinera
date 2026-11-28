"use client";
import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Download, Map as MapIcon, RefreshCw, Trash2 } from 'lucide-react';
import { offlineMapClient, validateSavedMaps, type SavedMap } from '../lib/offline-map-client';
import './offline-maps-panel.css';

const size = (bytes: number) => `${(bytes / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`;
const date = (value?: string) => value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleDateString('pt-BR') : '';
function downloadError(error: unknown) {
  const name = error && typeof error === 'object' && 'name' in error ? String(error.name) : '';
  const message = error instanceof Error ? error.message : '';
  return /quota|space|storage|espaço/i.test(name + ' ' + message)
    ? 'Não há espaço disponível para este mapa. Se quiserem, removam um mapa já baixado e tentem novamente. As edições da viagem não foram apagadas.'
    : message || 'Não foi possível concluir o download. Os mapas já salvos continuam disponíveis; tentem novamente com internet.';
}
type Job = { label: string; completed: number; total: number };

export default function OfflineMapsPanel({ online }: { online: boolean }) {
  const [expanded, setExpanded] = useState(false), [maps, setMaps] = useState<SavedMap[] | null>(null);
  const [loading, setLoading] = useState(false), [job, setJob] = useState<Job | null>(null);
  const [error, setError] = useState(''), [message, setMessage] = useState('');
  const mounted = useRef(true), running = useRef(false), initialized = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  async function refresh() {
    const client = await offlineMapClient(), next = validateSavedMaps(await client.list());
    if (mounted.current) setMaps(next);
    return next;
  }
  async function load() {
    if (running.current) return;
    running.current = true; setLoading(true); setError('');
    try { await refresh(); initialized.current = true; }
    catch (err) { if (mounted.current) setError(downloadError(err)); }
    finally { running.current = false; if (mounted.current) setLoading(false); }
  }
  useEffect(() => { if (expanded && !initialized.current) void load(); }, [expanded]);
  async function download(selected: SavedMap[]) {
    if (!online || running.current || !selected.length) return;
    running.current = true; setError(''); setMessage('');
    let completed = 0;
    setJob({ label: 'Preparando o download…', completed, total: selected.length });
    try {
      const client = await offlineMapClient();
      for (const region of selected) {
        if (mounted.current) setJob({ label: `Baixando ${region.name}…`, completed, total: selected.length });
        await client.download(region.id); completed++;
        await refresh();
        if (mounted.current) setJob({ label: `${region.name} salvo neste aparelho.`, completed, total: selected.length });
      }
      if (mounted.current) setMessage(selected.length === 1 ? `Mapa de ${selected[0].name} salvo. Ele já pode ser aberto no roteiro offline.` : `${completed} mapas salvos. Confiram os caminhos no roteiro offline antes de sair.`);
    } catch (err) {
      if (mounted.current) setError(`${completed ? `${completed} de ${selected.length} mapas foram salvos. ` : ''}${downloadError(err)}`);
      try { await refresh(); } catch { /* Keep the last known list on network failure. */ }
    } finally { running.current = false; if (mounted.current) setJob(null); }
  }
  async function remove(region: SavedMap) {
    if (running.current || !confirm(`Remover somente o mapa de ${region.name} deste aparelho? O roteiro, as edições e os outros mapas continuam salvos.`)) return;
    running.current = true; setError(''); setMessage(''); setJob({ label: `Removendo mapa de ${region.name}…`, completed: 0, total: 1 });
    try { await (await offlineMapClient()).remove(region.id); await refresh(); if (mounted.current) setMessage(`Mapa de ${region.name} removido deste aparelho. O roteiro e as edições continuam salvos.`); }
    catch (err) { if (mounted.current) setError(downloadError(err)); }
    finally { running.current = false; if (mounted.current) setJob(null); }
  }
  const saved = maps?.filter(region => region.downloaded) || [], remaining = maps?.filter(region => !region.downloaded) || [];
  const disabled = loading || !!job;
  return <details className="offline-maps-download" onToggle={event => setExpanded(event.currentTarget.open)}>
    <summary><span className="offline-card-icon"><MapIcon size={25} /></span><span><strong>Mapas para levar sem sinal</strong><small>{maps ? `${saved.length} de ${maps.length} cidades salvas neste aparelho` : 'Escolham as cidades e baixem as ruas antes de sair'}</small></span><ChevronDown size={20} className="offline-maps-chevron" /></summary>
    <div className="offline-maps-download-body" aria-busy={disabled}>
      <p>O mapa salvo mostra ruas, pontos da viagem e caminhadas dentro da área baixada. O download é separado da cópia do roteiro.</p>
      {loading && <p role="status">Conferindo os mapas deste aparelho…</p>}
      {maps && <>
        <div className="offline-maps-download-toolbar"><div><strong>{maps.length} cidades · {size(maps.reduce((total, region) => total + region.sizeBytes, 0))} no total</strong><small>{saved.length ? `${size(saved.reduce((total, region) => total + region.sizeBytes, 0))} já baixados` : 'Nenhum mapa foi baixado automaticamente.'}</small></div><button className="button green" disabled={disabled || !online || !remaining.length} onClick={() => void download(remaining)}><Download size={17} />{remaining.length ? 'Baixar mapas que faltam' : 'Todos os mapas salvos'}</button></div>
        {!online && <p className="offline-maps-hint">Vocês estão sem conexão. Os mapas já baixados continuam disponíveis; novos downloads precisam de internet.</p>}
        <ul className="offline-maps-download-list">{maps.map(region => <li key={region.id}><div><strong>{region.name}</strong><span>{size(region.sizeBytes)}{date(region.updatedAt) ? ` · dados de ${date(region.updatedAt)}` : ''}</span><small className={region.downloaded ? 'offline-map-is-saved' : ''}>{region.downloaded ? <><Check size={14} />Disponível sem internet</> : 'Ainda não baixado'}</small></div><div className="offline-maps-download-actions"><button className="button" disabled={disabled || !online} onClick={() => void download([region])} aria-label={`${region.downloaded ? 'Atualizar' : 'Baixar'} mapa de ${region.name}`}>{region.downloaded ? <RefreshCw size={16} /> : <Download size={16} />}{region.downloaded ? 'Atualizar' : 'Baixar'}</button>{region.downloaded && <button className="text-button" disabled={disabled} onClick={() => void remove(region)} aria-label={`Remover mapa de ${region.name}`}><Trash2 size={16} />Remover</button>}</div></li>)}</ul>
      </>}
      {job && <div className="offline-maps-download-progress" role="status" aria-live="polite"><strong>{job.label}</strong><span>{job.completed} de {job.total} concluídos</span><progress max={job.total} value={job.completed} aria-label="Mapas concluídos" /></div>}
      {message && <p className="offline-success" role="status">{message}</p>}
      {error && <div className="offline-maps-download-error" role="alert"><p>{error}</p>{!maps && <button className="button" disabled={disabled} onClick={() => void load()}><RefreshCw size={16} />Tentar novamente</button>}</div>}
      <p className="offline-maps-hint">Cada download cobre a área do roteiro daquela cidade. Não inclui trânsito, horários de transporte nem o país inteiro. As ruas usam dados abertos do OpenStreetMap; confiram acessos e placas locais.</p>
    </div>
  </details>;
}
