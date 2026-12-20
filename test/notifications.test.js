import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults, preferences, clock, alerts, eligibleAlerts, message } from '../server/notification-rules.js';
import { allowedEndpoint, installSchedule, runNotificationCheck } from '../server/notifications.js';
const c={id:'c1',nome:'Spotify',valor:4090,categoria:'assinaturas',recorrencia:'mensal',inicio:'2026-12-18',ativo:true,variavel:false,descricao:'',observacoes:'',parcelas:null,fechamentoOffset:3};
const occurrence={id:'o1',compromissoId:'c1',seq:0,valor:4090,vencimento:'2026-12-18',fechamento:'2026-12-15'};
const data={compromissos:[c],ocorrencias:[occurrence],pagamentos:[]};
test('preferências completas e limites',()=>{
 assert.deepEqual(preferences(defaults),defaults);
 assert.throws(()=>preferences({...defaults,hour:7}));
 assert.throws(()=>preferences({...defaults,lead:8}));
 assert.throws(()=>preferences({...defaults,details:'true'}));
});
test('relógio usa Brasília mesmo depois da meia-noite UTC',()=>{
 assert.deepEqual(clock(new Date('2026-12-20T01:00Z')),{day:'2026-12-19',hour:22});
});
test('fechamento informado, antecedência, vencimento e atraso de um dia',()=>{
 for(const [day,kind] of [['2026-12-15','Fechamento previsto'],['2026-12-17','Vence em 1 dia(s)'],['2026-12-18','Vence hoje'],['2026-12-19','Conta atrasada']])
   assert.deepEqual(alerts(data,day,defaults).map(({kind,name})=>({kind,name})),[{kind,name:'Spotify'}]);
 assert.equal(alerts(data,'2026-12-20',defaults)[0].type,'overdue');
});
test('sem avisos de conta quitada ou ocorrência cancelada',()=>{
 const paid={...data,pagamentos:[{id:'p1',ocorrenciaId:'o1',valor:4090,data:'2026-12-14'}]};
 assert.deepEqual(alerts(paid,'2026-12-18',defaults),[]);
 assert.deepEqual(alerts({...data,ocorrencias:[{...occurrence,cancelada:true}]},'2026-12-18',defaults),[]);
 assert.deepEqual(alerts(data,'2026-12-18',{...defaults,due:false}),[]);
});
test('pagamento parcial não cancela os avisos; nova recorrência não exige abrir app',()=>{
 assert.equal(alerts({...data,pagamentos:[{id:'p',ocorrenciaId:'o1',valor:100,data:'2026-12-17'}]},'2026-12-18',defaults).length,1);
 assert.ok(alerts(data,'2027-12-18',defaults).some(e=>e.type==='due'&&e.name==='Spotify'));
 assert.ok(!alerts({...data,compromissos:[{...c,ativo:false}]},'2027-12-18',defaults).some(e=>e.type==='due'));
});
test('privacidade do resumo e lista de servidores permitidos',()=>{
 const events=alerts(data,'2026-12-18',defaults);
 assert.ok(!message(events,false).body.includes('Spotify'));
 assert.ok(message(events,true).body.includes('Spotify'));
 for(const value of ['https://fcm.googleapis.com/test','https://web.push.apple.com/test','https://updates.push.services.mozilla.com/test'])assert.ok(allowedEndpoint(value));
 for(const value of ['http://fcm.googleapis.com/test','https://fcm.googleapis.com.evil.example/test','https://127.0.0.1/test','https://web.push.apple.com:8080/test','https://abc@web.push.apple.com/test'])assert.equal(allowedEndpoint(value),false);
});

