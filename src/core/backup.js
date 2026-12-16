import { fieldErrors, validDate, todayISO, categoryValid } from './finance.js';
export function validateBackup(b) {
  if (b?.format !== 'finalert-backup' || b.version !== 1) throw Error('Formato de backup incompatível.');
  const d = b.data;
  const amount = v => Number.isSafeInteger(v) && v>=0 && v<=100000000000;
  for (const k of ['compromissos','ocorrencias','pagamentos']) {
    if (!Array.isArray(d?.[k]) || d[k].length > 20000 || d[k].some(x=>!x || typeof x.id !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(x.id)) || new Set(d[k].map(x=>x.id)).size !== d[k].length) throw Error('Registros inválidos.');
  }
  const cs = new Set(d.compromissos.map(x=>x.id)), os = new Set(d.ocorrencias.map(x=>x.id));
  for (const c of d.compromissos) if (Object.keys(fieldErrors({...c,vencimento:c.inicio})).length || typeof c.ativo !== 'boolean' || !amount(c.valor) || (c.variavel!==undefined && typeof c.variavel!=='boolean') || (c.fechamentoOffset != null && (!Number.isInteger(c.fechamentoOffset) || c.fechamentoOffset<0 || c.fechamentoOffset>366))) throw Error('Compromisso inválido.');
  const keys = new Set();
  for (const o of d.ocorrencias) {
    const key=JSON.stringify([o.compromissoId,o.seq]);
    if (!cs.has(o.compromissoId)||!Number.isInteger(o.seq)||o.seq<0||o.seq>100000||keys.has(key)||!validDate(o.vencimento)||!amount(o.valor)||(o.cancelada!==undefined&&typeof o.cancelada!=='boolean')||(o.fechamento&&(!validDate(o.fechamento)||o.fechamento>o.vencimento))|| (o.snapshot && (typeof o.snapshot.nome !== 'string'||!o.snapshot.nome.trim()||o.snapshot.nome.length>80||!categoryValid(o.snapshot.categoria)||(o.snapshot.variavel!==undefined&&typeof o.snapshot.variavel!=='boolean')))) throw Error('Ocorrência inválida.');
    keys.add(key);
  }
  for (const p of d.pagamentos) if (!os.has(p.ocorrenciaId)||!amount(p.valor)||!validDate(p.data)||p.data>todayISO()||(p.quitar!==undefined&&typeof p.quitar!=='boolean')) throw Error('Pagamento inválido.');
  const occ = new Map(d.ocorrencias.map(o=>[o.id,o]));
  const commits = new Map(d.compromissos.map(c=>[c.id,c]));
  const totals = new Map();
  for(const p of d.pagamentos){const o=occ.get(p.ocorrenciaId), c=commits.get(o.compromissoId);const v=o.snapshot?.variavel??c.variavel;const total=(totals.get(o.id)||0)+p.valor; if(o.cancelada||(!v&&total>o.valor)||(!v&&p.quitar===true)||!Number.isSafeInteger(total))throw Error('Pagamento incompatível com a conta.');totals.set(o.id,total);}
  return d;
}
export const makeBackup = data => ({format:'finalert-backup',version:1,exportadoEm:new Date().toISOString(),data});
export function csvPayments(items) {
  const cell = v => '"'+String(v??'').replace(/^[\s]*[=+@-]/,m=>"'"+m).replaceAll('"','""')+'"';
  return '\ufeff'+[['Conta','Vencimento','Pagamento','Valor (R$)'],...items.flatMap(i=>i.pagamentos.map(p=>[i.nome,i.vencimento,p.data,(p.valor/100).toFixed(2).replace('.',',')]))].map(r=>r.map(cell).join(';')).join('\r\n');
}
