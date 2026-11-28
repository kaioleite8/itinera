// Generic hotel-detail format only. Reservation facts belong in protected trip
// settings, never in this module or in a public seed file.
export const STAY_TEXT_FIELDS = ['room','occupancy','bathroom','breakfast','payment','cancellation','luggage','access','sourceNote','notes'];
export const STAY_LIST_FIELDS = ['included','notIncluded','paidExtras','toConfirm'];
const validCity = city => typeof city === 'string' && /^[a-z0-9_-]{1,40}$/.test(city) && !['__proto__','constructor','prototype'].includes(city);
const own = (value,key) => Object.hasOwn(value,key) ? value[key] : undefined;
const textLimit = key => ['notes','sourceNote'].includes(key) ? 4000 : 2000;
const clean = (value,max) => typeof value === 'string' ? value.replace(/\u0000/g,'').trim().slice(0,max) : '';

export function stayDetailsKey(city) {
  if (!validCity(city)) throw Error('Hospedagem não encontrada.');
  return 'stayDetails_' + city;
}

export function emptyStayDetails() {
  const result = {version:1};
  for (const key of STAY_TEXT_FIELDS) result[key] = '';
  for (const key of STAY_LIST_FIELDS) result[key] = [];
  return result;
}

export function parseStayDetails(raw) {
  const result = emptyStayDetails();
  let value = raw;
  try { if (typeof raw === 'string') value = JSON.parse(raw); } catch { return result; }
  if (!value || typeof value !== 'object' || Array.isArray(value) || own(value,'version') !== 1) return result;
  for (const key of STAY_TEXT_FIELDS) result[key] = clean(own(value,key),textLimit(key));
  for (const key of STAY_LIST_FIELDS) {
    const rows = own(value,key);
    if (Array.isArray(rows)) result[key] = rows.filter(row=>typeof row==='string').map(row=>clean(row,500)).filter(Boolean).slice(0,20);
  }
  return result;
}

export function serializeStayDetails(value) {
  if (!value || typeof value !== 'object' || value.version !== 1) throw Error('Revisem os detalhes antes de salvar.');
  for (const key of STAY_TEXT_FIELDS) {
    if (typeof value[key] !== 'string' || value[key].length > textLimit(key)) throw Error('O campo está muito longo. Reduzam o texto antes de salvar.');
  }
  for (const key of STAY_LIST_FIELDS) {
    if (!Array.isArray(value[key]) || value[key].some(row=>typeof row!=='string'||row.length>500) || value[key].filter(row=>row.trim()).length>20) throw Error('Usem até 20 itens por grupo, com até 500 caracteres por item.');
  }
  const json = JSON.stringify(parseStayDetails(value));
  if (json.length > 22000) throw Error('Há muitos detalhes nesta hospedagem. Reduzam o texto antes de salvar.');
  return json;
}
