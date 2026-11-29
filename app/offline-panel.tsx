"use client";
import { useEffect, useState } from 'react';
import { Download, WifiOff, ShieldCheck, Smartphone, RefreshCw, Trash2, Check } from 'lucide-react';
import type { TripState } from '../lib/trip-types';
import { offlineStore, prepareOfflineWorker, type OfflineStatus } from '../lib/offline-client';
import { offlineTrip, downloadText } from '../lib/trip-export';
import OfflineMapsPanel from './offline-maps-panel';
import OfflineWalksPanel from './offline-walks-panel';
import {readTripResponse} from '../lib/trip-network';

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };

export default function OfflinePanel({ state, scenario, revision, online }: { state: TripState; scenario: string; revision: number; online: boolean }) {
  const [copy, setCopy] = useState<OfflineStatus>(null), [pin, setPin] = useState(''), [busy, setBusy] = useState(false);
  const [error, setError] = useState(''), [message, setMessage] = useState(''), [install, setInstall] = useState<InstallPrompt | null>(null);
  const [installed, setInstalled] = useState(false);
  const [installMessage, setInstallMessage] = useState('');
  useEffect(() => {
    offlineStore().then(s => s.status()).then(setCopy).catch(() => {});
    const h = (e: Event) => { e.preventDefault(); setInstall(e as InstallPrompt); };
    const standalone = window.matchMedia('(display-mode: standalone)');
    const detectInstalled = () => setInstalled(standalone.matches || Boolean((navigator as Navigator & { standalone?: boolean }).standalone) || /Electron\//.test(navigator.userAgent));
    const completed = () => { setInstalled(true); setInstall(null); setInstallMessage('App instalado. Abram pelo ícone para preparar a cópia nesse app também.'); };
    detectInstalled();
    window.addEventListener('beforeinstallprompt', h);
    window.addEventListener('appinstalled', completed);
    standalone.addEventListener('change', detectInstalled);
    return () => { window.removeEventListener('beforeinstallprompt', h); window.removeEventListener('appinstalled', completed); standalone.removeEventListener('change', detectInstalled); };
  }, []);
  async function save(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setError(''); setMessage('');
    try {
      const auth = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin }),signal:AbortSignal.timeout(15000) }), a: any = await auth.json();
      if (!auth.ok) throw Error(a.error || 'Confiram o PIN.');
      await prepareOfflineWorker();
      const d = await readTripResponse();
      const store = await offlineStore(), next = await store.saveSnapshot(d.state, d.revision, pin);
      setCopy(next); setPin(''); setMessage('Roteiro baixado neste aparelho. Abram a viagem salva para conferir antes de sair.');
    } catch (e) { setError(e instanceof Error&&['AbortError','TimeoutError'].includes(e.name)?'A conexão demorou. A cópia anterior continua guardada; tentem novamente.':e instanceof Error ? e.message : 'Não foi possível salvar a cópia.'); } finally { setBusy(false); }
  }
  async function installInBrowser() {
    if (!install) return;
    try {
      await install.prompt();
      const result = await install.userChoice;
      setInstallMessage(result.outcome === 'accepted' ? 'Instalação solicitada. Abram o Itinera pelo ícone e preparem a cópia nele.' : 'Podem instalar depois pelo menu do navegador.');
    } catch { setInstallMessage('Usem a opção de instalar no menu do navegador.'); } finally { setInstall(null); }
  }
  return <>
    <div className="page-heading"><div><h1>Usar sem internet</h1><p>Instalem o app e baixem o roteiro e os mapas antes de sair. Depois ele abre mesmo sem sinal.</p></div><WifiOff size={30} /></div>
    <div className="offline-setup-grid">
      <section className="offline-setup-card"><div className="offline-card-icon"><ShieldCheck size={26} /></div><h2>Baixar o roteiro neste aparelho</h2><p>Roteiro, endereços, orçamento, reservas e malas ficam protegidos com o PIN. Sem internet, vocês podem editar visitas, notas, preparativos, reservas e registrar gastos.</p>
        {copy ? <div className="offline-copy-status"><strong>Roteiro salvo neste app</strong><span>{new Date(copy.savedAt).toLocaleString('pt-BR')}</span><small>Versão dos dados {copy.revision}{copy.revision < revision ? ' · há mudanças online para atualizar' : ''}</small>{Boolean(copy.pendingCount) && <small>Há {copy.pendingCount} {copy.pendingCount === 1 ? 'alteração salva' : 'alterações salvas'} neste aparelho. A versão online ainda não inclui essas mudanças. Usem “Abrir viagem salva” abaixo para revisar e sincronizar antes de baixar uma nova cópia.</small>}</div> : <div className="offline-copy-status"><strong>Ainda não há uma cópia aqui.</strong><span>Façam este download com internet.</span></div>}
        <form onSubmit={save}><label>Confirmar PIN para baixar<input type="password" inputMode="numeric" autoComplete="off" pattern="[0-9]{4}" maxLength={4} minLength={4} required value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, ''))} placeholder="••••" disabled={busy} /></label><button className="button green" disabled={!online || busy || pin.length !== 4 || Boolean(copy?.pendingCount)}>{copy ? <RefreshCw size={17} /> : <Download size={17} />} {busy ? 'Baixando roteiro…' : copy ? 'Atualizar roteiro neste aparelho' : 'Baixar roteiro para usar offline'}</button></form>
        {message && <p className="offline-success" role="status">{message}</p>}{error && <p className="form-error" role="alert">{error}</p>}
        {copy && <div className="offline-copy-actions"><a className="button" href="/offline.html"><WifiOff size={17} />Abrir viagem salva</a><button className="text-button" disabled={busy || Boolean(copy.pendingCount)} onClick={async () => { if (!confirm('Remover somente a cópia offline deste aparelho? O roteiro online continua salvo.')) return; try { await (await offlineStore()).remove(); setCopy(null); setMessage('Cópia deste aparelho removida. O roteiro online continua salvo.'); } catch (err) { setError(err instanceof Error ? err.message : 'Não foi possível remover a cópia local.'); } }}><Trash2 size={15} />Remover cópia local</button></div>}
        <small>O roteiro e as mudanças ficam criptografados neste aparelho. Vocês escolhem quando sincronizar para compartilhar com o outro. O app compara as versões antes de substituir uma edição feita pela outra pessoa.</small>
      </section>
    </div>
    <OfflineMapsPanel online={online}/>
    <OfflineWalksPanel state={state} online={online}/>
    <section className="offline-capabilities"><h2>O que funciona sem internet</h2><div><article><strong>A viagem continua neste aparelho</strong><p>Consultem o roteiro, endereços, orçamento e códigos de reserva. Marquem visitas e preparativos, reorganizem paradas, editem notas e plano B, guardem reservas e registrem gastos com a divisão entre vocês. Os mapas baixados permitem explorar as ruas e estimar caminhadas.</p></article><article><strong>Com internet, quando vocês quiserem</strong><p>Sincronizem as mudanças entre os aparelhos. Cotação, sites externos, transporte público e informações ao vivo precisam de conexão. Os mapas das cidades já baixados continuam disponíveis.</p></article></div><p>Usem “Abrir viagem salva” para conferir antes de sair. Baixem o roteiro e os mapas neste mesmo app ou navegador. Não é preciso sincronizar para consultar ou editar o que já está salvo.</p></section>
    <details className="installers-disclosure"><summary>Instalar como app<small>Ícone na tela inicial, abre em janela própria</small></summary>      <section className="offline-setup-card"><div className="offline-card-icon"><Smartphone size={26} /></div><h2>Instalar pelo navegador também</h2><p>Mais simples que instalar: o Itinera ganha um ícone e abre em janela própria.</p>
        {install && !installed && <button className="button green" onClick={installInBrowser}><Download size={17} />Instalar neste aparelho</button>}
        {installMessage && <p className="offline-success" role="status">{installMessage}</p>}
        <div className="install-instructions"><h3>Windows e Linux · Chrome ou Edge</h3><ol><li>Abram o Itinera no navegador.</li><li>Usem o ícone de instalação na barra de endereço ou a opção <strong>Instalar Itinera</strong> no menu.</li><li>Abram pelo novo ícone e preparem a consulta offline nele.</li></ol><h3>Android · Chrome</h3><ol><li>Abram o endereço no Chrome.</li><li>No menu ⋮, escolham <strong>Instalar app</strong> ou <strong>Adicionar à tela inicial</strong>.</li><li>Abram pelo ícone e preparem a cópia.</li></ol><details><summary>iPhone · Safari</summary><ol><li>Abram o endereço no Safari.</li><li>Toquem em <strong>Compartilhar → Adicionar à Tela de Início</strong>.</li><li>Abram pelo ícone e preparem a cópia nele também.</li></ol></details></div>
        <small>O armazenamento pertence ao app ou navegador e ao endereço usado. Cada pessoa precisa preparar o próprio aparelho. Se limparem os dados ou removerem o app, pode ser necessário salvar novamente.</small>
      </section>
</details>
    <section className="travel-toolbox"><h2>Uma cópia extra, como arquivo</h2><p>Se preferirem, baixem também o roteiro em HTML. Ele abre como um arquivo local, sem depender da instalação do app.</p><button className="button" onClick={() => downloadText(offlineTrip(state, scenario), `itinera-roteiro-${scenario}dez.html`, 'text/html;charset=utf-8')}><Download size={17} />Baixar roteiro deste cenário</button><small>O arquivo baixado contém os dados do roteiro e não usa o PIN do app. Guardem no próprio aparelho.</small></section>
  </>;
}
