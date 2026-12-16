// Junta compromissos + ocorrências + pagamentos em itens de tela; previsão, calendário e migração.
import { daysBetween, inMonth, shiftMonth, validDate, todayISO } from './finance.js';

// Snapshot preserva os metadados de uma ocorrência mesmo após editar o compromisso.
export const snapshot = (c) => Object.fromEntries(['nome','descricao','categoria','variavel','observacoes','recorrencia','parcelas'].map(k => [k,c[k]]));
// O valor estimado permanece na ocorrência; a quitação é derivada dos pagamentos.
export function effectiveValue(o, payments, variable) {
  const total = payments.reduce((s,p) => s+p.valor,0);
  return variable ? (payments.some(p => p.quitar === true) ? total : Math.max(o.valor,total)) : o.valor;
}
export function canDeleteOccurrence(o, payments) { return !payments.some(p => p.ocorrenciaId === o.id); }
export function editableOccurrence(o, payments, today, recurring) {
  return !o.cancelada && canDeleteOccurrence(o,payments) && (!recurring || o.vencimento >= today);
}
export function buildItems(cs, os, ps) {
  const cm = new Map(cs.map((c) => [c.id, c])), pg = Object.create(null);
  for (const p of ps) (pg[p.ocorrenciaId] ??= []).push(p);
  const items = os.filter((o) => !o.cancelada && cm.has(o.compromissoId)).map((o) => {
    const c = { ...cm.get(o.compromissoId), ...o.snapshot };
    const pagamentos = (pg[o.id] || []).sort((a, b) => a.data.localeCompare(b.data));
    const valorPago = pagamentos.reduce((s, p) => s + p.valor, 0);
    const valor = effectiveValue(o, pagamentos, c.variavel);
    const restante = Math.max(0, valor - valorPago);
    return {
      id: o.id, compromissoId: c.id, nome: c.nome, descricao: c.descricao, categoria: c.categoria,
      variavel: c.variavel, observacoes: c.observacoes, recorrencia: c.recorrencia, parcelas: c.parcelas,
      parcela: c.recorrencia === 'parcelado' ? o.seq + 1 : null, seq: o.seq,
      valor, vencimento: o.vencimento, fechamento: o.fechamento,
      valorPago, restante, pago: valor > 0 ? restante <= 0 && (!c.variavel || pagamentos.some(p => p.quitar === true || p.quitar === undefined)) : pagamentos.some(p => p.quitar || p.valor === 0), pagamentos,
    };
  });
  const open = Object.create(null);
  for (const i of items) if (!i.pago) open[i.compromissoId] = (open[i.compromissoId] || 0) + 1;
  for (const i of items) i.parcelasRestantes = open[i.compromissoId] || 0;
  return items;
}

export const paymentError = (item, valor, data, today = todayISO()) =>
  !item || item.pago ? 'Conta indisponível ou já paga.'
  : !Number.isSafeInteger(valor) || valor <= 0 || valor > 100000000000 ? 'Informe um valor válido.'
  : !validDate(data) || data > today ? 'Informe uma data de pagamento válida, não futura.'
  : !item.variavel && valor > item.restante ? 'Valor maior que o restante.' : '';

export const forecast = (items, ym, n = 6) =>
  Array.from({ length: n }, (_, k) => {
    const m = shiftMonth(ym, k);
    return { ym: m, total: inMonth(items, m).reduce((s, i) => s + i.restante, 0) };
  });

export function calendarGrid(ym) {
  const [y, m] = ym.split('-').map(Number);
  const lead = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return [...Array(lead).fill(null), ...Array.from({ length: n }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`)];
}

// Converte os dados da Fase 1 (itens únicos) para o modelo da Fase 2.
export function migrateV1(old, newId) {
  const out = { compromissos: [], ocorrencias: [], pagamentos: [] };
  for (const i of old) {
    const c = {
      id: newId(), nome: i.nome, descricao: i.descricao || '', valor: i.valor, variavel: !!i.variavel,
      categoria: i.categoria, recorrencia: 'unica', inicio: i.vencimento, parcelas: null,
      fechamentoOffset: i.fechamento ? daysBetween(i.fechamento, i.vencimento) : null,
      observacoes: i.observacoes || '', ativo: true, criadoEm: i.criadoEm || '',
    };
    out.compromissos.push(c);
    out.ocorrencias.push({ id: i.id, compromissoId: c.id, seq: 0, valor: i.valor, vencimento: i.vencimento, fechamento: i.fechamento || '' });
    if (i.pago) {
      const d = i.dataPagamento || i.vencimento;
      out.pagamentos.push({ id: newId(), ocorrenciaId: i.id, valor: i.valor, data: d, antecipado: d < i.vencimento });
    }
  }
  return out;
}
