const preset={hour:8,lead:1,closing:true,upcoming:true,due:true,overdue:true,details:false};
export const pushState={available:false,active:false,ready:false,preferences:{...preset},publicKey:null,message:''};
export const supported=()=>isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
function registration() {
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('O aplicativo ainda não está pronto. Atualize e tente de novo.')),10000);
    navigator.serviceWorker.ready.then(r=>{clearTimeout(timer);resolve(r);},e=>{clearTimeout(timer);reject(e);});
  });
}
function keyBytes(key){
  return Uint8Array.from(atob(key.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-key.length%4)%4)),c=>c.charCodeAt(0));
}
export async function readPush(cloud){
  pushState.ready=false;pushState.active=false;pushState.preferences={...preset};pushState.message='';
  if(!supported()){pushState.message='No iPhone, adicione o FinAlert à Tela de Início e abra pelo ícone. Requer iOS 16.4 ou mais recente.';return;}
  const config=await cloud.request('notifications/config');
  pushState.available=config.available;pushState.publicKey=config.publicKey;
  if(!config.available){pushState.message='As notificações estão indisponíveis no momento. Tente novamente mais tarde.';return;}
  const reg=await registration(), sub=await reg.pushManager.getSubscription();
  if(sub){
    const status=await cloud.request('notifications/status','POST',{endpoint:sub.endpoint});
    pushState.active=status.active;pushState.preferences=status.preferences;
  }
  pushState.ready=true;
  if(Notification.permission==='denied')pushState.message='Permissão bloqueada. Altere as notificações nas configurações do dispositivo.';
}
export async function enablePush(cloud,prefs){
  if(!supported()||!pushState.ready||!pushState.publicKey)throw Error('Abra o aplicativo pela tela inicial para ativar as notificações.');
  const result=await Notification.requestPermission();
  if(result!=='granted')throw Error('Permissão para notificações não concedida.');
  const reg=await registration();
  let sub=await reg.pushManager.getSubscription();
  if(sub&&!pushState.active){await sub.unsubscribe();sub=null;}
  sub ||= await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:keyBytes(pushState.publicKey)});
  const data=await cloud.request('notifications/subscription','PUT',{subscription:sub.toJSON(),preferences:prefs});
  pushState.active=data.active;pushState.preferences=data.preferences;pushState.message='Preferências salvas.';
}
export async function disablePush(cloud){
  if(!supported())return;
  const reg=await navigator.serviceWorker.getRegistration();const sub=await reg?.pushManager.getSubscription();
  if(sub){
    // Cancela localmente mesmo que o servidor esteja indisponível.
    const endpoint=sub.endpoint;
    await sub.unsubscribe();
    try{await cloud.request('notifications/disable','POST',{endpoint});}finally{pushState.active=false;}
  }
  pushState.active=false;pushState.message='Notificações desativadas neste dispositivo.';
}
// Evita manter a inscrição de outra conta quando a sessão anterior expirou.
export async function detachForeignPush(cloud){
  if(!supported())return;
  try{
    const reg=await navigator.serviceWorker.getRegistration();
    const sub=await reg?.pushManager.getSubscription();
    if(sub){const result=await cloud.request('notifications/status','POST',{endpoint:sub.endpoint});if(!result.active)await sub.unsubscribe();}
  }catch{/* Não impede o acesso ao painel se o serviço de push estiver indisponível. */}
}
export async function testPush(cloud){
  const sub=await (await registration()).pushManager.getSubscription();
  if(!sub)throw Error('Ative as notificações neste dispositivo.');
  await cloud.request('notifications/test','POST',{endpoint:sub.endpoint});
  pushState.message='Teste enviado. Confira as notificações do dispositivo.';
}
export function pushHtml(esc){
  const p=pushState.preferences;
  const check=(k,label)=>'<label class="push-check"><input type="checkbox" name="'+k+'" '+(p[k]?'checked':'')+'> '+label+'</label>';
  return '<section class="panel"><h2>Notificações</h2><p role="status">'+esc(pushState.message||(!pushState.ready?'Carregando disponibilidade…':pushState.active?'Ativas neste dispositivo.':'Desativadas neste dispositivo.'))+'</p>'+
    (pushState.ready?'<form id="push-form"><label>Horário aproximado (Brasília)<select name="hour">'+Array.from({length:13},(_,i)=>i+8).map(h=>'<option value="'+h+'" '+(h===p.hour?'selected':'')+'>'+String(h).padStart(2,'0')+':00</option>').join('')+'</select></label>'+
    '<label>Antecedência<select name="lead">'+[1,2,3,5,7].map(d=>'<option value="'+d+'" '+(d===p.lead?'selected':'')+'>'+d+' dia(s)</option>').join('')+'</select></label>'+
    check('closing','Fechamento previsto')+check('upcoming','Vencimento próximo')+check('due','Vencimento hoje')+check('overdue','Conta atrasada (assim que identificada)')+check('details','Mostrar nomes das contas na notificação')+
    '<p><small>Os avisos de atraso independem do horário escolhido. Os demais respeitam o horário. As datas são cadastradas por você e os envios podem sofrer atrasos.</small></p><div class="settings-actions"><button type="submit">'+(pushState.active?'Salvar preferências':'Ativar neste dispositivo')+'</button>'+(pushState.active?'<button type="button" data-act="push-test">Testar</button><button type="button" data-act="push-disable">Desativar</button>':'')+'</div></form>':'')+'</section>';
}
