import{normalizeSharedDays}from'../../../lib/shared-itinerary';
import{authenticated,denied}from'../../../lib/trip-auth';
import{sameOriginMutation}from'../../../lib/request-security';
import { env } from "cloudflare:workers";
import { z } from "zod";
import { seed } from "../../../lib/seed-data";

export const dynamic = "force-dynamic";
const buckets = ["places", "days", "cities", "budget", "settings", "checklist", "cityNotes"] as const;
type Bucket = (typeof buckets)[number];
type RecordValue = Record<string, unknown>;
const forbidden = new Set(["__proto__", "constructor", "prototype"]);
const owns = (object: object, key: string) => Object.prototype.hasOwnProperty.call(object, key);
const record = (value: unknown): value is RecordValue => value !== null && typeof value === "object" && !Array.isArray(value);
const keyOK = (value: unknown): value is string => typeof value === "string" && /^[a-zA-Z0-9:_-]{1,100}$/.test(value) && !forbidden.has(value);
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
class Invalid extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}
function requireValid(test: unknown, message = "Verifique os campos, horários, datas e valores desta alteração."): asserts test {
  if (!test) throw new Invalid(message);
}
// Applies to metadata and baseValue too, before object-key assignment.
function safeJSON(value: unknown, depth = 0, count = { nodes: 0 }): void {
  requireValid(depth <= 14 && ++count.nodes <= 12000, "O conteúdo tem estrutura muito grande.");
  if (value === null || typeof value === "boolean") return;
  if (typeof value === "number") { requireValid(Number.isFinite(value)); return; }
  if (typeof value === "string") { requireValid(value.length <= 24000, "O texto é muito longo."); return; }
  if (Array.isArray(value)) {
    requireValid(value.length <= 2000, "A lista é muito longa.");
    value.forEach((item) => safeJSON(item, depth + 1, count)); return;
  }
  requireValid(record(value));
  requireValid(Object.keys(value).length <= 2000, "Há campos demais neste conteúdo.");
  for (const [key, item] of Object.entries(value)) {
    requireValid(!forbidden.has(key) && key.length <= 120, "O conteúdo contém uma chave inválida.");
    if (["source", "url", "href"].includes(key) && typeof item === "string") {
      requireValid(!/^(javascript|vbscript|data):/i.test(item.replace(/[\u0000-\u0020]/g, "")), "O endereço informado é inválido.");
    }
    safeJSON(item, depth + 1, count);
  }
}
const str = (max: number) => z.string().max(max);
const required = (max: number) => str(max).refine((value) => value.trim().length > 0);
const num = (min: number, max: number) => z.number().finite().min(min).max(max);
const id = str(100).refine(keyOK);
const scenario = z.enum(["main"]);
const isoDate = str(10).regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
});
const optionalDate = z.union([isoDate, z.literal("")]).optional();
const stop = z.object({
  id, placeId: z.union([id, z.literal("")]), title: str(300).optional(),
  time: str(80),
  duration: num(0, 1440), kind: required(80), status: required(100), notes: str(12000),
  fixed: z.boolean().optional(), timeLocked:z.boolean().optional(), travelMode: str(80).optional(),
  travelMin: num(0, 1440).nullable().optional(), travelMax: num(0, 1440).nullable().optional(), costNote: str(3000).optional(),
}).passthrough().refine((value) => value.travelMin == null || value.travelMax == null || value.travelMin <= value.travelMax);
const stayDetailsSchema=z.object({
  version:z.literal(1),
  room:str(2000),occupancy:str(2000),bathroom:str(2000),breakfast:str(2000),
  payment:str(2000),cancellation:str(2000),luggage:str(2000),access:str(2000),
  sourceNote:str(4000),notes:str(4000),
  included:z.array(str(500)).max(20),notIncluded:z.array(str(500)).max(20),
  paidExtras:z.array(str(500)).max(20),toConfirm:z.array(str(500)).max(20),
}).strict();
const entities: Record<Exclude<Bucket, "settings" | "cityNotes">, z.ZodTypeAny> = {
  places: z.object({ id, city: required(100), name: required(200), address: required(1000),
    lat: num(-90, 90).nullable(), lng: num(-180, 180).nullable(),
    accuracy: str(3000).optional(), source: str(3000).optional(), note: str(20000).optional(), category: str(100).optional(),
  }).passthrough().refine((value) => (value.lat === null) === (value.lng === null)),
  days: z.object({ id, date: isoDate, city: required(100), title: required(300), notes: str(20000), luggage: str(10000),
    stops: z.array(stop).max(64).refine((values) => new Set(values.map((value) => value.id)).size === values.length),
    scenario: z.union([scenario, z.literal("")]).optional(),
  }).passthrough(),
  cities: z.object({ id, name: required(200), country: required(200), hotelId: str(100),
    arrival: str(300), departure: str(300), checkin: str(300), checkout: str(300), notes: str(20000), status: str(100),
  }).passthrough(),
  budget: z.object({ id, label: required(300), city: required(100), category: required(100),
    amount: num(0, 1000000000).nullable(), currency: z.enum(["EUR", "BRL"]), quantity: num(0, 10000), share: num(0, 1),
    paid: z.boolean(), enabled: z.boolean(), note: str(20000), source: str(3000).optional(), rule: str(100).optional(),
    date: optionalDate, endDate: optionalDate, scenario: z.union([scenario, z.literal("")]).optional(),
    scenarios: z.array(scenario).max(3).optional(), scenarioAmounts: z.record(scenario, num(0, 1000000000)).optional(),
  }).passthrough(),
  checklist: z.object({ id, label: required(500), done: z.boolean(), city: str(100), date: optionalDate, note: str(12000).optional() }).passthrough(),
};
function entity(bucket: Bucket, key: string, value: unknown): void {
  safeJSON(value);
  if (value === null) return; // Explicit deletion of this entity, never the whole bucket.
  if (bucket === "cityNotes") { requireValid(typeof value === "string" && value.length <= 20000); return; }
  if (bucket === "settings") {
    if(key.startsWith('stayDetails_')){
      requireValid(/^[a-z0-9_-]{1,40}$/.test(key.slice(12)));
      requireValid(typeof value==='string'&&value.length<=22000);
      let details:unknown;try{details=JSON.parse(value);}catch{throw new Invalid('Os detalhes desta hospedagem são inválidos.');}
      safeJSON(details);requireValid(stayDetailsSchema.safeParse(details).success,'Revisem os campos dos detalhes da hospedagem.');
      return;
    }
    if (key.startsWith('dayplan_') || key.startsWith('notebook_') || key.startsWith('payment_') || key.startsWith('settlement_')) {
      requireValid(typeof value === 'string');
      let v: any; try { v = JSON.parse(value); } catch { throw new Invalid('Os detalhes deste item são inválidos.'); }
      safeJSON(v); requireValid(record(v));
      if (key.startsWith('dayplan_')) {
        requireValid(z.object({backup:str(5000),food:str(5000),meeting:str(5000),memory:str(5000)}).strict().safeParse(v).success);
      } else if (key.startsWith('notebook_')) {
        requireValid(z.object({id, type:z.enum(['idea','reservation','packing']),title:required(300),city:str(100),note:str(12000),owner:z.enum(['both','p1','p2']),date:optionalDate,url:str(3000),done:z.boolean(),priority:z.enum(['high','normal','low']),placeId:str(100),code:str(300),deadline:optionalDate,quantity:num(1,999),p1Vote:z.boolean().optional(),p2Vote:z.boolean().optional(),scenarios:z.array(scenario).max(3).optional()}).safeParse(v).success);
        requireValid(key === 'notebook_' + v.id);
      } else if (key.startsWith('payment_')) {
        requireValid(z.object({p1:num(0,1000000000),p2:num(0,1000000000),note:str(3000)}).safeParse(v).success);
      } else {
        requireValid(z.object({id,from:z.enum(['p1','p2']),amount:num(0.01,1000000000),date:isoDate,note:str(3000)}).safeParse(v).success);
        requireValid(key === 'settlement_' + v.id);
      }
    } else if (["exchangeRate", "budgetLimit", "foodPerDay", "partnerContribution", "p2BudgetLimit", "euroTarget"].includes(key))
      requireValid(num(key === "exchangeRate" ? 0.000001 : 0, 1000000000).safeParse(value).success);
    else requireValid(["string", "boolean", "number"].includes(typeof value));
    return;
  }
  requireValid(entities[bucket].safeParse(value).success);
  requireValid(record(value) && value.id === key, "O identificador não corresponde ao item editado.");
}
function stateStructure(value: unknown): asserts value is Record<Bucket, RecordValue> {
  if (!record(value) || !buckets.every((bucket) => record(value[bucket]))) throw new Error("Invalid stored trip state");
}
function canonical(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (record(value)) return "{" + Object.keys(value).sort().map((key) => JSON.stringify(key) + ":" + canonical(value[key])).join(",") + "}";
  return JSON.stringify(value);
}
function database() { if (!env.DB) throw new Error("Storage unavailable"); return env.DB; }
async function current() {
  const row = await database().prepare("SELECT revision,data,updated_at FROM trip_documents WHERE id=1").first<{ revision: number; data: string; updated_at: string }>();
  const state: unknown = row ? JSON.parse(row.data) : structuredClone(seed);
  stateStructure(state);
  normalizeSharedDays(state as any);
  return { revision: row?.revision ?? 0, state, updatedAt: row?.updated_at ?? null };
}
async function readBody(request: Request): Promise<string> {
  if (Number(request.headers.get("Content-Length")) > 400000) throw new Invalid("Alteração muito grande.", 413);
  const reader = request.body?.getReader();
  if (!reader) throw new Invalid("Envie uma alteração em JSON.");
  const decoder = new TextDecoder(); let body = "", bytes = 0;
  try {
    while (true) {
      const chunk = await reader.read(); if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > 400000) { await reader.cancel(); throw new Invalid("Alteração muito grande.", 413); }
      body += decoder.decode(chunk.value, { stream: true });
    }
    return body + decoder.decode();
  } finally { reader.releaseLock(); }
}

