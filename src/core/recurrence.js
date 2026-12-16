import { snapshot } from './ledger.js';
import { validDate } from './finance.js';
// Recorrência e geração de ocorrências (puro, sem DOM).
const pad = (n) => String(n).padStart(2, '0');
const lastDay = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

// Data válida para o dia d no mês m (m pode estourar 12); usa o último dia se necessário (29/30/31).
export function clampDate(y, m, d) {
  const t = new Date(Date.UTC(y, m - 1, 1));
  const yy = t.getUTCFullYear(), mm = t.getUTCMonth() + 1;
  return `${yy}-${pad(mm)}-${pad(Math.min(d, lastDay(yy, mm)))}`;
}
export const addDays = (iso, n) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

// Vencimento da ocorrência k (0-based). O dia original é sempre o de `inicio`, sem "deriva".
export function dueDate(c, k) {
  const [y, m, d] = c.inicio.split('-').map(Number);
  switch (c.recorrencia) {
    case 'semanal': return addDays(c.inicio, 7 * k);
    case 'mensal': case 'parcelado': return clampDate(y, m + k, d);
    case 'anual': return clampDate(y + k, m, d);
    default: return c.inicio;
  }
}
const maxSeq = (c) => (c.recorrencia === 'unica' ? 1 : c.recorrencia === 'parcelado' ? c.parcelas : Infinity);

// Ocorrências que ainda não existem (idempotente: chave = compromisso + seq).
// Parcelados geram todas as parcelas; recorrentes geram até o horizonte.
export function missingOccurrences(c, existing, horizon, newId) {
  if (!c.ativo || !validDate(c.inicio) || !validDate(horizon)) return [];
  const have = new Set(existing.filter((o) => o.compromissoId === c.id).map((o) => o.seq));
  const out = [];
  for (let k = 0; k < maxSeq(c); k++) {
    const v = dueDate(c, k);
    if (!validDate(v)) break;
    if (c.recorrencia !== 'parcelado' && k > 0 && v > horizon) break;
    if (have.has(k)) continue;
    out.push({
      id: newId(), compromissoId: c.id, seq: k, valor: c.valor, snapshot: snapshot(c), vencimento: v,
      fechamento: c.fechamentoOffset != null ? addDays(v, -c.fechamentoOffset) : '',
    });
  }
  return out;
}

// Horizonte: fim do mês 12 meses à frente de hoje, ou do mês visualizado (o que for maior).
export function horizonFor(today, ym) {
  const [y, m] = today.split('-').map(Number), [yy, mm] = ym.split('-').map(Number);
  const a = clampDate(y, m + 12, 31), b = clampDate(yy, mm, 31);
  return a > b ? a : b;
}

export const isDuplicateCommitment = (list, d) =>
  list.some((c) => c.id !== d.id && c.ativo !== false && c.nome.trim().toLowerCase() === d.nome.trim().toLowerCase()
    && c.valor === d.valor && c.categoria === d.categoria && c.recorrencia === d.recorrencia && c.inicio === d.inicio);

// Gera a conta e suas ocorrências no mesmo estado antes de sincronizar.
export function withCommitment(raw, commitment, horizon, newId) {
  return { ...raw, compromissos: [...raw.compromissos.filter(c => c.id !== commitment.id), commitment],
    ocorrencias: [...raw.ocorrencias, ...missingOccurrences(commitment, raw.ocorrencias, horizon, newId)] };
}
