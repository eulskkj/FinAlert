import test from 'node:test';
import assert from 'node:assert/strict';
import { deleteCommitment } from '../src/core/deletion.js';
import { missingOccurrences } from '../src/core/recurrence.js';
import { validateBackup,makeBackup } from '../src/core/backup.js';
import { deleteHtml } from '../src/ui/components.js';
const c={id:'c1',nome:'Spotify',valor:4090,categoria:'assinaturas',recorrencia:'semanal',inicio:'2026-12-06',ativo:true,variavel:false,descricao:'',observacoes:'',parcelas:null,fechamentoOffset:null};
const other={...c,id:'c2',nome:'Claro'};
const data=()=>{
 let n=0;
 const occurrences=[...missingOccurrences(c,[],'2026-12-27',()=>`o${++n}`),...missingOccurrences(other,[],'2026-12-27',()=>`o${++n}`)];
 return {compromissos:[c,other],ocorrencias:occurrences,pagamentos:[]};
};
test('excluir uma ocorrência semanal mantém todas as demais e não recria a excluída',()=>{
 const raw=data(), next=deleteCommitment(raw,'o3','single');
 assert.equal(next.ocorrencias.find(o=>o.id==='o3').cancelada,true);
 assert.equal(next.ocorrencias.filter(o=> !o.cancelada).length,raw.ocorrencias.length-1);
 assert.equal(raw.ocorrencias.find(o=>o.id==='o3').cancelada,undefined);
 assert.deepEqual(missingOccurrences(c,next.ocorrencias,'2026-12-27',()=> 'new'),[]);
 validateBackup(makeBackup(next));
});
test('excluir compromisso inteiro remove todas as ocorrências sem pagamentos, inclusive as passadas',()=>{
 const raw=data(),next=deleteCommitment(raw,'o3','all');
 assert.ok(!next.compromissos.some(x=>x.id==='c1'));
 assert.ok(next.ocorrencias.every(o=>o.compromissoId==='c2'));
 assert.equal(next.ocorrencias.length,4);
 validateBackup(makeBackup(next));
});
test('excluir toda a série preserva pagamentos integral e parcial e encerra recorrência',()=>{
 const raw=data();raw.pagamentos=[{id:'p1',ocorrenciaId:'o1',valor:4090,data:'2026-12-06'},{id:'p2',ocorrenciaId:'o2',valor:100,data:'2026-12-13'}];
 const next=deleteCommitment(raw,'o3','all');
 const kept=next.compromissos.find(x=>x.id==='c1');
 assert.equal(kept.ativo,false);
 assert.deepEqual(next.ocorrencias.filter(o=>o.compromissoId==='c1').map(o=>o.id),['o1','o2']);
 assert.deepEqual(next.pagamentos,raw.pagamentos);
 assert.deepEqual(missingOccurrences(kept,next.ocorrencias,'2027-12-31',()=> 'new'),[]);
 validateBackup(makeBackup(next));
});
test('uma conta com pagamento não pode ser excluída individualmente',()=>{
 const raw=data();raw.pagamentos=[{id:'p1',ocorrenciaId:'o1',valor:100,data:'2026-12-06'}];
 assert.throws(()=>deleteCommitment(raw,'o1','single'),/pagamentos/);
});
test('conta única sem pagamento é removida por inteiro',()=>{
 const unique={...c,recorrencia:'unica'};
 const raw={compromissos:[unique],ocorrencias:missingOccurrences(unique,[],'2026-12-27',()=> 'o1'),pagamentos:[]};
 assert.deepEqual(deleteCommitment(raw,'o1','single'),{compromissos:[],ocorrencias:[],pagamentos:[]});
});
test('diálogo oferece escolha na recorrência e protege ocorrência com pagamento',()=>{
 const item={id:'o1',nome:'<script>',vencimento:'2026-12-06',pagamentos:[]};
 const html=deleteHtml(item,c,0);
 assert.match(html,/data-act="delete-single"/);
 assert.match(html,/data-act="delete-all"/);
 assert.match(html,/&lt;script&gt;/);
 assert.doesNotMatch(deleteHtml({...item,pagamentos:[{}]},c,1),/data-act="delete-single"/);
 assert.doesNotMatch(deleteHtml(item,{...c,recorrencia:'unica'},0),/data-act="delete-all"/);
});
