// Camada de armazenamento (localStorage). API assíncrona para troca futura pelo backend.
import { migrateV1, snapshot } from './ledger.js';

let scope = "local";
const memory = new Map();
const store = {getItem:k=>scope==='local'?localStorage.getItem(k):memory.get(k)??null,setItem:(k,v)=>scope==='local'?localStorage.setItem(k,v):memory.set(k,v),removeItem:k=>scope==='local'?localStorage.removeItem(k):memory.delete(k)};
export function setScope(id) { memory.clear(); scope = id || "local"; if(id) for(const col of ['compromissos','ocorrencias','pagamentos']){const key=K(col),v=localStorage.getItem(key);if(v!==null)memory.set(key,v);} }
export function clearLegacyAccount(id){for(const col of ['compromissos','ocorrencias','pagamentos'])localStorage.removeItem(`finalert:account:${id}:${col}`);}
const K = (n) => scope === "local" ? `finalert:v2:${n}` : `finalert:account:${scope}:${n}`;
const V1 = 'finalert:v1:compromissos'; // Fase 1 (mantido intacto após a migração)
const read = (k) => { const raw = store.getItem(k); if (raw === null) return []; const value = JSON.parse(raw); if (!Array.isArray(value)) throw new Error('Dados inválidos: ' + k); return value; };
const write = (k, l) => store.setItem(k, JSON.stringify(l));

export const newId = () => crypto.randomUUID();

export async function loadAll() {
  if (scope === 'local' && store.getItem(K('compromissos')) === null && store.getItem(V1)) {
    const m = migrateV1(read(V1), newId);
    for (const col of Object.keys(m)) write(K(col), m[col]);
  }
  const compromissos = read(K('compromissos')), ocorrencias = read(K('ocorrencias')), pagamentos = read(K('pagamentos'));
  const cm = new Map(compromissos.map(c => [c.id,c]));
  let changed = false;
  for (const o of ocorrencias) if (!o.snapshot && cm.has(o.compromissoId)) {
    o.snapshot = snapshot(cm.get(o.compromissoId)); changed = true;
  }
  if (changed) write(K('ocorrencias'), ocorrencias);
  return { compromissos, ocorrencias, pagamentos };
}
export async function upsert(col, items) {
  const l = read(K(col));
  for (const it of [].concat(items)) {
    const k = l.findIndex((x) => x.id === it.id);
    if (k >= 0) l[k] = it; else l.push(it);
  }
  write(K(col), l);
}
// Nunca grava duas ocorrências com o mesmo compromisso + seq.
export async function addOccurrences(items) {
  const l = read(K('ocorrencias')), keys = new Set(l.map((o) => `${o.compromissoId}:${o.seq}`));
  for (const o of items) if (!keys.has(`${o.compromissoId}:${o.seq}`)) { l.push(o); keys.add(`${o.compromissoId}:${o.seq}`); }
  write(K('ocorrencias'), l);
}
export const removeWhere = async (col, pred) => write(K(col), read(K(col)).filter((x) => !pred(x)));

// Restauração explícita; tenta reverter todas as chaves se uma gravação falhar.
export function restoreAll(data) {
  const cols=['compromissos','ocorrencias','pagamentos'];
  const previous=cols.map(c=>store.getItem(K(c)));
  try { for (const c of cols) write(K(c),data[c]); }
  catch(e) { cols.forEach((c,i)=>{try { previous[i]===null ? store.removeItem(K(c)) : store.setItem(K(c),previous[i]); } catch {} }); throw e; }
}
