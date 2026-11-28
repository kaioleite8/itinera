// Malas e regras de bagagem (settings.luggageProfile) e cidades de chegada (settings.arrivalHubs).
// Funções puras: a interface usa estas contas e o teste scripts/verify-luggage-fit.mjs também.

export type Dims = [number | null, number | null, number | null];
export type Bag = { id: string; name: string; dims: Dims; weightKg: number | null; note?: string; main?: boolean };
export type Airline = {
  id: string; name: string; legs?: string; personal?: Dims | null; cabin?: Dims | null; cabinKg?: number | null;
  cabinIncluded?: boolean; cabinHow?: string; checked?: string; gateFee?: string; notes?: string; source?: string;
};
export type LuggageProfile = { version?: number; updatedAt?: string; bags: Bag[]; airlines: Airline[] };

export type Flight = { attempt?: string; from?: string; date: string; dep: string; arr: string; airline: string; price?: string; mainCabin?: boolean; note?: string };
export type OnwardOption = {
  id: string; mode: 'bus' | 'train'; title: string; recommended?: boolean; steps: string[]; duration?: string; price?: string;
  frequency?: string; lastDeparture?: string; buy?: string; notes?: string;
};
export type Hub = { id: string; city: string; airport: string; color: string; summary?: string; flights: Flight[]; onward: OnwardOption[] };
export type ChosenFlight = { hubId: string; attempt?: string; date: string; dep: string; arr: string; airline: string };
export type ArrivalHubs = {
  version?: number; updatedAt?: string; responsible?: string; chosenHub: string | null; chosenFlight: ChosenFlight | null; status?: string;
  destination?: { name?: string; address?: string; note?: string }; hubs: Hub[];
};

/** Nome de cada lado depois de ordenar do maior para o menor. */
export const SIDE_NAMES = ['altura', 'largura', 'profundidade'] as const;

export type Overflow = { side: string; bag: number; limit: number; by: number };
export type FitResult = { status: 'fits' } | { status: 'no'; over: Overflow[] } | { status: 'missing' };

const known = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;

/**
 * Compara as medidas da mala com um limite, as duas ordenadas da maior para a menor,
 * para não depender de como a mala foi medida (em pé ou deitada).
 * Medida nula na mala ou no limite: "missing" (falta medir).
 */
export function fitDims(bag: readonly (number | null | undefined)[] | null | undefined, limit: readonly (number | null | undefined)[] | null | undefined): FitResult {
  if (!bag || !limit || bag.length !== 3 || limit.length !== 3 || !bag.every(known) || !limit.every(known)) return { status: 'missing' };
  const b = [...bag as number[]].sort((x, y) => y - x), l = [...limit as number[]].sort((x, y) => y - x);
  const over: Overflow[] = [];
  b.forEach((v, i) => { if (v > l[i]) over.push({ side: SIDE_NAMES[i], bag: v, limit: l[i], by: Math.round((v - l[i]) * 10) / 10 }); });
  return over.length ? { status: 'no', over } : { status: 'fits' };
}

export type BagVerdict = { kind: 'personal' | 'fits' | 'no' | 'missing'; label: string; detail: string };

const fmt = (n: number) => String(n).replace('.', ',');
export const overflowText = (o: Overflow) => `${o.side} ${fmt(o.bag)} > ${fmt(o.limit)} (passa ${fmt(o.by)} cm)`;
export const dimsText = (d?: Dims | null) => !d ? 'a medir' : d.map(v => known(v) ? fmt(v) : '?').join(' × ');

/** Selo de uma mala numa companhia: item pessoal, cabe na cabine, não cabe ou falta medir. */
export function bagVerdict(bag: Bag, airline: Airline): BagVerdict {
  const heavy = known(bag.weightKg) && known(airline.cabinKg) && bag.weightKg > airline.cabinKg;
  const weightNote = heavy ? `peso ${fmt(bag.weightKg!)} > ${fmt(airline.cabinKg!)} kg` : '';
  const personal = fitDims(bag.dims, airline.personal);
  if (personal.status === 'fits') return { kind: 'personal', label: 'Só como item pessoal', detail: 'Cabe no limite do item pessoal, que é grátis.' };
  const cabin = fitDims(bag.dims, airline.cabin);
  if (cabin.status === 'missing') return { kind: 'missing', label: 'Falta medir', detail: known(airline.cabin?.[0]) ? 'Medir todos os lados da mala, com rodas e alças.' : 'Falta a medida da companhia.' };
  if (cabin.status === 'no') return { kind: 'no', label: 'Não cabe', detail: [...cabin.over.map(overflowText), weightNote].filter(Boolean).join('; ') };
  if (heavy) return { kind: 'no', label: 'Não cabe', detail: weightNote };
  return { kind: 'fits', label: 'Cabe', detail: 'Cabe na bagagem de cabine.' };
}

/** Companhia do perfil de malas pelo nome usado no voo (sem diferenciar maiúsculas e espaços). */
export function findAirline(profile: LuggageProfile | null, name: string) {
  const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
  const n = norm(name);
  return profile?.airlines.find(a => norm(a.name) === n || norm(a.id) === n) || null;
}

/** A mala principal: a marcada com `main`, senão a primeira da lista. */
export function mainBag(profile: LuggageProfile | null) {
  return profile?.bags.find(b => b.main) || profile?.bags[0] || null;
}

/** A mala principal vai na cabine desse voo? Calculado pela seção Malas; `mainCabin` só quando não dá para calcular. */
export function mainBagCabinOk(profile: LuggageProfile | null, flight: Flight): boolean | null {
  const bag = mainBag(profile), airline = findAirline(profile, flight.airline);
  if (bag && airline) { const v = bagVerdict(bag, airline).kind; if (v !== 'missing') return v === 'fits' || v === 'personal'; }
  return typeof flight.mainCabin === 'boolean' ? flight.mainCabin : null;
}

export const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Menor duração de uma faixa como "3h05–3h55", "~1h45–2h", "~2h" ou "45 min". Em minutos, ou null. */
export function minDuration(text?: string): number | null {
  if (!text) return null;
  const m = text.match(/(\d{1,2})\s*h\s*(\d{1,2})?|(\d{1,3})\s*min/i);
  if (!m) return null;
  return m[3] ? Number(m[3]) : Number(m[1]) * 60 + Number(m[2] || 0);
}

/** Horário estimado no destino: chegada do voo + 30 min de desembarque + menor duração da opção. */
export function estimateHome(arr: string, duration?: string): { time: string; nextDay: boolean } | null {
  if (!HHMM.test(arr)) return null;
  const d = minDuration(duration);
  if (d === null) return null;
  const [h, m] = arr.split(':').map(Number), total = h * 60 + m + 30 + d;
  const t = total % 1440;
  return { time: String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0'), nextDay: total >= 1440 };
}

/** Lê o JSON gravado em settings; volta null se estiver vazio ou inválido. */
export function readJson<T>(raw: unknown, check: (v: any) => boolean): T | null {
  if (typeof raw !== 'string' || !raw) return null;
  try { const v = JSON.parse(raw); return check(v) ? v as T : null; } catch { return null; }
}
export const isLuggageProfile = (v: any) => !!v && Array.isArray(v.bags) && Array.isArray(v.airlines);
export const isArrivalHubs = (v: any) => !!v && Array.isArray(v.hubs);
