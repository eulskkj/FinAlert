import { buildItems } from '../src/core/ledger.js';
import { addDays, missingOccurrences } from '../src/core/recurrence.js';

export const defaults = Object.freeze({ hour: 8, lead: 1, closing: true, upcoming: true, due: true, overdue: true, details: false });
export function preferences(value) {
  if (!value || !Number.isInteger(value.hour) || value.hour < 8 || value.hour > 20 ||
      !Number.isInteger(value.lead) || value.lead < 1 || value.lead > 7 ||
      ['closing','upcoming','due','overdue','details'].some(k=>typeof value[k] !== 'boolean'))
    throw Error('Preferências inválidas.');
  return Object.fromEntries(Object.keys(defaults).map(k=>[k,value[k]]));
}
export function clock(now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone:'America/Sao_Paulo', year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', hourCycle:'h23'
  }).formatToParts(now).map(p=>[p.type,p.value]));
  return { day: parts.year+'-'+parts.month+'-'+parts.day, hour:Number(parts.hour) };
}
export function alerts(data, day, prefs) {
  // Calcula também recorrências futuras se o app não foi aberto por mais de um ano.
  const existing = data.ocorrencias || [];
  const commitments = data.compromissos || [];
  const missing = commitments.flatMap(c=>{
    let n=0;
    return missingOccurrences(c, existing, addDays(day, Math.max(7,c.fechamentoOffset||0)),()=> 'notification:'+c.id+':'+n++);
  });
  const items = buildItems(commitments, [...existing,...missing], data.pagamentos||[]);
  const out=[];
  for(const item of items){
    if(item.pago) continue;
    // A chave usa compromisso + parcela, e não o ID temporário das ocorrências
    // calculadas no servidor. Uma conta nova não herda o envio de outra.
    const add=(type,kind,date)=>out.push({
      type,kind,name:item.nome,
      key:JSON.stringify([item.compromissoId,item.seq,type,item.vencimento,date])
    });
    if(prefs.closing && item.fechamento===day) add('closing','Fechamento previsto',item.fechamento);
    if(prefs.upcoming && item.vencimento===addDays(day,prefs.lead)) add('upcoming','Vence em '+prefs.lead+' dia(s)',item.vencimento);
    if(prefs.due && item.vencimento===day) add('due','Vence hoje',item.vencimento);
    if(prefs.overdue && item.vencimento<day) add('overdue','Conta atrasada',item.vencimento);
  }
  return out;
}
export function eligibleAlerts(data,current,prefs){
  // Atrasos são urgentes, inclusive na virada do dia. Os demais respeitam
  // o horário escolhido no dispositivo.
  return alerts(data,current.day,prefs).filter(e=>e.type==='overdue'||current.hour>=prefs.hour);
}
export function message(events, details, tag='finalert'){
  const late=events.every(e=>e.type==='overdue');
  const title=late ? (events.length===1?'FinAlert · Conta atrasada':'FinAlert · '+events.length+' contas atrasadas') : 'FinAlert · '+events.length+(events.length===1?' lembrete':' lembretes');
  const body=details ? events.slice(0,3).map(a=>a.kind+': '+a.name).join(' • ')+(events.length>3?' • e mais '+(events.length-3):'') : late?'Você tem pagamento(s) em atraso. Abra o FinAlert.':'Você tem compromissos financeiros para conferir. Abra o FinAlert.';
  return {title, body:body.slice(0,500), tag};
}
