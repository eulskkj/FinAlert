import test from 'node:test';
import assert from 'node:assert/strict';
import {withCommitment} from '../src/core/recurrence.js';
import {emptyData,decide} from '../src/core/cloud.js';
import {validateBackup,makeBackup} from '../src/core/backup.js';
import {buildItems} from '../src/core/ledger.js';
const c={id:'c1',nome:'Spotify',valor:4090,categoria:'assinaturas',recorrencia:'mensal',inicio:'2026-12-18',ativo:true,variavel:false,descricao:'',observacoes:'',parcelas:null,fechamentoOffset:null};
test('novo cadastro inclui ocorrências visíveis na mesma revisão',()=>{let seq=0; const empty=emptyData();const next=withCommitment(empty,c,'2027-01-31',()=>`o${++seq}`);assert.equal(decide(next,{data:empty,revision:null},null),'push');const roundtrip=validateBackup(makeBackup(JSON.parse(JSON.stringify(next))));const items=buildItems(roundtrip.compromissos,roundtrip.ocorrencias,roundtrip.pagamentos);assert.equal(items.length,2);assert.equal(items[0].nome,'Spotify');assert.equal(items[0].vencimento,'2026-12-18');assert.equal(empty.compromissos.length,0);});
test('atualizar conta não duplica ocorrências',()=>{let seq=0; const id=()=>`o${++seq}`;const raw=withCommitment(emptyData(),c,'2027-01-31',id);const next=withCommitment(raw,{...c,nome:'Spotify Família'},'2027-01-31',id);assert.equal(next.compromissos.length,1);assert.equal(next.ocorrencias.length,2);});

import {formHtml,payFormHtml} from '../src/ui/components.js';
import {readFileSync} from 'node:fs';
test('formulários financeiros não ocultam a propriedade id do formulário',()=>{
 for(const html of [formHtml({},'2026-12-16'),payFormHtml({id:'o1',nome:'Teste',restante:100,vencimento:'2026-12-18'},'2026-12-16')]){
  assert.doesNotMatch(html,/name="id"/);assert.match(html,/name="recordId"/);assert.match(html,/type="submit"/);
 }
});
test('despacho do submit lê atributo HTML e cadastro/pagamento usam recordId',()=>{
 const source=readFileSync(new URL('../src/main.js',import.meta.url),'utf8');
 assert.match(source,/const f = e\.target\.getAttribute\('id'\)/);
 assert.match(source,/c\.id === fd\.recordId/);assert.match(source,/i\.id === fd\.recordId/);
 assert.match(source,/form\?\.matches\('#f'\)/);
});
