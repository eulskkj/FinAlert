import test from 'node:test';
import assert from 'node:assert/strict';
import { toCents, getStatus, summarize, validate } from '../src/core/finance.js';
import { dueDate, missingOccurrences, isDuplicateCommitment, horizonFor } from '../src/core/recurrence.js';
import { buildItems, migrateV1, forecast, calendarGrid, paymentError } from '../src/core/ledger.js';

let n = 0;
const id = () => `id${++n}`;
const C = (o = {}) => ({ id: 'c1', nome: 'Spotify', descricao: '', valor: 10000, variavel: false, categoria: 'assinaturas', recorrencia: 'mensal', inicio: '2027-01-31', parcelas: null, fechamentoOffset: null, observacoes: '', ativo: true, ...o });
const O = (o = {}) => ({ id: 'o1', compromissoId: 'c1', seq: 0, valor: 10000, vencimento: '2027-01-31', fechamento: '', ...o });

test('valores em centavos', () => {
  assert.equal(toCents('1.234,56'), 123456);
  assert.equal(toCents('0,10'), 10);
  assert.ok(Number.isNaN(toCents('')));
});

test('dias 29, 30 e 31 usam o último dia válido sem deriva', () => {
  const d31 = C({ inicio: '2027-01-31' });
  assert.deepEqual([1, 2, 3].map((k) => dueDate(d31, k)), ['2027-02-28', '2027-03-31', '2027-04-30']);
  assert.equal(dueDate(C({ inicio: '2028-01-31' }), 1), '2028-02-29');
  assert.deepEqual([1, 2].map((k) => dueDate(C({ inicio: '2027-01-29' }), k)), ['2027-02-28', '2027-03-29']);
  assert.deepEqual([1, 2].map((k) => dueDate(C({ inicio: '2027-01-30' }), k)), ['2027-02-28', '2027-03-30']);
});

test('recorrência anual (29/02) e semanal', () => {
  const a = C({ recorrencia: 'anual', inicio: '2028-02-29' });
  assert.equal(dueDate(a, 1), '2029-02-28');
  assert.equal(dueDate(a, 4), '2032-02-29');
  assert.equal(dueDate(C({ recorrencia: 'semanal', inicio: '2026-12-28' }), 1), '2027-01-04');
});

test('parcelado gera todas as parcelas e encerra na quantidade prevista', () => {
  const m = missingOccurrences(C({ recorrencia: 'parcelado', parcelas: 3 }), [], '2027-01-31', id);
  assert.deepEqual(m.map((o) => o.seq), [0, 1, 2]);
  assert.deepEqual(m.map((o) => o.vencimento), ['2027-01-31', '2027-02-28', '2027-03-31']);
});

test('geração respeita o horizonte e é idempotente (sem duplicar)', () => {
  const c = C({ inicio: '2026-12-16' });
  const first = missingOccurrences(c, [], '2027-03-31', id);
  assert.equal(first.length, 4);
  assert.deepEqual(missingOccurrences(c, first, '2027-03-31', id), []);
  assert.equal(missingOccurrences(c, first, '2027-05-31', id).length, 2);
});

test('ocorrência cancelada não é recriada; compromisso inativo não gera', () => {
  const m = missingOccurrences(C(), [{ compromissoId: 'c1', seq: 1, cancelada: true }], '2027-04-30', id);
  assert.ok(!m.some((o) => o.seq === 1));
  assert.deepEqual(missingOccurrences(C({ ativo: false }), [], '2027-12-31', id), []);
});

test('fechamento é calculado por deslocamento a partir do vencimento', () => {
  const [o] = missingOccurrences(C({ recorrencia: 'unica', inicio: '2027-03-10', fechamentoOffset: 7 }), [], '2027-12-31', id);
  assert.equal(o.fechamento, '2027-03-03');
});

test('prevenção de compromissos duplicados', () => {
  const base = C();
  assert.ok(isDuplicateCommitment([base], { ...base, id: 'novo', nome: ' spotify ' }));
  assert.ok(!isDuplicateCommitment([base], { ...base, id: 'novo', valor: 999 }));
  assert.ok(!isDuplicateCommitment([base], base));
});

test('pagamento parcial, quitação e status', () => {
  const pg = (valor) => [{ id: 'p1', ocorrenciaId: 'o1', valor, data: '2027-01-10', antecipado: true }];
  const [parc] = buildItems([C()], [O()], pg(4000));
  assert.equal(parc.restante, 6000);
  assert.equal(getStatus(parc, '2027-01-20'), 'parcial');
  assert.equal(getStatus(parc, '2027-02-01'), 'vencido');
  const [pago] = buildItems([C()], [O()], pg(10000));
  assert.ok(pago.pago);
  assert.equal(getStatus(pago, '2027-02-01'), 'pago');
});

test('resumo mensal, previsão e parcelas restantes', () => {
  const cs = [C(), C({ id: 'c2', nome: 'Luz' })];
  const os = [O(), O({ id: 'o2', compromissoId: 'c2', valor: 5000, vencimento: '2027-01-05' })];
  const items = buildItems(cs, os, [{ id: 'p1', ocorrenciaId: 'o1', valor: 4000, data: '2027-01-10' }]);
  assert.deepEqual(summarize(items, '2027-01', '2027-01-20'), { total: 15000, pago: 4000, pendente: 6000, atrasado: 5000, percent: 27 });
  assert.deepEqual(forecast(items, '2027-01', 2).map((f) => f.total), [11000, 0]);
  const par = buildItems([C({ recorrencia: 'parcelado', parcelas: 3 })], [O(), O({ id: 'o3', seq: 1 }), O({ id: 'o4', seq: 2 })], [{ id: 'p', ocorrenciaId: 'o1', valor: 10000, data: '2027-01-31' }]);
  assert.equal(par[0].parcelasRestantes, 2);
});

