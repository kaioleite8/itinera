import { status, unlock, lock, itemParts, applyChanges, syncPending, resolveConflict } from './offline-store.js';
import { prepareOfflineExpense } from './offline-expense.js';
import { renderOfflineMap } from './offline-map.js';
import {parseStayDetails,serializeStayDetails,stayDetailsKey,STAY_TEXT_FIELDS,STAY_LIST_FIELDS} from './stay-details.js';
import {lockDevice,unlockDevice,watchDeviceLock} from './device-lock.js';

const e = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const names = { general: 'Geral', arrival: 'Chegada', transfer: 'Entre cidades' };
/** Nomes das cidades e dos viajantes vêm da própria viagem salva. */
function registerTrip(state) { for (const [id, c] of Object.entries(state?.cities || {})) if (c?.name) names[id] = c.name; let t = state?.settings?.travelers; if (typeof t === 'string') { try { t = JSON.parse(t); } catch { t = null; } } if (t && typeof t.p1 === 'string' && t.p1.trim()) people.p1 = t.p1.trim(); if (t && typeof t.p2 === 'string' && t.p2.trim()) people.p2 = t.p2.trim(); }
const people = { p1: 'Pessoa 1', p2: 'Pessoa 2' };
const tripZone = () => { const z = payload?.state?.settings?.timeZone; try { if (typeof z === 'string' && z) { new Intl.DateTimeFormat('en', { timeZone: z }); return z; } } catch {} return 'Europe/Lisbon'; };
const categories = { lodging: 'Hospedagem', food: 'Alimentação', tickets: 'Ingressos', transport: 'Transporte', flight: 'Voos', insurance: 'Seguro', reserve: 'Reserva', shopping: 'Compras', other: 'Outros' };
const modes = { walking: 'A pé', transit: 'Transporte público', train: 'Trem', bus: 'Ônibus', tram: 'Tram', metro: 'Metrô', funicular: 'Funicular', taxi: 'Táxi', driving: 'Carro', flight: 'Voo' };
const statuses = { planned: 'A planejar', reserved: 'Reservado', done: 'Visitado' };
const money = v => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'EUR' }).format(v);
const round = v => Math.round((v + Number.EPSILON) * 100) / 100;
const parsed = (v, fallback) => { try { return JSON.parse(v); } catch { return fallback; } };
const date = s => new Date(s + 'T12:00:00Z').toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', weekday: 'short' });
const uid = () => crypto.randomUUID().replaceAll('-', '').slice(0, 16);
const $ = id => document.getElementById(id);
let payload = null, scenario = 'main', dayId = '', view = 'days', query = '', author = '', stayFocus = 'all';
const sections = { days: 'Roteiro', map: 'Mapa', budget: 'Gastos', more: 'Mais', places: 'Endereços', bookings: 'Reservas', tasks: 'Preparativos', stays: 'Hospedagens', privacy: 'Privacidade' };
const icons = { days: '<path d="M8 3v4m8-4v4M4 10h16M5 5h14a1 1 0 0 1 1 1v14H4V6a1 1 0 0 1 1-1Z"/>', map: '<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3V6Zm6-3v15m6-12v15"/>', budget: '<path d="M20 8H5a2 2 0 0 1 0-4h13v4m2 0v12H5a2 2 0 0 1-2-2V6m17 6h-5v4h5"/>', more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>' };
const icon = key => `<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[key]}</svg>`;
let syncing = false, mutating = false, conflict = null, syncMessage = '', dialogDirty = false, focusBeforeDialog = null, mapCleanup = null, toastTimer = null, returnAfterAuthor = null;
const root = () => $('app');
const pending = () => payload?.pending?.length || 0;
const dialogOpen = () => Boolean($('dialog-root')?.firstElementChild);
const stayCities = () => Object.keys(payload?.state?.cities || {});
const stayLabels = {room:'Quarto / acomodação',occupancy:'Hóspedes da reserva',bathroom:'Banheiro',breakfast:'Café da manhã',payment:'Pagamento',cancellation:'Cancelamento',luggage:'Guarda de malas',access:'Acesso e chegada',sourceNote:'Fonte e conferência',notes:'Observações'};
const stayListLabels = {included:'Incluído na reserva',notIncluded:'Não incluído',paidExtras:'Pago à parte / extras',toConfirm:'A confirmar'};
function scenarioSelection() { return 'main'; }
function stayDates(city, state) {
  const info = state.cities[city] || {}, arrival = info.arrival, departure = info.departure;
  const valid = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
  const nights = valid(arrival) && valid(departure) ? Math.round((Date.parse(departure+'T12:00:00Z')-Date.parse(arrival+'T12:00:00Z'))/86400000) : null;
  return {arrival:valid(arrival)?date(arrival):'A confirmar',departure:valid(departure)?date(departure):'A confirmar',nights:Number.isFinite(nights)&&nights>=0?nights:null};
}
function lockSavedTrip() {
  if (!payload || syncing || mutating) return;
  // Best effort only: the lock itself never waits for a network response.
  try { fetch('/api/auth',{method:'DELETE',keepalive:true}).catch(()=>{}); } catch {}
  lockDevice();
}
watchDeviceLock(locked => {
  if (!locked || !payload) return;
  cleanupMap(); lock(); payload = null; conflict = null; dialogDirty = false; focusBeforeDialog = null;
  $('dialog-root').innerHTML = ''; document.body.classList.remove('dialog-open');
  $('toast').textContent = ''; $('toast').hidden = true;
  root().innerHTML = '<section class="unlock"><h1>Viagem bloqueada.</h1><p>Abram novamente com o PIN. As alterações já salvas continuam guardadas neste aparelho.</p><a href="/offline.html">Abrir viagem salva</a></section>';
  location.reload();
});
function displayState(state) { return state; }
function displayStopTitle(stop,place) { return stop.title || place?.name || 'Tempo livre'; }
function days() { return Object.values(payload.state.days).filter(d => !d.scenario || d.scenario === scenario).sort((a, b) => a.date.localeCompare(b.date)); }
function currentDay() { return days().find(d => d.id === dayId) || days()[0]; }
// Mesma regra do app: pagos e itens criados à mão nunca somem pela data; só os gerados pelo roteiro.
function budgetVisible(i) { return !(i.scenarios && !i.scenarios.includes(scenario)); }
function notebook() { return Object.entries(payload.state.settings).filter(([k]) => k.startsWith('notebook_')).map(([, v]) => parsed(v, null)).filter(v => v && (!v.scenarios || v.scenarios.includes(scenario))); }
function flash(text) { clearTimeout(toastTimer); $('toast').textContent = text; $('toast').hidden = false; toastTimer = setTimeout(() => { $('toast').hidden = true; }, 6500); }
function requireAuthor() { if (author) return true; if (view !== 'more') { returnAfterAuthor = view; view = 'more'; query = ''; render(); } flash('Antes de editar, escolham uma pessoa em “Quem está usando?”.'); $('editor-name')?.focus(); return false; }
function options(items, selected) { return Object.entries(items).map(([value, label]) => `<option value="${e(value)}" ${value === selected ? 'selected' : ''}>${e(label)}</option>`).join(''); }
function input(name, label, value, extra = '') { return `<label>${e(label)}<input name="${e(name)}" value="${e(value)}" ${extra}></label>`; }
function textarea(name, label, value, max = 5000) { return `<label class="wide">${e(label)}<textarea name="${e(name)}" rows="4" maxlength="${max}">${e(value)}</textarea></label>`; }
function select(name, label, values, selected, extra = '') { return `<label>${e(label)}<select name="${e(name)}" ${extra}>${options(values, selected)}</select></label>`; }
const formValue = (form, key) => form.elements.namedItem(key)?.value || '';
const decimal = text => Number(String(text).replace(',', '.'));

function rememberLocation() {
  try { localStorage.setItem('itinera-offline-view', view); localStorage.setItem('itinera-offline-day', dayId); localStorage.setItem('itinera-scenario', scenario); } catch {}
}
function navigate(next) {
  if (dialogOpen() || syncing || mutating) return;
  view = next; query = ''; render();
  $('content')?.focus({ preventScroll: true }); window.scrollTo({ top: 0, behavior: 'instant' });
}
function bindNavigation(scope = root()) {
  scope.querySelectorAll('[data-view]').forEach(button => { button.onclick = () => { if (button.dataset.view === 'stays') stayFocus = button.dataset.stayCity || 'all'; navigate(button.dataset.view); }; });
}
function render() {
  const list = days(), d = currentDay(); dayId = d?.id || ''; rememberLocation();
  const count = pending(), connected = navigator.onLine, primary = ['places', 'bookings', 'tasks', 'stays', 'privacy'].includes(view) ? 'more' : view;
  root().innerHTML = `<section class="offline-banner" aria-label="Status da viagem salva"><div><span class="connection-dot ${connected ? 'connected' : ''}" aria-hidden="true"></span><strong>${connected ? 'Viagem salva' : 'Sem internet'}</strong><p>${count ? `${count} ${count === 1 ? 'alteração guardada' : 'alterações guardadas'} neste aparelho` : 'Roteiro disponível neste aparelho'}</p></div><div class="offline-banner-actions"><button id="sync" ${count ? 'class="primary"' : ''} ${syncing || mutating || !connected ? 'disabled' : ''}>${syncing ? 'Sincronizando…' : count ? 'Compartilhar mudanças' : 'Sincronizar'}</button><button data-view="more" class="status-details" aria-label="Ver detalhes da cópia e da sincronização">Detalhes</button><button id="quick-lock" aria-label="Bloquear viagem neste aparelho" ${syncing || mutating ? 'disabled' : ''}>Bloquear</button></div></section>${syncMessage ? `<p class="sync-message" role="status">${e(syncMessage)}</p>` : ''}${conflict ? '<section class="conflict-banner" role="alert"><p>Há duas versões de um item. As mudanças continuam guardadas.</p><button id="review-conflict">Comparar versões</button></section>' : ''}<nav class="primary-nav" aria-label="Navegação principal">${[['days', 'Roteiro'], ['map', 'Mapa'], ['budget', 'Gastos'], ['more', 'Mais']].map(([v, label]) => `<button data-view="${v}" ${primary === v ? 'aria-current="page"' : ''} class="${primary === v ? 'active' : ''}">${icon(v)}<span>${label}</span></button>`).join('')}</nav>${['days','map'].includes(view) ? `<div class="day-picker"><button id="previous-day" aria-label="Dia anterior" ${list.indexOf(d) <= 0 ? 'disabled' : ''}>‹</button><label>Dia da viagem<select id="day">${list.map(day => `<option value="${e(day.id)}" ${day.id === dayId ? 'selected' : ''}>${e(date(day.date))} · ${e(names[day.city] || day.city)}</option>`).join('')}</select></label><button id="next-day" aria-label="Dia seguinte" ${list.indexOf(d) >= list.length - 1 ? 'disabled' : ''}>›</button></div>` : ''}${['places','bookings','tasks','stays','privacy'].includes(view) ? '<button class="back-link" data-view="more">‹ Voltar a Mais</button>' : ''}${['days','places','budget','bookings','tasks','stays'].includes(view) ? `<details class="search-disclosure" ${query ? 'open' : ''}><summary>Buscar ${view === 'days' ? 'neste dia' : 'nesta seção'}</summary><label class="search-label"><span class="visually-hidden">Busca</span><input id="search" value="${e(query)}" placeholder="Nome, endereço ou observação" type="search"></label></details>` : ''}<section id="content" tabindex="-1" aria-label="${e(sections[view] || 'Viagem')}"></section><footer>Itinera · mudanças salvas aqui, compartilhadas quando vocês sincronizarem</footer>`;
  if ($('day')) $('day').onchange = event => { dayId = event.target.value; render(); };
  if ($('previous-day')) $('previous-day').onclick = () => { const next = list[list.indexOf(d) - 1]; if (next) { dayId = next.id; render(); } };
  if ($('next-day')) $('next-day').onclick = () => { const next = list[list.indexOf(d) + 1]; if (next) { dayId = next.id; render(); } };
  if ($('search')) $('search').oninput = event => { query = event.target.value; renderContent(currentDay()); };
  $('sync').onclick = () => synchronize(true);
  if ($('quick-lock')) $('quick-lock').onclick = lockSavedTrip;
  if ($('review-conflict')) $('review-conflict').onclick = openConflict;
  bindNavigation(); renderContent(d);
}

function renderStays(state, match) {
  const missingDetails = stayCities().some(city => { const details = parseStayDetails(state.settings[stayDetailsKey(city)]); return !STAY_TEXT_FIELDS.some(field=>details[field]) && !STAY_LIST_FIELDS.some(field=>details[field].length); });
  const rows = stayCities().filter(city => {
    const info = state.cities[city] || {}, hotel = state.places[info.hotelId], details = parseStayDetails(state.settings[stayDetailsKey(city)]);
    return (stayFocus === 'all' || stayFocus === city) && match(names[city],hotel?.name,hotel?.address,...STAY_TEXT_FIELDS.map(key=>details[key]),...STAY_LIST_FIELDS.flatMap(key=>details[key]));
  });
  const cards = rows.map(city => {
    const info = state.cities[city] || {}, hotel = state.places[info.hotelId], details = parseStayDetails(state.settings[stayDetailsKey(city)]), dates = stayDates(city,state);
    return `<article class="offline-stay-card"><div class="stay-card-heading"><div><span class="eyebrow">${e(names[city])}</span><h2>${e(hotel?.name || 'Hospedagem a definir')}</h2><p>${e(dates.arrival)} → ${e(dates.departure)}${dates.nights===null?'':` · ${dates.nights} ${dates.nights===1?'noite':'noites'}`}</p></div><button data-edit-stay="${city}">Editar detalhes</button></div>${hotel?.address?`<p class="stay-address">${e(hotel.address)}</p><button data-copy="${e(hotel.address)}">Copiar endereço</button>`:''}<div class="stay-timings"><span><small>Check-in</small><strong>${e(info.checkin || 'A confirmar')}</strong></span><span><small>Check-out</small><strong>${e(info.checkout || 'A confirmar')}</strong></span></div><dl class="stay-room-facts">${['room','occupancy','bathroom','breakfast'].map(key=>`<div><dt>${stayLabels[key]}</dt><dd>${e(details[key] || 'A confirmar na reserva')}</dd></div>`).join('')}</dl><div class="stay-inclusions">${STAY_LIST_FIELDS.map(key=>`<section class="stay-inclusion-group ${key}"><h3>${stayListLabels[key]}</h3>${details[key].length?`<ul>${details[key].map(text=>`<li>${e(text)}</li>`).join('')}</ul>`:'<p>Detalhes ainda não cadastrados.</p>'}</section>`).join('')}</div><details class="stay-conditions"><summary>Pagamento, acesso e condições</summary>${['payment','cancellation','luggage','access','notes'].map(key=>`<section><h3>${stayLabels[key]}</h3><p>${e(details[key] || 'A confirmar na reserva ou com a hospedagem.')}</p></section>`).join('')}</details>${details.sourceNote?`<p class="stay-source"><strong>Fonte e conferência</strong>${e(details.sourceNote)}</p>`:'<p class="stay-source">Os detalhes desta reserva ainda precisam ser conferidos. Um campo vazio não significa que o serviço está incluído.</p>'}</article>`;
  }).join('');
  return `<div class="heading"><span class="eyebrow">O QUE ESTÁ NA RESERVA</span><h1>Nossas hospedagens</h1><p>Incluído, extras e o que confirmar — junto dos horários e do acesso. Tudo fica nesta cópia para consultar sem sinal.</p></div>${missingDetails?'<section class="legacy-copy-note"><strong>Algumas hospedagens ainda não têm detalhes nesta cópia.</strong><p>Com internet, sincronizem as pendências e atualizem o roteiro em “Mais → App sem internet” para receber as informações mais recentes. Campo vazio não confirma que um serviço está incluído.</p></section>':''}<label class="stay-filter">Cidade<select id="stay-city">${options({'all':'Todas as hospedagens',...Object.fromEntries(stayCities().map(city=>[city,names[city]]))},stayFocus)}</select></label>${cards || '<article class="empty-state"><h2>Nenhuma hospedagem encontrada</h2><p>Limpem a busca ou escolham outra cidade.</p><button id="clear-search">Limpar busca</button></article>'}<p class="hint">Os detalhes descrevem a reserva de vocês. Alterar esta lista não muda valores nem lança despesas no orçamento. As condições do fornecedor continuam sendo a referência.</p>`;
}
function renderPrivacy() {
  return `<div class="heading"><span class="eyebrow">A VIAGEM É DE VOCÊS</span><h1>Privacidade e acesso</h1><p>Saibam o que fica neste aparelho e o que é compartilhado quando há conexão.</p></div><article class="offline-privacy-highlight"><h2>Bloquear este aparelho</h2><p>Oculta a viagem e exige o PIN para abri-la novamente. As alterações já salvas continuam guardadas, inclusive as que esperam para sincronizar.</p><button id="privacy-lock" class="primary">Bloquear viagem agora</button><p class="hint">Salvem um formulário antes de bloquear. O que ainda estiver sendo digitado pode ser perdido. O bloqueio deste aparelho não encerra o acesso nos outros aparelhos.</p></article><div class="offline-privacy-grid"><article><h2>PIN compartilhado</h2><p>Quem conhece o PIN pode consultar e editar a viagem. Um PIN de quatro dígitos oferece uma proteção básica; compartilhem o acesso apenas entre vocês e bloqueiem o app em aparelhos compartilhados.</p></article><article><h2>Cópia neste aparelho</h2><p>O roteiro e as mudanças salvas ficam criptografados no armazenamento do app ou navegador e são abertos com o PIN. O bloqueio oculta o conteúdo sem apagar a cópia nem a fila de alterações.</p></article><article><h2>Viagem compartilhada</h2><p>A versão online é hospedada na Cloudflare. A cópia local só envia suas alterações quando vocês escolhem sincronizar com internet. O serviço pode registrar dados técnicos de acesso para operar e proteger o app.</p></article><article><h2>Mapas e links externos</h2><p>Os mapas já baixados podem ser usados sem conexão. Mapas online, rotas abertas em outros serviços e links de fornecedores podem enviar a esses serviços os endereços consultados e dados habituais de acesso.</p></article><article><h2>Arquivos exportados</h2><p>Cópias em HTML, JSON ou CSV não têm a proteção por PIN do app. Guardem esses arquivos com cuidado, pois podem conter endereços, reservas, notas e gastos.</p></article><article><h2>Troca de aparelho</h2><p>Sincronizem primeiro as alterações pendentes. Ao remover o aplicativo ou limpar os dados do navegador, a cópia e as mudanças que ainda não foram enviadas podem deixar de estar disponíveis.</p></article></div><p class="hint">Bloquear tenta encerrar a sessão online deste aparelho quando a conexão permite. Sem internet, o conteúdo local continua bloqueado, mas não é possível confirmar o encerramento da sessão no servidor.</p>`;
}
function openStay(city) {
  if (!stayCities().includes(city)) return;
  const key = stayDetailsKey(city), details = parseStayDetails(payload.state.settings[key]);
  const basics = STAY_TEXT_FIELDS.filter(field=>['room','occupancy','bathroom','breakfast'].includes(field)), conditions = STAY_TEXT_FIELDS.filter(field=>!basics.includes(field));
  showDialog('Detalhes de '+names[city], `<form id="stay-form"><p class="hint">Anotem apenas o que a reserva confirma. Usem uma linha por item nas listas; deixem dúvidas em “A confirmar”.</p><div class="form-grid">${basics.map(field=>input(field,stayLabels[field],details[field],'maxlength="2000"'+(field==='room'?' data-autofocus':''))).join('')}${STAY_LIST_FIELDS.map(field=>textarea(field,stayListLabels[field]+' · um item por linha',details[field].join('\n'),10000)).join('')}${conditions.map(field=>textarea(field,stayLabels[field],details[field],['notes','sourceNote'].includes(field)?4000:2000)).join('')}</div><p class="hint">Esta edição guarda informações da hospedagem. Ela não altera a reserva no fornecedor nem os valores do orçamento. Evitem registrar documentos, dados de cartão ou senhas nestas notas.</p><div class="dialog-actions"><button type="button" data-close>Cancelar</button><button class="primary">Salvar detalhes neste aparelho</button></div></form>`, () => {
    $('stay-form').onsubmit = event => {
      event.preventDefault(); setDialogError('');
      try {
        const form = event.currentTarget, next = {version:1};
        for (const field of STAY_TEXT_FIELDS) next[field] = formValue(form,field);
        for (const field of STAY_LIST_FIELDS) next[field] = formValue(form,field).split(/\r?\n/).map(value=>value.trim()).filter(Boolean);
        const value = serializeStayDetails(next);
        persist([{bucket:'settings',key,value}],'Atualizou detalhes da hospedagem em '+names[city]);
      } catch (error) { setDialogError(error.message || 'Revisem os detalhes da hospedagem.'); }
    };
  });
}

function renderContent(d) {
  cleanupMap();
  registerTrip(payload.state);
  const s = displayState(payload.state), count = pending(), q = query.toLocaleLowerCase('pt-BR'), match = (...v) => v.join(' ').toLocaleLowerCase('pt-BR').includes(q), content = $('content');
  let html = '';
  if (view === 'days' && d) {
    const hotel = s.places[s.cities[d.city]?.hotelId], notes = parsed(s.settings['dayplan_' + d.id], {}), completed = d.stops.filter(stop => stop.status === 'done').length;
    const stops = d.stops.map((a, index) => ({ a, index, number: a.placeId ? d.stops.slice(0, index + 1).filter(p => p.placeId).length : null })).filter(({ a }) => match(displayStopTitle(a,s.places[a.placeId]), s.places[a.placeId]?.name, a.notes));
    html = `<div class="heading"><span class="eyebrow">${e(date(d.date))} · ${e(names[d.city] || d.city)}</span><h1>${e(d.title)}</h1><p class="day-progress">${d.stops.length ? `${completed} de ${d.stops.length} paradas concluídas` : 'Dia em aberto · organizem no ritmo de vocês'}</p><div class="inline-actions"><button data-view="map">${icon('map')} Ver percurso</button><button data-edit-day="${e(d.id)}">Editar dia</button></div></div>${d.notes ? `<details class="info-disclosure"><summary>Sobre este dia</summary><p>${e(d.notes)}</p></details>` : ''}${hotel ? `<details class="base-card"><summary><span class="eyebrow">HOSPEDAGEM</span><strong>${e(hotel.name)}</strong><span>Endereço, entrada e saída</span></summary><p>${e(hotel.address)}</p><button data-copy="${e(hotel.address)}">Copiar endereço</button><p class="hint">Check-in ${e(s.cities[d.city].checkin)} · check-out ${e(s.cities[d.city].checkout)}</p><button data-view="stays" data-stay-city="${e(d.city)}">O que está incluído</button></details>` : ''}<div class="day-stops">${stops.map(({ a, index, number }) => {
      const place = s.places[a.placeId];
      return `<article class="stop ${a.status === 'done' ? 'completed' : ''}"><div class="stop-heading"><span class="stop-number">${number || '•'}</span><div><div class="stop-meta"><strong>${e(a.time || 'Livre')}</strong>${a.duration ? ` · ${e(a.duration)} min de visita` : ''}${a.status === 'done' ? ' · ✓ Visitado' : a.status === 'reserved' ? ' · Reserva confirmada' : ''}</div><h2>${e(displayStopTitle(a,place))}</h2></div></div>${place ? `<p class="stop-address">${e(place.address)}</p>` : ''}${a.travelMode ? `<p class="arrival-hint">${e(modes[a.travelMode] || a.travelMode)}${a.travelMin ? ' · ' + e(a.travelMin) + (a.travelMax && a.travelMax !== a.travelMin ? '–' + e(a.travelMax) : '') + ' min estimados de trajeto' : ''}</p>` : ''}${a.notes || a.costNote || place?.note ? `<details class="stop-details"><summary>Detalhes e ingresso</summary>${a.notes ? `<p>${e(a.notes)}</p>` : ''}${a.costNote ? `<p>${e(a.costNote)}</p>` : ''}${place?.note ? `<p>${e(place.note)}</p>` : ''}</details>` : ''}<div class="stop-primary-actions"><button data-toggle-stop="${e(a.id)}">${a.status === 'done' ? '✓ Visitado' : 'Marcar visita'}</button>${place ? `<button data-copy="${e(place.address)}">Copiar endereço</button>` : ''}</div><details class="edit-disclosure"><summary>Editar ou reorganizar</summary><div class="inline-actions"><button data-edit-stop="${e(a.id)}">Editar parada</button><button data-move-stop="${index}" data-delta="-1" aria-label="Mover parada para cima" ${index === 0 ? 'disabled' : ''}>↑ Subir</button><button data-move-stop="${index}" data-delta="1" aria-label="Mover parada para baixo" ${index === d.stops.length - 1 ? 'disabled' : ''}>↓ Descer</button></div></details></article>`;
    }).join('') || `<article class="empty-state"><h2>${query ? 'Nenhuma parada encontrada' : 'O dia é de vocês'}</h2><p>${query ? 'Tentem outro nome ou limpem a busca.' : 'Adicionem as ideias que quiserem. Nada planejado ainda para vocês escolherem juntos.'}</p>${query ? '<button id="clear-search">Limpar busca</button>' : ''}</article>`}</div><div class="inline-actions day-bottom-actions"><button id="add-stop">+ Adicionar parada</button><button id="day-expense" class="primary">+ Registrar gasto</button></div>${Object.entries({ backup: 'Plano B', meeting: 'Ponto de encontro', food: 'Pausas para comer', memory: 'Memória do dia' }).filter(([k]) => notes[k]).map(([k, label]) => `<details class="info-disclosure"><summary>${label}</summary><p>${e(notes[k])}</p></details>`).join('')}${d.luggage ? `<details class="info-disclosure"><summary>Como ficam as malas?</summary><p>${e(d.luggage)}</p></details>` : ''}`;
  } else if (view === 'map' && d) {
    html = `<div class="heading"><span class="eyebrow">${e(date(d.date))}</span><h1>O dia em ${e(names[d.city] || d.city)}</h1><p>Toquem nos marcadores para ver os lugares. O percurso segue a ordem das paradas do roteiro.</p></div><section id="offline-map" aria-label="Mapa salvo da cidade"></section><button class="back-link" data-view="days">Ver as paradas do roteiro →</button>`;
  } else if (view === 'more') {
    html = `<div class="heading"><span class="eyebrow">TUDO NO MESMO LUGAR</span><h1>Mais da viagem</h1><p>Reservas, preparativos e os ajustes deste aparelho.</p></div><div class="more-grid">${[['stays','Hospedagens','O que inclui, extras, horários e acesso.'],['bookings','Reservas','Códigos, bilhetes e detalhes guardados.'],['tasks','Preparativos','Pendências e o que levar nas malas.'],['places','Endereços','Todos os lugares e hospedagens da viagem.'],['privacy','Privacidade','PIN, cópias salvas e bloqueio do aparelho.']].map(([v,title,description]) => `<button class="more-card" data-view="${v}"><span><strong>${title}</strong><small>${description}</small></span><span aria-hidden="true">›</span></button>`).join('')}</div><article class="device-settings"><h2>Neste aparelho</h2><div class="controls"><label>Quem está usando?<select id="editor-name"><option value="">Escolham uma pessoa</option>${options({ [people.p1]: people.p1, [people.p2]: people.p2 }, author)}</select></label></div></article><article class="copy-details"><h2>Viagem salva e sincronização</h2><p>Cópia preparada em ${e(new Date(payload.savedAt).toLocaleString('pt-BR'))}.</p><p>${count ? `${count} ${count===1?'alteração espera':'alterações esperam'} para compartilhar. As mudanças continuam salvas mesmo ao bloquear o app.` : 'Sem mudanças locais esperando para compartilhar.'}</p>${count?`<details class="pending-list"><summary>Ver as ${count} ${count===1?'alteração':'alterações'}</summary><ol>${payload.pending.map(i=>`<li><strong>${e(i.summary||'Alteração na viagem')}</strong><small>${e(new Date(i.createdAt).toLocaleString('pt-BR'))}</small></li>`).join('')}</ol></details>`:''}<p class="hint">A sincronização é manual. Conectem-se e usem “Sincronizar” no topo quando quiserem compartilhar. Não limpem os dados do app antes disso.</p><div class="inline-actions"><a href="/?view=offline" class="button">Downloads e mapas offline</a><a href="/" class="button">Abrir versão online</a><button id="lock">Bloquear app</button></div></article>`;
  } else if (view === 'stays') {
    html = renderStays(s,match);
  } else if (view === 'privacy') {
    html = renderPrivacy();
  } else if (view === 'places') {
    const rows = Object.values(s.places).filter(p => match(p.name, p.address, names[p.city]));
    html = '<div class="heading"><h1>Endereços da viagem</h1><p>Hospedagens e lugares definidos para vocês.</p></div>' + (rows.length ? rows.map(p => `<article><span class="eyebrow">${e(names[p.city] || p.city)}</span><h2>${e(p.name)}</h2><p>${e(p.address)}</p><button data-copy="${e(p.address)}">Copiar endereço</button>${p.note ? `<details class="info-disclosure"><summary>Informações do lugar</summary><p>${e(p.note)}</p></details>` : ''}</article>`).join('') : '<article class="empty-state"><h2>Nenhum endereço encontrado</h2><p>Tentem outro nome ou outra cidade.</p><button id="clear-search">Limpar busca</button></article>');
  } else if (view === 'budget') {
    const all = Object.values(s.budget).filter(i => i.enabled && budgetVisible(i)), items = all.filter(i => match(i.label, i.note, names[i.city], categories[i.category]));
    const sum = all.reduce((a, i) => { const p = itemParts(i, s, scenario); return { total: a.total + (p.total || 0), p1: a.p1 + (p.p1 || 0), p2: a.p2 + (p.p2 || 0), unknown: a.unknown + (p.total === null ? 1 : 0) }; }, { total: 0, p1: 0, p2: 0, unknown: 0 });
    const contribution = Math.min(sum.p1, s.settings.partnerContribution || 0);
    const row = i => { const p = itemParts(i, s, scenario), payment = parsed(s.settings['payment_' + i.id], null); return `<article class="budget-item"><small>${e(categories[i.category] || i.category)} · ${i.paid ? 'Pago' : 'Previsto'}${i.date ? ' · ' + e(date(i.date)) : ''}</small><h2>${e(i.label)}</h2><div class="expense"><strong>${p.total === null ? 'A informar' : money(p.total)}</strong><span>${e(people.p1)} ${p.p1 === null ? '—' : money(p.p1)}</span><span>${e(people.p2)} ${p.p2 === null ? '—' : money(p.p2)}</span></div>${payment ? `<p>Adiantado: ${e(people.p1)} ${money(payment.p1)} · ${e(people.p2)} ${money(payment.p2)}.</p>` : ''}${!i.paid && !payment && (!i.rule || i.rule === 'food') && !i.scenarioAmounts ? `<button data-expense-target="${e(i.id)}">Registrar pagamento desta previsão</button>` : ''}</article>`; };
    const cities = [...new Set(items.map(i => i.city))];
    html = `<div class="section-heading"><div><span class="eyebrow">ORÇAMENTO EM EUROS</span><h1>Gastos da viagem</h1></div><button id="new-expense" class="primary">+ Registrar gasto</button></div><div class="totals"><article><span>Total do grupo</span><strong>${money(sum.total)}</strong></article><article><span>${e(people.p1)}</span><strong>${money(Math.max(0, sum.p1 - contribution))}</strong></article><article><span>${e(people.p2)}</span><strong>${money(sum.p2 + contribution)}</strong></article></div><p class="hint">Previsões e gastos desta cópia. ${sum.unknown ? sum.unknown + ' itens ainda sem valor. ' : ''}Os totais incluem o ajuste de contribuição entre vocês.</p><h2 class="budget-section-title">Por cidade e etapa</h2><p class="hint">Abram uma cidade para conferir os itens e registrar pagamentos.</p>${cities.map(city => { const rows = items.filter(i => i.city === city), parts = rows.reduce((a, i) => { const p = itemParts(i, s, scenario); return { total: a.total + (p.total || 0), p1: a.p1 + (p.p1 || 0), p2: a.p2 + (p.p2 || 0) }; }, {total:0,p1:0,p2:0}); return `<details class="budget-city" ${query || city === d?.city ? 'open' : ''}><summary><span><strong>${e(names[city] || city)}</strong><small>${rows.length} ${rows.length === 1 ? 'item' : 'itens'} · ${e(people.p1)} ${money(parts.p1)} · ${e(people.p2)} ${money(parts.p2)}</small></span><b>${money(parts.total)}</b></summary><div>${rows.map(row).join('')}</div></details>`; }).join('') || '<article class="empty-state"><h2>Nenhum gasto encontrado</h2><p>Tentem outro nome ou limpem a busca.</p><button id="clear-search">Limpar busca</button></article>'}<details class="info-disclosure"><summary>Total por tipo de gasto</summary><div class="category-totals">${Object.entries(categories).map(([category,label])=>{const rows=all.filter(i=>i.category===category);return rows.length?`<div><span>${label}</span><strong>${money(rows.reduce((a,i)=>a+(itemParts(i,s,scenario).total||0),0))}</strong></div>`:'';}).join('')}</div></details>`;

  } else if (view === 'bookings') {
    const rows = notebook().filter(i => i.type === 'reservation' && match(i.title, i.note, i.code));
    html = `<div class="section-heading"><h1>Reservas</h1><button id="new-booking">+ Adicionar reserva</button></div>${rows.length ? rows.map(i => `<article><small>${e(i.date)} · ${e(names[i.city])}</small><h2>${e(i.title)}</h2>${i.code ? `<p class="code">${e(i.code)}</p><button data-copy="${e(i.code)}">Copiar código</button>` : ''}<p>${e(i.note)}</p>${i.deadline ? `<small>Prazo / cancelamento: ${e(i.deadline)}</small>` : ''}<div class="inline-actions"><button data-edit-booking="${e(i.id)}">Editar reserva</button></div></article>`).join('') : '<article><h2>Ingressos, hospedagens e transportes</h2><p>Adicionem aqui os códigos e detalhes. Eles ficam neste aparelho e podem ser compartilhados na próxima sincronização.</p></article>'}`;
  } else {
    const tasks = [...Object.entries(s.checklist).map(([key, i]) => ({ ...i, key, owner: '', type: 'task' })), ...notebook().filter(i => i.type === 'packing').map(i => ({ ...i, key: 'notebook_' + i.id }))].filter(i => match(i.title || i.label, i.note, names[i.city]));
    html = `<h1>Preparativos e malas</h1>${tasks.map(i => `<article><small>${i.done ? '✓ Concluído' : 'Pendente'}${i.owner ? ' · ' + e(i.owner === 'both' ? 'Todos' : i.owner === 'p1' ? people.p1 : people.p2) : ''}${i.date ? ' · ' + e(i.date) : ''}</small><h2>${e(i.title || i.label)}</h2><p>${e(i.note)}</p><button data-toggle-task="${e(i.key)}" data-task-type="${e(i.type)}">${i.done ? 'Marcar como pendente' : 'Marcar como concluído'}</button></article>`).join('')}`;
  }
  content.innerHTML = html || '<article class="empty-state"><h2>Nenhum resultado</h2><p>Tentem outro nome ou limpem a busca para ver todos os itens.</p><button id="clear-search">Limpar busca</button></article>';
  bindNavigation(content);
  if ($('clear-search')) $('clear-search').onclick = () => { query = ''; if ($('search')) $('search').value = ''; renderContent(currentDay()); };
  if ($('scenario')) $('scenario').onchange = event => { scenario = event.target.value; dayId = ''; render(); };
  if ($('editor-name')) $('editor-name').onchange = event => { author = event.target.value; try { localStorage.setItem('itinera-editor-name', author); } catch {} if (author && returnAfterAuthor) { const previous = returnAfterAuthor; returnAfterAuthor = null; navigate(previous); flash(`Pronto, ${author}. Agora podem continuar a edição.`); } else flash(author ? `Editando como ${author}.` : 'Escolham uma pessoa antes de editar.'); };
  if ($('lock')) $('lock').onclick = lockSavedTrip;
  if ($('privacy-lock')) $('privacy-lock').onclick = lockSavedTrip;
  if ($('stay-city')) $('stay-city').onchange = event => { stayFocus = event.target.value; renderContent(currentDay()); };
  content.querySelectorAll('[data-edit-stay]').forEach(button => { button.onclick = () => openStay(button.dataset.editStay); });
  content.querySelectorAll('[data-copy]').forEach(button => { button.onclick = async () => { try { await navigator.clipboard.writeText(button.dataset.copy); button.textContent = 'Copiado'; } catch { button.textContent = 'Selecionem o endereço acima para copiar'; } }; });
  content.querySelectorAll('[data-toggle-stop]').forEach(button => { button.onclick = () => { if (!requireAuthor()) return; const value = structuredClone(currentDay()), stop = value.stops.find(i => i.id === button.dataset.toggleStop); if (!stop) return; stop.status = stop.status === 'done' ? 'planned' : 'done'; persist([{ bucket: 'days', key: value.id, value }], 'Atualizou visita: ' + (stop.title || s.places[stop.placeId]?.name || 'parada')); }; });
  content.querySelectorAll('[data-edit-stop]').forEach(button => { button.onclick = () => openStop(button.dataset.editStop); });
  content.querySelectorAll('[data-move-stop]').forEach(button => { button.onclick = () => { if (!requireAuthor()) return; const value = structuredClone(currentDay()), index = Number(button.dataset.moveStop), target = index + Number(button.dataset.delta); if (target < 0 || target >= value.stops.length) return; [value.stops[index], value.stops[target]] = [value.stops[target], value.stops[index]]; persist([{ bucket: 'days', key: value.id, value }], 'Reordenou uma parada do dia'); }; });
  content.querySelectorAll('[data-toggle-task]').forEach(button => { button.onclick = () => { if (!requireAuthor()) return; const key = button.dataset.toggleTask, packing = button.dataset.taskType === 'packing', old = packing ? parsed(payload.state.settings[key], null) : payload.state.checklist[key]; if (!old) return; const value = { ...old, done: !old.done }; persist([{ bucket: packing ? 'settings' : 'checklist', key, value: packing ? JSON.stringify(value) : value }], 'Atualizou preparativo: ' + (old.title || old.label)); }; });
  content.querySelectorAll('[data-edit-day]').forEach(button => { button.onclick = openDayNotes; });
  content.querySelectorAll('[data-expense-target]').forEach(button => { button.onclick = () => openExpense(button.dataset.expenseTarget); });
  content.querySelectorAll('[data-edit-booking]').forEach(button => { button.onclick = () => openBooking(button.dataset.editBooking); });
  if ($('new-expense')) $('new-expense').onclick = () => openExpense();
  if ($('day-expense')) $('day-expense').onclick = () => openExpense();
  if ($('add-stop')) $('add-stop').onclick = () => openStop();
  if ($('new-booking')) $('new-booking').onclick = () => openBooking();
  const mapContainer = $('offline-map');
  if (mapContainer && d) Promise.resolve(renderOfflineMap({ container: mapContainer, state: s, day: d, scenario })).then(cleanup => { if (!mapContainer.isConnected) { if (typeof cleanup === 'function') cleanup(); } else mapCleanup = typeof cleanup === 'function' ? cleanup : null; }).catch(() => { if (mapContainer.isConnected) mapContainer.innerHTML = '<article><h2>Mapa salvo indisponível</h2><p>Os endereços e a sequência das paradas continuam nesta página. Tentem preparar o mapa com internet.</p></article>'; });
  if (syncing || mutating) content.querySelectorAll('button:not([data-copy])').forEach(button => { button.disabled = true; });
}
function cleanupMap() { if (mapCleanup) { mapCleanup(); mapCleanup = null; } }

async function persist(changes, summary) {
  if (syncing || mutating || !requireAuthor()) return false;
  mutating = true;
  try {
    const next = await applyChanges(changes.map(({ bucket, key, value }) => ({ bucket, key, value })), summary.slice(0, 180));
    payload = next; conflict = next.conflict || null; hideDialog(true); render(); flash('Salvo neste aparelho. Sincronizem com internet para compartilhar.'); return true;
  } catch (err) { if (dialogOpen()) setDialogError(err.message); else flash(err.message || 'Não foi possível salvar.'); return false; }
  finally { mutating = false; if (payload && !dialogOpen()) render(); }
}
function showDialog(title, body, bind) {
  if (!requireAuthor()) return;
  focusBeforeDialog = document.activeElement; dialogDirty = false;
  $('dialog-root').innerHTML = `<div class="modal-backdrop"><section class="offline-dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title"><div class="dialog-heading"><div><span class="eyebrow">SALVO NESTE APARELHO</span><h2 id="dialog-title">${e(title)}</h2></div><button type="button" data-close aria-label="Fechar janela">×</button></div>${body}<p id="dialog-error" class="form-error" role="alert"></p></section></div>`;
  document.body.classList.add('dialog-open');
  $('dialog-root').querySelectorAll('[data-close]').forEach(button => { button.onclick = () => hideDialog(); });
  $('dialog-root').querySelector('.modal-backdrop').onmousedown = event => { if (event.target === event.currentTarget) hideDialog(); };
  $('dialog-root').querySelectorAll('input,select,textarea').forEach(el => { el.addEventListener('input', () => { dialogDirty = true; }); });
  bind?.(); requestAnimationFrame(() => { ($('dialog-root').querySelector('[data-autofocus]') || $('dialog-root').querySelector('input,select,textarea,button'))?.focus(); });
}
function hideDialog(force = false) { if (!force && (syncing || mutating)) return; if (!force && dialogDirty && !confirm('Fechar sem salvar este preenchimento?')) return; $('dialog-root').innerHTML = ''; document.body.classList.remove('dialog-open'); dialogDirty = false; if (focusBeforeDialog?.isConnected) focusBeforeDialog.focus(); }
function setDialogError(message) { if ($('dialog-error')) $('dialog-error').textContent = message || 'Confiram os dados.'; }

function openDayNotes() {
  const day = currentDay(), oldPlan = parsed(payload.state.settings['dayplan_' + day.id], {});
  showDialog('Notas e plano B do dia', `<form id="day-form"><div class="form-grid">${input('title', 'Título do dia', day.title, 'maxlength="300" required data-autofocus')}${textarea('notes', 'Observações do dia', day.notes, 20000)}${textarea('luggage', 'Como ficam as malas?', day.luggage, 10000)}${textarea('backup', 'Plano B', oldPlan.backup)}${textarea('meeting', 'Ponto de encontro', oldPlan.meeting)}${textarea('food', 'Pausas para comer', oldPlan.food)}${textarea('memory', 'Memória do dia', oldPlan.memory)}</div><p class="hint">Horários e visitas continuam como vocês organizaram.</p><div class="dialog-actions"><button type="button" data-close>Cancelar</button><button class="primary">Salvar neste aparelho</button></div></form>`, () => {
    $('day-form').onsubmit = event => { event.preventDefault(); const form = event.currentTarget, current = payload.state.days[day.id], plan = Object.fromEntries(['backup', 'food', 'meeting', 'memory'].map(k => [k, formValue(form, k)])); persist([{ bucket: 'days', key: day.id, value: { ...current, title: formValue(form, 'title').trim(), notes: formValue(form, 'notes'), luggage: formValue(form, 'luggage') } }, { bucket: 'settings', key: 'dayplan_' + day.id, value: JSON.stringify(plan) }], 'Atualizou notas e plano B: ' + date(day.date)); };
  });
}
function openStop(id = '') {
  const day = currentDay(), old = day.stops.find(i => i.id === id);
  if (!old && day.stops.length >= 64) { flash('Este dia já tem muitas paradas. Reorganizem antes de adicionar outra.'); return; }
  const stop = old || { id: uid(), placeId: '', title: '', time: 'Livre', duration: 60, kind: 'visit', status: 'planned', notes: '', travelMode: 'walking', costNote: '' };
  const places = { '': 'Sem lugar específico', ...Object.fromEntries(Object.values(displayState(payload.state).places).sort((a, b) => Number(b.city === day.city) - Number(a.city === day.city) || a.name.localeCompare(b.name)).map(p => [p.id, `${names[p.city] || p.city} · ${p.name}`])) };
  showDialog(old ? 'Editar parada' : 'Adicionar parada', `<form id="stop-form"><div class="form-grid">${select('placeId', 'Lugar já cadastrado', places, stop.placeId, 'data-autofocus')}${input('title', 'Título personalizado (opcional)', stop.title || '', 'maxlength="300"')}${input('time', 'Horário local', stop.time, 'maxlength="80"')}${input('duration', 'Duração da visita (min)', stop.duration, 'type="number" min="0" max="1440" required')}${select('status', 'Situação', statuses, stop.status)}${select('travelMode', 'Como chegar', modes, stop.travelMode || 'walking')}${input('travelMin', 'Trajeto: mínimo estimado (min)', stop.travelMin ?? '', 'type="number" min="0" max="1440"')}${input('travelMax', 'Trajeto: máximo estimado (min)', stop.travelMax ?? '', 'type="number" min="0" max="1440"')}${input('costNote', 'Informação do custo', stop.costNote || '', 'maxlength="3000"')}${textarea('notes', 'Ingresso, observações e logística', stop.notes, 12000)}</div><p class="hint">Os horários das outras paradas não mudam sozinhos. Alterar a situação aqui não compra nem confirma um ingresso.</p><div class="dialog-actions"><button type="button" data-close>Cancelar</button><button class="primary">Salvar parada</button></div></form>`, () => {
    $('stop-form').onsubmit = event => { event.preventDefault(); const form = event.currentTarget, current = payload.state.days[day.id], next = { ...stop, placeId: formValue(form, 'placeId'), title: formValue(form, 'title').trim(), time: formValue(form, 'time'), duration: Number(formValue(form, 'duration')), status: formValue(form, 'status'), travelMode: formValue(form, 'travelMode'), costNote: formValue(form, 'costNote'), notes: formValue(form, 'notes') }; for (const field of ['travelMin', 'travelMax']) { const value = formValue(form, field); if (value === '') delete next[field]; else next[field] = Number(value); } if (!next.placeId && !next.title) { setDialogError('Escolham um lugar ou deem um título à parada.'); return; } if (next.travelMin != null && next.travelMax != null && next.travelMax < next.travelMin) { setDialogError('O tempo máximo de trajeto deve ser maior ou igual ao mínimo.'); return; } const value = { ...current, stops: old ? current.stops.map(i => i.id === stop.id ? next : i) : [...current.stops, next] }; persist([{ bucket: 'days', key: day.id, value }], (old ? 'Editou parada: ' : 'Adicionou parada: ') + (next.title || payload.state.places[next.placeId]?.name || 'passeio')); };
  });
}

function openBooking(id = '') {
  const old = notebook().find(i => i.id === id), day = currentDay(), item = old || { id: uid(), type: 'reservation', title: '', city: day?.city || 'general', note: '', owner: 'both', date: day?.date || '', url: '', done: false, priority: 'normal', placeId: '', code: '', deadline: '', quantity: 1, scenarios: ['main'] };
  showDialog(old ? 'Editar reserva' : 'Adicionar reserva', `<form id="booking-form"><div class="form-grid">${input('title', 'Nome da reserva', item.title, 'maxlength="300" required data-autofocus')}${select('city', 'Cidade', names, item.city)}${input('date', 'Data', item.date, 'type="date"')}${input('code', 'Código / localizador', item.code, 'maxlength="300"')}${input('deadline', 'Prazo / cancelamento', item.deadline, 'type="date"')}${textarea('note', 'Detalhes e condições', item.note, 12000)}</div><p class="hint">Este registro guarda os detalhes. Ele não faz uma compra ou reserva no fornecedor.</p><div class="dialog-actions"><button type="button" data-close>Cancelar</button><button class="primary">Salvar reserva</button></div></form>`, () => {
    $('booking-form').onsubmit = event => { event.preventDefault(); const form = event.currentTarget, value = { ...item, title: formValue(form, 'title').trim(), city: formValue(form, 'city'), date: formValue(form, 'date'), code: formValue(form, 'code'), deadline: formValue(form, 'deadline'), note: formValue(form, 'note') }; persist([{ bucket: 'settings', key: 'notebook_' + item.id, value: JSON.stringify(value) }], (old ? 'Editou reserva: ' : 'Adicionou reserva: ') + value.title); };
  });
}

function openExpense(targetId = '') {
  const state = payload.state, day = currentDay(), id = uid();
  const candidates = Object.values(state.budget).filter(i => i.enabled && !i.paid && !state.settings['payment_' + i.id] && (!i.rule || i.rule === 'food') && !i.scenarioAmounts && budgetVisible(i)).sort((a, b) => Number(b.date === day?.date) - Number(a.date === day?.date) || Number(b.city === day?.city) - Number(a.city === day?.city) || a.label.localeCompare(b.label));
  const targets = { '': 'Escolham uma opção', new: 'Despesa nova · ainda não estava prevista', ...Object.fromEntries(candidates.map(i => [i.id, `Substituir: ${names[i.city] || i.city} · ${i.label}`])) };
  let preview = null;
  showDialog('Registrar gasto pago', `<form id="expense-form"><div class="form-grid">${select('targetId', 'Esse gasto já estava no orçamento?', targets, targetId, 'required data-autofocus')}${input('amount', 'Total pago pelos dois (€)', '', 'inputmode="decimal" required placeholder="0,00"')}${input('label', 'Nome do gasto', '', 'maxlength="300" required')}${select('city', 'Cidade / etapa', names, day?.city || 'general')}${input('date', 'Data do gasto', day?.date || '', 'type="date" required')}${select('category', 'Categoria', categories, 'food')}${select('payer', 'Quem adiantou o dinheiro?', { p1: people.p1, p2: people.p2, both: 'Os dois' }, author === people.p2 ? 'p2' : 'p1')}${input('p1Paid', 'Se os dois pagaram: ' + people.p1 + ' adiantou (€)', '', 'inputmode="decimal" placeholder="0,00"')}${input('share', 'Parte de ' + people.p1 + ' (%)', 50, 'type="number" min="0" max="100" step="0.1" required')}${textarea('note', 'Observação (opcional)', '', 3000)}</div><p class="hint">Quem pagou e quem deve arcar com o gasto são informações diferentes. ${e(people.p2)} fica com o restante da divisão.</p><button class="primary" type="submit">Conferir gasto e divisão</button><section id="expense-preview" class="expense-preview" hidden></section><div class="dialog-actions"><button type="button" data-close>Cancelar</button></div></form>`, () => {
    const form = $('expense-form');
    const clearPreview = () => { preview = null; $('expense-preview').hidden = true; $('expense-preview').innerHTML = ''; };
    const choose = () => {
      const target = formValue(form, 'targetId'), old = target && target !== 'new' ? state.budget[target] : null;
      for (const field of ['city', 'category']) form.elements.namedItem(field).disabled = Boolean(old);
      form.elements.namedItem('date').disabled = Boolean(old?.date);
      if (old) { const total = itemParts(old, state, scenario).total; for (const [key, value] of Object.entries({ label: old.label, city: old.city, category: old.category, date: old.date || day?.date || '', share: round(old.share * 100), note: old.note || '', amount: total == null ? '' : total, p1Paid: total == null ? '' : round(total / 2) })) form.elements.namedItem(key).value = value; }
      clearPreview();
    };
    form.elements.namedItem('targetId').onchange = choose;
    form.addEventListener('input', event => { if (!event.target.closest('#expense-preview')) clearPreview(); });
    if (targetId) choose();
    form.onsubmit = event => {
      event.preventDefault(); setDialogError('');
      try {
        const data = { id, targetId: formValue(form, 'targetId'), label: formValue(form, 'label'), amount: decimal(formValue(form, 'amount')), share: Number(formValue(form, 'share')) / 100, payer: formValue(form, 'payer'), p1Paid: decimal(formValue(form, 'p1Paid')), city: formValue(form, 'city'), category: formValue(form, 'category'), date: formValue(form, 'date'), note: formValue(form, 'note') };
        if (data.payer === 'both' && !formValue(form, 'p1Paid').trim()) throw Error('Informem quanto ' + people.p1 + ' adiantou. ' + people.p2 + ' completa o restante.');
        preview = prepareOfflineExpense(payload.state, scenario, data);
        const replaced = data.targetId !== 'new';
        $('expense-preview').hidden = false;
        $('expense-preview').innerHTML = `<h3>${replaced ? 'Substituir a previsão inteira' : 'Adicionar uma despesa nova'}</h3><p class="expense-change">${replaced ? (preview.previous == null ? 'A informar' : money(preview.previous)) : 'Novo gasto'} → <strong>${money(preview.item.amount)}</strong></p><p>Divisão: ${e(people.p1)} ${money(preview.p1)} · ${e(people.p2)} ${money(preview.p2)}.</p><p>Adiantado: ${e(people.p1)} ${money(preview.payment.p1)} · ${e(people.p2)} ${money(preview.payment.p2)}.</p><p>${replaced ? 'O total inteiro deste item será substituído. Uma previsão diária de alimentação representa o dia todo. As datas, cidade e categoria da previsão serão preservadas.' : 'Confiram se este valor já não está incluído em uma provisão de alimentação, transporte ou outro gasto.'}</p><label class="checkbox-label"><input id="expense-reviewed" type="checkbox">Conferi os valores e que o gasto não será contado duas vezes.</label><button id="expense-confirm" class="primary" type="button">Salvar gasto e pagamento neste aparelho</button>`;
        $('expense-confirm').onclick = () => { if (!preview || !$('expense-reviewed').checked) { setDialogError('Confiram o resumo e marquem a confirmação antes de salvar.'); return; } persist(preview.changes, 'Registrou gasto e pagamento: ' + preview.item.label); };
        $('expense-preview').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      } catch (err) { clearPreview(); setDialogError(err.message); }
    };
  });
}

async function synchronize(interactive = false) {
  if (!payload || syncing || mutating || dialogOpen() || !requireAuthor()) return;
  syncing = true; syncMessage = 'Conferindo a conexão e as mudanças…'; render();
  try { await handleSync(await syncPending({ author }), interactive); }
  catch (err) { syncMessage = err.message || 'A sincronização não terminou. As mudanças continuam neste aparelho.'; }
  finally { syncing = false; if (payload) render(); }
}
async function handleSync(result, interactive) {
  if (result.snapshot) payload = result.snapshot;
  if (result.status === 'synced') { conflict = null; syncMessage = result.syncedCount ? 'Mudanças compartilhadas e cópia atualizada.' : 'A cópia está atualizada com a viagem online.'; if (interactive) flash(syncMessage); }
  else if (result.status === 'authRequired') { syncMessage = 'Confirmem o PIN com internet para compartilhar as mudanças.'; if (interactive) setTimeout(openSyncLogin, 0); }
  else if (result.status === 'conflict') { conflict = result.conflict; syncMessage = 'Há duas versões de um item. Revisem antes de compartilhar.'; if (interactive) setTimeout(openConflict, 0); }
  else if (result.status === 'offline') syncMessage = 'Sem conexão com o servidor. As mudanças continuam guardadas neste aparelho.';
  else syncMessage = result.error || 'Não foi possível sincronizar. As mudanças continuam guardadas para tentar de novo.';
}
function openSyncLogin() {
  showDialog('Confirmar acesso para sincronizar', `<p>As mudanças estão salvas. Confirmem o PIN habitual para compartilhá-las com o outro aparelho.</p><form id="sync-login">${input('pin', 'PIN de acesso', '', 'type="password" inputmode="numeric" pattern="[0-9]{4}" minlength="4" maxlength="4" required autocomplete="off" data-autofocus')}<div class="dialog-actions"><button type="button" data-close>Depois</button><button class="primary">Confirmar e sincronizar</button></div></form>`, () => {
    $('sync-login').onsubmit = async event => { event.preventDefault(); if (syncing) return; const form = event.currentTarget, pin = formValue(form, 'pin'); form.elements.namedItem('pin').value = ''; const button = form.querySelector('button.primary'); button.disabled = true;
      try { const response = await fetch('/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pin }) }), data = await response.json(); if (!response.ok) throw Error(data.error || 'Não foi possível confirmar o acesso.'); dialogDirty = false; hideDialog(true); await synchronize(true); }
      catch (err) { setDialogError(err.message || 'Confiram a conexão.'); button.disabled = false; }
    };
  });
}
function describeChange(change, value) {
  if (value == null) return 'Item removido';
  if (change.bucket === 'settings' && change.key.startsWith('stayDetails_')) {
    const details = parseStayDetails(value), parts = [];
    for (const field of STAY_TEXT_FIELDS) if (details[field]) parts.push(`${stayLabels[field]}: ${details[field]}`);
    for (const field of STAY_LIST_FIELDS) if (details[field].length) parts.push(`${stayListLabels[field]}:\n${details[field].map(item => '• ' + item).join('\n')}`);
    return parts.join('\n\n') || 'Sem detalhes preenchidos nesta versão da hospedagem.';
  }
  if (change.bucket === 'budget') return `${value.label || 'Despesa'}\nTotal: ${value.amount == null ? 'A informar' : money(value.amount * (value.quantity || 1))}\nParte de ${people.p1}: ${round((value.share ?? .5) * 100)}%\n${value.paid ? 'Pago' : 'Previsto'}${value.note ? '\n' + value.note : ''}`;
  if (change.bucket === 'days') { const base = change.baseValue || {}, parts = []; for (const [key, label] of [['title', 'Título'], ['notes', 'Notas'], ['luggage', 'Malas']]) if (value[key] !== base[key]) parts.push(`${label}: ${value[key] || 'Em branco'}`); for (const stop of value.stops || []) { const old = base.stops?.find(i => i.id === stop.id); if (JSON.stringify(stop) !== JSON.stringify(old)) parts.push(`${stop.title || payload.state.places[stop.placeId]?.name || 'Parada'} · ${stop.time || 'Livre'} · ${statuses[stop.status] || stop.status}${stop.notes ? '\n' + stop.notes : ''}`); } if (JSON.stringify((value.stops || []).map(i => i.id)) !== JSON.stringify((base.stops || []).map(i => i.id))) parts.push('Sequência: ' + (value.stops || []).map(i => i.title || payload.state.places[i.placeId]?.name || 'Tempo livre').join(' → ')); return parts.join('\n\n') || 'Sem diferenças em relação à cópia de origem.'; }
  if (change.bucket === 'settings') { const details = parsed(value, null); if (change.key.startsWith('payment_') && details) return `Adiantado por ${people.p1}: ${money(details.p1)}\nAdiantado por ${people.p2}: ${money(details.p2)}${details.note ? '\n' + details.note : ''}`; if (details) return Object.entries(details).filter(([key, v]) => ['title', 'note', 'code', 'date', 'deadline', 'backup', 'food', 'meeting', 'memory', 'done'].includes(key) && v !== '').map(([key, v]) => `${({ title: 'Título', note: 'Observação', code: 'Código', date: 'Data', deadline: 'Prazo', backup: 'Plano B', food: 'Alimentação', meeting: 'Encontro', memory: 'Memória', done: 'Concluído' })[key]}: ${typeof v === 'boolean' ? v ? 'Sim' : 'Não' : v}`).join('\n') || 'Detalhes do registro'; }
  if (typeof value === 'object') return `${value.label || value.title || value.name || 'Registro'}${typeof value.done === 'boolean' ? '\n' + (value.done ? 'Concluído' : 'Pendente') : ''}${value.note ? '\n' + value.note : ''}`;
  return String(value);
}
function openConflict() {
  if (!conflict || syncing || mutating) return;
  const current = conflict;
  showDialog('Qual versão vocês querem manter?', `<p>Outra pessoa editou o mesmo item. Confiram as duas versões. Um gasto e seu pagamento são tratados juntos.</p><div class="conflict-versions">${current.changes.map(change => `<article><h3>${e(({ days: 'Dia do roteiro', budget: 'Despesa', checklist: 'Preparativo', settings: change.key.startsWith('payment_') ? 'Pagamento' : 'Notas e detalhes' })[change.bucket] || 'Item da viagem')}</h3><div><section><strong>Neste aparelho</strong><p>${e(describeChange(change, change.localValue))}</p></section><section><strong>Na viagem compartilhada</strong><p>${e(describeChange(change, change.remoteValue))}</p></section></div></article>`).join('')}</div><p class="hint">${current.dependentCount ? `Há ${current.dependentCount} alteração(ões) posterior(es) que dependem desta versão local. Usar a versão compartilhada também descarta essas alterações locais dependentes.` : 'As outras alterações não relacionadas continuam guardadas.'}</p><div class="conflict-choice"><button id="keep-local" class="primary">Manter as alterações deste aparelho</button><button id="use-remote">Usar a versão compartilhada</button><button type="button" data-close>Decidir depois</button></div>`, () => {
    const resolve = async strategy => {
      if (strategy === 'useRemote' && !confirm('Descartar esta alteração local' + (current.dependentCount ? ' e as alterações locais que dependem dela' : '') + ' e usar a versão compartilhada?')) return;
      if (syncing) return; syncing = true; $('keep-local').disabled = true; $('use-remote').disabled = true;
      try { const result = await resolveConflict({ strategy, author, id: current.id }); hideDialog(true); await handleSync(result, false); }
      catch (err) { setDialogError(err.message || 'Não foi possível concluir.'); }
      finally { syncing = false; if ($('keep-local')) $('keep-local').disabled = false; if ($('use-remote')) $('use-remote').disabled = false; if (payload) render(); }
    };
    $('keep-local').onclick = () => resolve('keepLocal'); $('use-remote').onclick = () => resolve('useRemote');
  });
}

function themeLabel() { $('theme').textContent = document.documentElement.dataset.theme === 'dark' ? 'Modo claro' : 'Modo escuro'; }
function theme() { try { document.documentElement.dataset.theme = localStorage.getItem('itinera-theme') || 'light'; } catch { document.documentElement.dataset.theme = 'light'; } themeLabel(); }
theme(); $('theme').onclick = () => { const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; try { localStorage.setItem('itinera-theme', next); } catch {} document.documentElement.dataset.theme = next; themeLabel(); };
document.addEventListener('keydown', event => {
  if (!dialogOpen()) return;
  if (event.key === 'Escape') { event.preventDefault(); hideDialog(); }
  if (event.key === 'Tab') { const items = [...$('dialog-root').querySelectorAll('button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href]')].filter(el => el.getClientRects().length), first = items[0], last = items.at(-1); if (!first) return; if (event.shiftKey && (document.activeElement === first || !$('dialog-root').contains(document.activeElement))) { event.preventDefault(); last.focus(); } else if (!event.shiftKey && (document.activeElement === last || !$('dialog-root').contains(document.activeElement))) { event.preventDefault(); first.focus(); } }
});
window.addEventListener('online', () => { if (!payload) return; if (pending()) syncMessage = 'A conexão voltou. Sincronizem quando quiserem compartilhar as mudanças.'; if (!dialogOpen()) render(); });
window.addEventListener('offline', () => { if (payload && !dialogOpen()) render(); });
status().then(value => { if (!$('saved')) return; $('saved').textContent = value ? `Cópia preparada em ${new Date(value.savedAt).toLocaleString('pt-BR')}${value.pendingCount ? ` · ${value.pendingCount} alteração(ões) guardada(s) neste aparelho` : ''}` : 'Este aparelho ainda não tem uma cópia. Com internet, abram “Mais → App sem internet” e preparem a viagem.'; }).catch(() => { if ($('saved')) $('saved').textContent = 'O navegador não permitiu ler o armazenamento local.'; });
$('unlock').onsubmit = async event => {
  event.preventDefault(); const button = $('unlock-button'); button.disabled = true; $('error').textContent = '';
  try {
    payload = await unlock($('pin').value); $('pin').value = ''; unlockDevice(); registerTrip(payload.state);
    let savedScenario = 'main', savedAuthor = '', savedDay = '', savedView = 'days'; try { savedScenario = localStorage.getItem('itinera-scenario') || savedScenario; savedAuthor = localStorage.getItem('itinera-editor-name') || ''; savedDay = localStorage.getItem('itinera-offline-day') || localStorage.getItem('itinera-last-day') || ''; savedView = localStorage.getItem('itinera-offline-view') || 'days'; } catch {}
    scenario = scenarioSelection(new URLSearchParams(location.search).get('scenario') || savedScenario);
    dayId = new URLSearchParams(location.search).get('day') || savedDay;
    view = Object.hasOwn(sections, savedView) ? savedView : 'days'; if (dayId && !days().some(day=>day.id===dayId)) dayId = days().find(day=>day.date===dayId.split(':').at(-1))?.id || ''; if (!new URLSearchParams(location.search).get('day')) { const today = new Intl.DateTimeFormat('en-CA', { timeZone: tripZone(), year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()), todayDay = days().find(day => day.date === today); if (todayDay) dayId = todayDay.id; }
    author = [people.p1, people.p2].includes(savedAuthor) ? savedAuthor : ''; conflict = payload.conflict || null; render();
  } catch (err) { $('error').textContent = err.message || 'Não foi possível abrir esta cópia.'; button.disabled = false; }
};
