export type SavedMap = { id: string; name: string; sizeBytes: number; updatedAt?: string; downloaded: boolean };
export type OfflineRoute = { coords: [number, number][]; distance: number; duration: number; streets: string[] };
export type OfflineMapClient = { list: () => Promise<SavedMap[]>; download: (id: string) => Promise<unknown>; remove: (id: string) => Promise<unknown>; route?: (city: string, from: [number | null, number | null], to: [number | null, number | null]) => Promise<OfflineRoute | null> };
let pending: Promise<OfflineMapClient> | null = null;
let attempt = 0;

function api(): OfflineMapClient | null {
  const value = (window as Window & { ItineraOfflineMap?: unknown }).ItineraOfflineMap;
  if (!value || typeof value !== 'object') return null;
  const client = value as Partial<OfflineMapClient>;
  return typeof client.list === 'function' && typeof client.download === 'function' && typeof client.remove === 'function' ? client as OfflineMapClient : null;
}
export function validateSavedMaps(value: unknown): SavedMap[] {
  if (!Array.isArray(value) || value.length > 32) throw Error('Não foi possível conferir a lista de mapas.');
  const ids = new Set<string>();
  return value.map(item => {
    if (!item || typeof item !== 'object') throw Error('A lista de mapas está incompleta.');
    const row = item as Partial<SavedMap>;
    if (typeof row.id !== 'string' || !/^[a-z_]{1,40}$/.test(row.id) || ids.has(row.id) || typeof row.name !== 'string' || row.name.length > 200 || typeof row.sizeBytes !== 'number' || !Number.isSafeInteger(row.sizeBytes) || row.sizeBytes <= 0 || row.sizeBytes > 25 * 1048576 || typeof row.downloaded !== 'boolean') throw Error('A lista de mapas está incompleta.');
    ids.add(row.id);
    return { id: row.id, name: row.name, sizeBytes: row.sizeBytes, downloaded: row.downloaded, updatedAt: typeof row.updatedAt === 'string' ? row.updatedAt : undefined };
  });
}
export function offlineMapClient(): Promise<OfflineMapClient> {
  const loaded = api();
  if (loaded) return Promise.resolve(loaded);
  if (pending) return pending;
  pending = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.type = 'module';
    script.src = `/offline-map.js${attempt ? `?retry=${attempt}` : ''}`;
    script.dataset.itineraOfflineMap = '1';
    const timer = setTimeout(() => fail(), 20000);
    function fail() {
      clearTimeout(timer); script.remove(); pending = null; attempt++;
      reject(Error('Não foi possível abrir os mapas salvos. Confiram a conexão ou preparem novamente o app offline.'));
    }
    script.onload = () => { clearTimeout(timer); const client = api(); if (client) resolve(client); else fail(); };
    script.onerror = fail;
    document.head.appendChild(script);
  });
  return pending;
}
