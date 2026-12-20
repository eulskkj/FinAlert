import webpush from 'web-push';
import { createHash, timingSafeEqual, randomUUID } from 'node:crypto';
import { defaults, preferences, clock, eligibleAlerts, message } from './notification-rules.js';
const hash = s=>createHash('sha256').update(s).digest('hex');
const json = value=>typeof value==='string'?JSON.parse(value):value;
const env = process.env;
const testTimes = new Map();
let configured = false;
if(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && env.VAPID_SUBJECT){
  try { webpush.setVapidDetails(env.VAPID_SUBJECT,env.VAPID_PUBLIC_KEY,env.VAPID_PRIVATE_KEY); configured=true; }
  catch { console.error('Chaves de notificação inválidas.'); }
}
const wrap = fn=>(req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next);
export function allowedEndpoint(value){
  if(typeof value!=='string'||value.length>2048) return false;
  try{
    const u=new URL(value), host=u.hostname;
    return u.protocol==='https:' && !u.username && !u.password && !u.port && !u.hash &&
      (host==='fcm.googleapis.com'||host==='updates.push.services.mozilla.com'||host.endsWith('.push.apple.com')||host.endsWith('.notify.windows.com')||host.endsWith('.wns.windows.com'));
  }catch{return false;}
}
function subscription(value){
  if(!allowedEndpoint(value?.endpoint)) throw Error('Servidor de notificações não suportado.');
  const {p256dh,auth}=value.keys||{};
  if(typeof p256dh!=='string'||typeof auth!=='string'||! /^[A-Za-z0-9_-]{87}$/.test(p256dh)||! /^[A-Za-z0-9_-]{22}$/.test(auth))
    throw Error('Inscrição inválida.');
  return {endpoint:value.endpoint,keys:{p256dh,auth}};
}
function authorized(req){
  const expected=env.NOTIFICATION_CRON_SECRET;
  const received=req.get('authorization')||'';
  return typeof expected==='string'&&expected.length>=32&&timingSafeEqual(Buffer.from(hash(received)),Buffer.from(hash('Bearer '+expected)));
}
async function send(sub,payload){
  if(!allowedEndpoint(sub?.endpoint)) throw Error('Endpoint inválido.');
  await webpush.sendNotification(sub,JSON.stringify(payload),{TTL:7200,urgency:'normal',timeout:10000});
}
// Uma reserva temporária impede que o agendador e um cadastro concorrente
// emitam o mesmo aviso. Se o processo cair, a reserva expira após 15 minutos.
async function claim(pool,id,key,token){
  try{
    await pool.execute('INSERT INTO push_event_deliveries(subscription_id,event_key,claim_token,claimed_at) VALUES(?,?,?,UTC_TIMESTAMP())',[id,key,token]);
    return true;
  }catch(e){
    if(e.code!=='ER_DUP_ENTRY')throw e;
    const [r]=await pool.execute('UPDATE push_event_deliveries SET claim_token=?,claimed_at=UTC_TIMESTAMP() WHERE subscription_id=? AND event_key=? AND sent_at IS NULL AND claimed_at < DATE_SUB(UTC_TIMESTAMP(),INTERVAL 15 MINUTE)',[token,id,key]);
    return r.affectedRows===1;
  }
}
export async function runNotificationCheck(pool,{userId=null,deliver=send,now=clock}={}){
  const current=now(),stats={sent:0,failed:0,skipped:0};
  const sql='SELECT s.id,s.subscription,s.preferences,f.data FROM push_subscriptions s JOIN financial_state f ON f.user_id=s.user_id';
  const [rows]=userId?await pool.execute(sql+' WHERE s.user_id=?',[userId]):await pool.query(sql);
  for(const row of rows){
    const token=randomUUID();
    const claimed=[];
    let accepted=false;
    try{
      const p=preferences(json(row.preferences));
      const events=eligibleAlerts(json(row.data),current,p);
      for(const event of events){
        const key=hash(event.key);
        if(await claim(pool,row.id,key,token))claimed.push({...event,eventKey:key});
      }
      if(!claimed.length){stats.skipped++;continue;}
      // Um resumo dos NOVOS avisos, sem substituir as notificações anteriores.
      const tag='finalert-'+hash(claimed.map(e=>e.eventKey).sort().join(':')).slice(0,24);
      await deliver(subscription(json(row.subscription)),message(claimed,p.details,tag));
      accepted=true;
      await pool.execute('UPDATE push_event_deliveries SET sent_at=UTC_TIMESTAMP() WHERE subscription_id=? AND claim_token=? AND sent_at IS NULL',[row.id,token]);
      stats.sent++;
    }catch(e){
      if(e.statusCode===404||e.statusCode===410)await pool.execute('DELETE FROM push_subscriptions WHERE id=?',[row.id]);
      else if(claimed.length&&!accepted)await pool.execute('DELETE FROM push_event_deliveries WHERE subscription_id=? AND claim_token=? AND sent_at IS NULL',[row.id,token]);
      // Se o push foi aceito mas a confirmação no banco falhou, a reserva
      // permanece. Uma tentativa posterior pode repetir esse envio raro.
      stats.failed++;
    }
  }
  return stats;
}
export function notifyAfterSave(pool,userId){
  if(!configured)return;
  // Não atrasa a resposta do cadastro. O agendador também fará novas
  // tentativas, por isso o aviso não depende de a página ficar aberta.
  void runNotificationCheck(pool,{userId}).catch(()=>console.error('Falha na verificação de notificações após salvar.'));
}
export function installSchedule(app,pool,{ready=configured,deliver=send,now=clock}={}){
  app.post('/internal/notifications/run',wrap(async(req,res)=>{
    if(!authorized(req))return res.sendStatus(401);
    if(!ready)return res.status(503).json({message:'Web Push não configurado.'});
    res.json(await runNotificationCheck(pool,{deliver,now}));
  }));
}
export function installNotificationApi(app,pool){
  app.get('/api/notifications/config',(_req,res)=>res.json({available:configured,publicKey:configured?env.VAPID_PUBLIC_KEY:null,defaults}));
  app.post('/api/notifications/status',wrap(async(req,res)=>{
    if(!allowedEndpoint(req.body?.endpoint))return res.status(400).json({message:'Inscrição inválida.'});
    const [rows]=await pool.execute('SELECT preferences FROM push_subscriptions WHERE id=? AND user_id=?',[hash(req.body.endpoint),req.user.id]);
    res.json({active:!!rows.length,preferences:rows.length?json(rows[0].preferences):defaults});
  }));
  app.put('/api/notifications/subscription',wrap(async(req,res)=>{
    if(!configured)return res.status(503).json({message:'Notificações ainda não configuradas no servidor.'});
    let sub,p;try{sub=subscription(req.body?.subscription);p=preferences(req.body?.preferences);}catch(e){return res.status(400).json({message:e.message});}
    const id=hash(sub.endpoint);
    const [existing]=await pool.execute('SELECT user_id FROM push_subscriptions WHERE id=?',[id]);
    if(existing.length && existing[0].user_id!==req.user.id) return res.status(409).json({message:'Inscrição pertence a outra conta. Desative a inscrição no dispositivo e tente novamente.'});
    if(!existing.length){
      const [counts]=await pool.execute('SELECT COUNT(*) AS n FROM push_subscriptions WHERE user_id=?',[req.user.id]);
      if(Number(counts[0].n)>=10)return res.status(400).json({message:'Limite de 10 dispositivos por conta.'});
    }
    await pool.execute('INSERT INTO push_subscriptions(id,user_id,subscription,preferences) VALUES(?,?,?,?) ON DUPLICATE KEY UPDATE subscription=IF(user_id=VALUES(user_id),VALUES(subscription),subscription),preferences=IF(user_id=VALUES(user_id),VALUES(preferences),preferences)',[id,req.user.id,JSON.stringify(sub),JSON.stringify(p)]);
    res.json({active:true,preferences:p});
    notifyAfterSave(pool,req.user.id);
  }));
  app.post('/api/notifications/disable',wrap(async(req,res)=>{
    if(!allowedEndpoint(req.body?.endpoint))return res.status(400).json({message:'Inscrição inválida.'});
    await pool.execute('DELETE FROM push_subscriptions WHERE id=? AND user_id=?',[hash(req.body.endpoint),req.user.id]);res.json({ok:true});
  }));
  app.post('/api/notifications/test',wrap(async(req,res)=>{
    if(!configured)return res.status(503).json({message:'Notificações ainda não configuradas.'});
    if(!allowedEndpoint(req.body?.endpoint))return res.status(400).json({message:'Inscrição inválida.'});
    const id=hash(req.body.endpoint), now=Date.now(), key=req.user.id;
    for(const [k,t] of testTimes)if(now-t>=60000)testTimes.delete(k);
    if(testTimes.has(key))return res.status(429).json({message:'Aguarde um minuto para testar novamente.'});
    const [rows]=await pool.execute('SELECT subscription FROM push_subscriptions WHERE id=? AND user_id=?',[id,req.user.id]);
    if(!rows.length)return res.status(404).json({message:'Ative as notificações primeiro.'});
    testTimes.set(key,now);
    try{await send(subscription(json(rows[0].subscription)),{title:'FinAlert',body:'Notificações ativadas neste dispositivo!',tag:'finalert-test'});}
    catch(e){if([404,410].includes(e.statusCode)){await pool.execute('DELETE FROM push_subscriptions WHERE id=? AND user_id=?',[id,req.user.id]);return res.status(410).json({message:'Inscrição expirada. Desative e ative novamente.'});}return res.status(502).json({message:'Não foi possível enviar o teste. Tente novamente.'});}
    res.json({ok:true});
  }));
}
