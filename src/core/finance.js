// Lógica financeira pura (sem DOM). Valores em centavos.
export const CATEGORIES = [
  { id: 'assinaturas', nome: 'Assinaturas', cor: '#8b5cf6' },
  { id: 'telefonia', nome: 'Telefonia e internet', cor: '#0ea5e9' },
  { id: 'dividas', nome: 'Dívidas pessoais', cor: '#ef4444' },
  { id: 'cartoes', nome: 'Cartões', cor: '#f59e0b' },
  { id: 'parcelamentos', nome: 'Parcelamentos', cor: '#ec4899' },
  { id: 'educacao', nome: 'Educação', cor: '#14b8a6' },
  { id: 'moradia', nome: 'Moradia', cor: '#64748b' },
  { id: 'outros', nome: 'Outros', cor: '#94a3b8' },
];
export const customCategory = name => 'custom:'+String(name??'').trim().replace(/\s+/g,' ');
export const categoryValid = id => CATEGORIES.some(c=>c.id===id) || (typeof id==='string' && /^custom:[\p{L}\p{N}][\p{L}\p{N} ._&()/-]{0,39}$/u.test(id) && id===customCategory(id.slice(7)));
export const catOf = id => CATEGORIES.find(c=>c.id===id) || (categoryValid(id)?{id,nome:id.slice(7),cor:'#64748b'}:CATEGORIES[CATEGORIES.length-1]);
export const categoryOptions = ids => [...CATEGORIES,...[...new Set(ids)].filter(id=>typeof id==='string'&&id.startsWith('custom:')&&categoryValid(id)).map(catOf)];

export const fmtBRL = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const fromCents = (c) => (c / 100).toFixed(2).replace('.', ',');
export function toCents(s) {
  const n = String(s ?? '').trim().replace(/^R\$\s*/, '');
  if (!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(n)) return NaN;
  const [whole, fraction = ''] = n.replace(/\./g, '').split(',');
  const v = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(v) ? v : NaN;
}

export const todayISO = () => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bahia', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).map(p => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
};
export function validDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s) || s < '1900-01-01' || s > '9999-12-31') return false;
  const d = new Date(s + 'T00:00:00Z');
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === s;
}
export const fmtDate = (iso) => (iso ? iso.split('-').reverse().join('/') : '');
const utc = (iso) => { const [y, m, d] = iso.split('-').map(Number); return Date.UTC(y, m - 1, d); };
export const daysBetween = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);

export const monthLabel = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
};
export const shiftMonth = (ym, n) => {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

// pago | vencido | parcial | proximo | pendente
export function getStatus(i, today, warnDays = 3) {
  if (i.pago) return 'pago';
  const d = daysBetween(today, i.vencimento);
  if (d < 0) return 'vencido';
  if (i.valorPago > 0) return 'parcial';
  return d <= warnDays ? 'proximo' : 'pendente';
}
export function closingInfo(i, today) {
  if (!i.fechamento || i.pago) return null;
  const d = daysBetween(today, i.fechamento);
  return d < 0 ? 'fatura fechada' : d === 0 ? 'fecha hoje' : `fecha em ${d}d`;
}

export const inMonth = (items, ym) => items.filter((i) => i.vencimento.startsWith(ym));

export function summarize(items, ym, today) {
  const s = { total: 0, pago: 0, pendente: 0, atrasado: 0, percent: 0 };
  for (const i of inMonth(items, ym)) {
    s.total += i.valor;
    const st = getStatus(i, today);
    s.pago += Math.min(i.valorPago, i.valor);
    if (st === 'vencido') s.atrasado += i.restante;
    else if (st !== 'pago') s.pendente += i.restante;
  }
  s.percent = s.total ? Math.round((s.pago / s.total) * 100) : 0;
  return s;
}
export function byCategory(items, ym) {
  const m = Object.create(null);
  for (const i of inMonth(items, ym)) m[i.categoria] = (m[i.categoria] || 0) + i.valor;
  return Object.entries(m).map(([id, total]) => ({ cat: catOf(id), total })).sort((a, b) => b.total - a.total);
}
export const upcoming = (items, today, limit = 5) =>
  items.filter((i) => !i.pago).sort((a, b) => a.vencimento.localeCompare(b.vencimento)).slice(0, limit);

export function fieldErrors(d) {
  const e = {};
  if (typeof d.nome !== 'string' || !d.nome.trim()) e.nome = 'Informe o nome.';
  else if (d.nome.trim().length > 80) e.nome = 'Use até 80 caracteres.';
  if (!Number.isSafeInteger(d.valor) || d.valor < 0 || d.valor > 100000000000 || (!d.variavel && d.valor === 0)) e.valor = 'Informe um valor válido.';
  if (!categoryValid(d.categoria)) e.categoria = 'Selecione uma categoria.';
  if (!validDate(d.vencimento)) e.vencimento = 'Informe um vencimento válido.';
  if (d.fechamento && (!validDate(d.fechamento) || d.fechamento > d.vencimento || (validDate(d.vencimento) && daysBetween(d.fechamento,d.vencimento)>366))) e.fechamento = 'Informe uma data até o vencimento.';
  if (!['unica','semanal','mensal','anual','parcelado'].includes(d.recorrencia)) e.recorrencia = 'Selecione a recorrência.';
  if (d.recorrencia === 'parcelado' && !(Number.isInteger(d.parcelas) && d.parcelas >= 2 && d.parcelas <= 120)) e.parcelas = 'Informe de 2 a 120 parcelas inteiras.';
  if ((d.descricao != null && typeof d.descricao !== 'string') || (d.descricao || '').length > 160) e.descricao = 'Use até 160 caracteres.';
  if ((d.observacoes != null && typeof d.observacoes !== 'string') || (d.observacoes || '').length > 300) e.observacoes = 'Use até 300 caracteres.';
  return e;
}
export const validate = d => Object.values(fieldErrors(d));

export const monthShort = (ym) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' });
};