function fakePool(row){
  const records=new Map();
  const pool={query:async()=>[[row]],execute:async(sql,args)=>{
    if(sql.startsWith('SELECT'))return [[row]];
    if(sql.startsWith('INSERT')){
      const [id,key,token]=args;
      if(records.has(key))throw Object.assign(Error('dup'),{code:'ER_DUP_ENTRY'});
      records.set(key,{id,token,sent:false});return [{affectedRows:1}];
    }
    if(sql.startsWith('UPDATE push_event_deliveries SET claim_token'))return [{affectedRows:0}];
    if(sql.startsWith('UPDATE push_event_deliveries SET sent_at')){
      for(const record of records.values())if(record.token===args[1])record.sent=true;
      return [{affectedRows:1}];
    }
    if(sql.startsWith('DELETE FROM push_event_deliveries')){
      for(const [key,record] of records)if(record.token===args[1]&&!record.sent)records.delete(key);
      return [{affectedRows:1}];
    }
    throw Error('SQL não previsto');
  }};
  return {pool,records};
}
const rowFor=()=>({id:'s1',subscription:{endpoint:'https://fcm.googleapis.com/example',keys:{p256dh:'a'.repeat(87),auth:'a'.repeat(22)}},preferences:defaults,data:structuredClone(data)});
test('agendamento exige segredo e não repete o mesmo aviso',async()=>{
 const old=process.env.NOTIFICATION_CRON_SECRET;process.env.NOTIFICATION_CRON_SECRET='a'.repeat(64);
 try{
  let handler, deliveries=0;
  const app={post:(path,cb)=>{assert.equal(path,'/internal/notifications/run');handler=cb;}};
  const {pool}=fakePool(rowFor());
  installSchedule(app,pool,{ready:true,deliver:async()=>{deliveries++;},now:()=>({day:'2026-12-18',hour:8})});
  async function call(secret){
    let result={};const res={sendStatus:code=>{result.code=code;},json:body=>{result=body;}};
    await handler({get:()=>secret},res,e=>{throw e;});return result;
  }
  assert.equal((await call('wrong')).code,401);
  assert.equal((await call('Bearer '+'a'.repeat(64))).sent,1);
  assert.equal((await call('Bearer '+'a'.repeat(64))).skipped,1);
  assert.equal(deliveries,1);
 }finally{if(old===undefined)delete process.env.NOTIFICATION_CRON_SECRET;else process.env.NOTIFICATION_CRON_SECRET=old;}
});
test('nova conta no mesmo dia gera aviso independente; repetição não dispara',async()=>{
 const row=rowFor(),{pool}=fakePool(row),messages=[];
 const options={userId:'u1',now:()=>({day:'2026-12-20',hour:0}),deliver:async(_sub,msg)=>messages.push(msg)};
 assert.equal((await runNotificationCheck(pool,options)).sent,1);
 assert.equal((await runNotificationCheck(pool,options)).skipped,1);
 row.data.compromissos.push({...c,id:'c2',nome:'Claro'});
 row.data.ocorrencias.push({...occurrence,id:'o2',compromissoId:'c2'});
 assert.equal((await runNotificationCheck(pool,options)).sent,1);
 assert.equal((await runNotificationCheck(pool,options)).skipped,1);
 assert.equal(messages.length,2);
 assert.notEqual(messages[0].tag,messages[1].tag);
 assert.match(messages[1].title,/atrasada/);
});
test('atraso ignora horário, vencimento e antecedência respeitam horário',()=>{
 assert.equal(eligibleAlerts(data,{day:'2026-12-18',hour:0},defaults).length,0);
 assert.equal(eligibleAlerts(data,{day:'2026-12-20',hour:0},defaults)[0].type,'overdue');
 assert.equal(eligibleAlerts(data,{day:'2026-12-20',hour:0},{...defaults,overdue:false}).length,0);
 assert.equal(eligibleAlerts(data,{day:'2026-12-18',hour:8},defaults)[0].type,'due');
});
test('atraso antigo permanece elegível até envio; falha libera nova tentativa',async()=>{
 const row=rowFor(),{pool}=fakePool(row);
 const base={now:()=>({day:'2026-12-25',hour:14})};
 assert.equal((await runNotificationCheck(pool,{...base,deliver:async()=>{throw Error('timeout');}})).failed,1);
 assert.equal((await runNotificationCheck(pool,{...base,deliver:async()=>{}})).sent,1);
 assert.equal((await runNotificationCheck(pool,{...base,deliver:async()=>{}})).skipped,1);
});
test('duas execuções simultâneas não enviam o mesmo aviso',async()=>{
 const {pool}=fakePool(rowFor());let n=0;
 const opts={now:()=>({day:'2026-12-20',hour:0}),deliver:async()=>{n++;}};
 await Promise.all([runNotificationCheck(pool,opts),runNotificationCheck(pool,opts)]);
 assert.equal(n,1);
});