test('validação de pagamento e de parcelas', () => {
  const [it] = buildItems([C()], [O()], []);
  assert.ok(paymentError(it, 20000, '2027-01-01'));
  assert.ok(paymentError(it, 0, '2027-01-01'));
  assert.equal(paymentError(it, 10000, '2027-01-01', '2027-01-02'), '');
  assert.ok(validate({ nome: 'x', valor: 100, vencimento: '2027-01-01', recorrencia: 'parcelado', parcelas: 1 }).length);
});

test('migração dos dados da Fase 1', () => {
  const m = migrateV1([{ id: 'x', nome: 'Luz', valor: 5000, categoria: 'moradia', vencimento: '2026-11-10', fechamento: '2026-11-03', pago: true, dataPagamento: '2026-11-09' }], id);
  assert.equal(m.compromissos[0].recorrencia, 'unica');
  assert.equal(m.compromissos[0].fechamentoOffset, 7);
  assert.equal(m.ocorrencias[0].id, 'x');
  assert.deepEqual([m.pagamentos[0].valor, m.pagamentos[0].antecipado], [5000, true]);
});

test('calendário e horizonte', () => {
  const g = calendarGrid('2026-12');
  assert.equal(g.length, 33);
  assert.deepEqual([g[0], g[1], g[2]], [null, null, '2026-12-01']);
  assert.equal(horizonFor('2026-12-16', '2026-12'), '2027-12-31');
  assert.equal(horizonFor('2026-12-16', '2029-02'), '2029-02-28');
});

import { validDate, todayISO } from '../src/core/finance.js';
import { snapshot, canDeleteOccurrence, editableOccurrence } from '../src/core/ledger.js';

test('desfazer quitação variável restaura estimativa', () => {
  const c = C({variavel:true}), o = O();
  const p = {id:'p', ocorrenciaId:o.id, valor:6000, data:'2027-01-01', quitar:true};
  assert.equal(buildItems([c],[o],[p])[0].valor,6000);
  assert.equal(buildItems([c],[o],[])[0].valor,10000);
  assert.equal(buildItems([c],[o],[])[0].pago,false);
});
test('pagamento variável acima da estimativa não quita sem confirmação', () => {
  const p = {id:'p',ocorrenciaId:'o1',valor:12000,data:'2027-01-01',quitar:false};
  const i = buildItems([C({variavel:true})],[O()],[p])[0];
  assert.equal(i.valor,12000); assert.equal(i.pago,false);
});
test('histórico preserva metadados originais', () => {
  const c = C(), o = O({snapshot:snapshot(c)});
  const i = buildItems([{...c,nome:'Novo',categoria:'outros'}],[o],[])[0];
  assert.equal(i.nome,c.nome); assert.equal(i.categoria,c.categoria);
});
test('ocorrência paga não pode ser excluída ou editada', () => {
  const o=O(), p=[{ocorrenciaId:o.id,valor:1}];
  assert.equal(canDeleteOccurrence(o,p),false);
  assert.equal(editableOccurrence(o,p,'2027-01-01',false),false);
  assert.equal(editableOccurrence(o,[],'2027-02-01',true),false);
  assert.equal(editableOccurrence(o,[],'2027-01-01',true),true);
});
test('datas e parcelas inválidas são rejeitadas', () => {
  assert.equal(validDate('2027-02-29'),false);
  assert.equal(validDate('2028-02-29'),true);
  assert.equal(validDate('2027-04-31'),false);
  assert.ok(validDate(todayISO()));
  assert.ok(validate({nome:'x',valor:100,vencimento:'2027-01-01',fechamento:'2027-01-02'}).length);
  assert.ok(validate({nome:'x',valor:100,vencimento:'2027-01-01',recorrencia:'parcelado',parcelas:2.5}).length);
  assert.deepEqual(missingOccurrences(C({inicio:'2027-02-30'}),[],'2027-12-31',id),[]);
});
test('pagamentos futuros e valores inválidos são rejeitados', () => {
  const i=buildItems([C()],[O()],[])[0];
  assert.ok(paymentError(i,100,'2027-01-02','2027-01-01'));
  assert.ok(paymentError(i,Infinity,'2027-01-01','2027-01-01'));
  assert.ok(Number.isNaN(toCents('1.2')));
  assert.ok(Number.isNaN(toCents('1e3')));
});

test('cadastro exige categoria, recorrência, nome, valor e vencimento', () => {
  const valid = {nome:'Claro', valor:3390, categoria:'telefonia', recorrencia:'mensal', vencimento:'2027-01-20'};
  assert.deepEqual(validate(valid), []);
  for (const [key,value] of Object.entries({nome:'   ',valor:NaN,categoria:'',recorrencia:'',vencimento:''})) assert.ok(validate({...valid,[key]:value}).length, key);
  assert.ok(validate({...valid,categoria:'inexistente'}).length);
  assert.ok(validate({...valid,valor:0}).length);
  assert.deepEqual(validate({...valid,valor:0,variavel:true}), []);
});