export async function GET(request: Request) {
  try {
    if(!await authenticated(request))return denied();
    if (new URL(request.url).searchParams.get("history") === "1") {
      const rows = await database().prepare("SELECT revision,created_at AS createdAt,author,summary FROM trip_history ORDER BY revision DESC LIMIT 30").all();
      return json({ history: rows.results });
    }
    return json(await current());
  } catch { return json({ error: "Não foi possível carregar as alterações compartilhadas. Tente novamente." }, 503); }
}

export async function PATCH(request: Request) {
  try {
    if(!await authenticated(request))return denied();
    if (!sameOriginMutation(request)) return json({ error: "Origem inválida." }, 403);
    let payload: unknown;
    try { payload = JSON.parse(await readBody(request)); } catch (error) { if (error instanceof Invalid) throw error; throw new Invalid("O JSON enviado é inválido."); }
    requireValid(record(payload)); safeJSON(payload);
    const p = payload, restoring = p.action === "restore", batching = p.action === "batch";
    requireValid(p.action === undefined || ["restore", "set", "update", "batch"].includes(p.action as string), "A ação informada é inválida.");
    requireValid(p.author === undefined || str(40).safeParse(p.author).success);
    requireValid(p.summary === undefined || str(180).safeParse(p.summary).success);
    const author = typeof p.author === "string" ? p.author.trim() || "Visitante" : "Visitante";
    const summary = typeof p.summary === "string" ? p.summary.trim() || "Atualizou o roteiro" : "Atualizou o roteiro";
    let bucket: Bucket | undefined;
    if (restoring) {
      requireValid(Number.isSafeInteger(p.version) && (p.version as number) >= 0 && Number.isSafeInteger(p.baseRevision) && (p.baseRevision as number) >= 0, "A versão informada é inválida.");
    } else if (batching) {
      requireValid(Array.isArray(p.changes) && p.changes.length > 0 && p.changes.length <= 12, "Escolha de 1 a 12 alterações por vez.");
      const keys = new Set<string>();
      for (const change of p.changes as any[]) {
        requireValid(record(change) && typeof change.bucket === 'string' && buckets.includes(change.bucket as Bucket) && keyOK(change.key));
        requireValid(owns(change, 'value') && owns(change, 'baseValue'));
        const signature = change.bucket + ':' + change.key;
        requireValid(!keys.has(signature), "Um item aparece duas vezes na mesma alteração."); keys.add(signature);
        entity(change.bucket as Bucket, change.key as string, change.value);
      }
    } else {
      requireValid(typeof p.bucket === "string" && buckets.includes(p.bucket as Bucket) && keyOK(p.key), "O item informado é inválido.");
      requireValid(owns(p, "value") && owns(p, "baseValue"), "Envie o valor editado e a versão original do item.");
      requireValid(JSON.stringify(p.value).length <= 200000, "Conteúdo muito grande.");
      bucket = p.bucket as Bucket; entity(bucket, p.key, p.value);
    }
    for (let attempt = 0; attempt < 3; attempt++) {
      const prev = await current(); let state = structuredClone(prev.state);
      if (restoring) {
        if (p.baseRevision !== prev.revision) return json({ error: "O roteiro mudou. Atualize o histórico antes de restaurar.", ...prev }, 409);
        if (p.version === 0) { state = normalizeSharedDays(structuredClone(seed)); stateStructure(state); }
        else {
          const version = await database().prepare("SELECT data FROM trip_history WHERE revision=?").bind(p.version).first<{ data: string }>();
          if (!version) return json({ error: "Versão não encontrada." }, 404);
          const restored: unknown = JSON.parse(version.data); stateStructure(restored); state = normalizeSharedDays(restored as any) as any;
        }
        for (const name of buckets) for (const [key, value] of Object.entries(state[name])) { requireValid(keyOK(key)); entity(name, key, value); }
      } else if (batching) {
        for (const change of p.changes as any[]) {
          const target = change.bucket as Bucket, key = change.key as string;
          if (canonical(state[target][key] ?? null) !== canonical(change.baseValue)) return json({ error: "Uma das paradas mudou em outro aparelho. Nada foi movido; confira os dias e tente novamente.", ...prev }, 409);
        }
        for (const change of p.changes as any[]) {
          const target = change.bucket as Bucket, key = change.key as string;
          if (change.value === null) delete state[target][key]; else state[target][key] = change.value;
        }
      } else {
        const target = bucket!, key = p.key as string;
        if (canonical(state[target][key] ?? null) !== canonical(p.baseValue)) return json({ error: "Outra pessoa editou este mesmo item. Sua edição está aberta; revise a versão atual antes de salvar.", ...prev }, 409);
        if (p.value === null) delete state[target][key]; else state[target][key] = p.value;
      }
      normalizeSharedDays(state as any);
      if (canonical(state) === canonical(prev.state)) return json(prev);
      const data = JSON.stringify(state);
      if (new TextEncoder().encode(data).byteLength > 2000000) throw new Invalid("O roteiro ficou muito grande. Reduza textos ou paradas.", 413);
      const revision = prev.revision + 1, stamp = new Date().toISOString(), token = crypto.randomUUID();
      const update = prev.revision === 0
        ? database().prepare("INSERT INTO trip_documents(id,revision,data,updated_at,write_token) VALUES(1,?,?,?,?) ON CONFLICT(id) DO NOTHING RETURNING revision").bind(revision, data, stamp, token)
        : database().prepare("UPDATE trip_documents SET revision=?,data=?,updated_at=?,write_token=? WHERE id=1 AND revision=? RETURNING revision").bind(revision, data, stamp, token, prev.revision);
      // Transactional batch: record history only for this compare-and-swap winner.
      const result = await database().batch([
        update,
        database().prepare("INSERT INTO trip_history(revision,data,created_at,author,summary) SELECT revision,data,?,?,? FROM trip_documents WHERE id=1 AND revision=? AND write_token=? ON CONFLICT(revision) DO NOTHING").bind(stamp, author, summary, revision, token),
        database().prepare("DELETE FROM trip_history WHERE revision NOT IN (SELECT revision FROM trip_history ORDER BY revision DESC LIMIT 30)"),
      ]);
      if (result[0].results?.length) return json({ state, revision, updatedAt: stamp });
    }
    return json({ error: "Há outra edição em andamento. Tente salvar novamente.", ...await current() }, 409);
  } catch (error) {
    if (error instanceof Invalid) return json({ error: error.message }, error.status);
    return json({ error: "Não foi possível salvar. Sua alteração não foi confirmada; tente novamente." }, 503);
  }
}
