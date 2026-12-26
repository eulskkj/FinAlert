import './styles.css';
import { pushState, readPush, enablePush, disablePush, testPush, pushHtml, detachForeignPush } from './core/push.js';
import { authHtml, authError, passwordField, togglePassword } from './ui/auth.js';
let authMode='login';
import { Cloud, configured, emptyData, decide, canonical } from './core/cloud.js';
const cloud = configured ? new Cloud() : null;
let cloudMessage = '';
let baselineMemory = null;
let recoveryCode = '';
let unsynced = false;
let syncProblem = null;
addEventListener('beforeunload',e=>{if(unsynced){e.preventDefault();e.returnValue='';}});
const baselineKey = () => 'finalert:baseline:'+cloud.session.user.id;
async function syncCloud() {
  if (!cloud?.session) return;
  try {
    const remote = await cloud.read();
    const data = validateBackup(makeBackup(remote.data));
    const local = await loadAll();
    const stored = baselineMemory ? JSON.stringify(baselineMemory) : localStorage.getItem(baselineKey());
    const baseline = stored ? JSON.parse(stored) : {data:emptyData(),revision:null};
    const decision = decide(local,baseline,remote.revision);
    if (decision === 'conflict') throw Object.assign(Error('Alterações em outro dispositivo.'),{status:409});
    const result = decision === 'push' ? await cloud.write(validateBackup(makeBackup(local)),baseline.revision) : {data,revision:remote.revision};
    if (decision === 'pull' && canonical(local)!==canonical(result.data)) restoreAll(result.data);
    baselineMemory=result; clearLegacyAccount(cloud.session.user.id); localStorage.removeItem(baselineKey()); unsynced=false;
    syncProblem = null;
    return true;
  } catch(e) { unsynced=true; syncProblem=e.status===409?'conflict':'connection'; return false; }
}
function cloudHtml(){
  return `<section class="panel"><h2>Minha conta</h2><p>${esc(cloud.session.user.email||'Conta conectada')}</p>
  <details ${recoveryCode||cloudMessage?'open':''}><summary>Segurança e recuperação</summary><p>Gere um código de recuperação e guarde-o em um lugar seguro. Gerar outro invalida o anterior.</p><form id="recovery-code-form">${passwordField({label:'Senha atual'})}<button>Gerar código</button></form>${cloudMessage?`<p role="status">${esc(cloudMessage)}</p>`:''}${recoveryCode?`<p role="status" class="recovery-code">${esc(recoveryCode)}</p>`:''}</details>
  <details><summary>Cópia de segurança</summary><div class="settings-actions"><button data-act="backup">Salvar uma cópia</button><button data-act="restore">Restaurar uma cópia</button><button data-act="csv">Exportar pagamentos</button><input hidden id="backup-file" type="file" accept=".json,application/json"></div></details>
  <div class="settings-actions"><button class="danger" data-act="logout">Sair da conta</button></div></section>`;
}
function saveWarningHtml(){
  const conflict=syncProblem==='conflict';
  return `<section class="panel" role="alert"><strong>${conflict?'Você tem alterações em outro dispositivo':'Não foi possível salvar suas alterações'}</strong><p>${conflict?'Salve uma cópia antes de carregar os dados da sua conta.':'Verifique sua conexão e tente novamente. Mantenha esta página aberta até salvar.'}</p><div class="settings-actions"><button data-act="sync">Tentar novamente</button><button data-act="backup">Salvar uma cópia</button>${conflict?'<button data-act="pull-cloud">Carregar dados da conta</button>':''}</div></section>`;
}

import { validateBackup, makeBackup, csvPayments } from './core/backup.js';
import { loadAll, upsert, addOccurrences, removeWhere, newId, restoreAll, setScope, clearLegacyAccount } from './core/storage.js';
import { CATEGORIES, categoryOptions, customCategory, categoryValid, catOf, fmtBRL, fmtDate, fromCents, toCents, todayISO, daysBetween, getStatus, summarize, byCategory, upcoming, inMonth, monthLabel, monthShort, shiftMonth, fieldErrors, validDate } from './core/finance.js';
import { addDays, horizonFor, missingOccurrences, isDuplicateCommitment, withCommitment } from './core/recurrence.js';
import { buildItems, forecast, calendarGrid, paymentError, snapshot, canDeleteOccurrence, editableOccurrence } from './core/ledger.js';
import { deleteCommitment } from './core/deletion.js';
import { card, empty, esc, itemRow, formHtml, payFormHtml, deleteHtml } from './ui/components.js';

const state = { view: 'dash', ym: todayISO().slice(0, 7), filter: 'todos', query: '', category: '', sel: todayISO(), raw: {}, items: [], busy: false };
const $ = (s) => document.querySelector(s);
const categories = () => categoryOptions([...(state.raw.compromissos||[]).map(c=>c.categoria),...state.items.map(i=>i.categoria)]);
const FILTERS = { todos: 'Todos', pendentes: 'Pendentes', vencidos: 'Atrasados', pagos: 'Pagos' };

const monthBar = () => `<div class="monthbar"><button data-act="prev" aria-label="Mês anterior">‹</button><h1>${monthLabel(state.ym)}</h1><button data-act="next" aria-label="Próximo mês">›</button></div>`;
const bars = (rows, max) => rows.map(([l, v, c]) => `<div class="cat"><span>${esc(l)}</span><div class="bar"><i style="width:${(v / max) * 100}%;${c ? `background:${c}` : ''}"></i></div><b>${fmtBRL(v)}</b></div>`).join('');

function dashHtml() {
  const t = todayISO(), s = summarize(state.items, state.ym, t);
  const cats = byCategory(state.items, state.ym), up = upcoming(state.items, t);
  const fc = forecast(state.items, t.slice(0, 7));
  return `${monthBar()}
  <section class="cards">${card('Total do mês', s.total)}${card('Pago', s.pago, 'pago')}${card('Pendente', s.pendente, 'proximo')}${card('Atrasado', s.atrasado, 'vencido')}</section>
  <section class="panel"><h2>Concluído · ${s.percent}%</h2><div class="bar"><i style="width:${s.percent}%"></i></div></section>
  <section class="panel"><h2>Próximos vencimentos</h2>${up.length ? `<ul class="list">${up.map((i) => itemRow(i, t)).join('')}</ul>` : empty('Nenhum vencimento pendente.')}</section>
  <section class="panel"><h2>Previsão · próximos 6 meses</h2>${bars(fc.map((f) => [monthShort(f.ym), f.total]), Math.max(...fc.map((f) => f.total), 1))}</section>
  <section class="panel"><h2>Por categoria</h2>${cats.length ? bars(cats.map((c) => [c.cat.nome, c.total, c.cat.cor]), Math.max(cats[0].total, 1)) : empty('Sem dados neste mês.')}</section>`;
}

function listHtml() {
  const t = todayISO();
  const f = { todos: () => true, pendentes: (i) => ['pendente', 'proximo', 'parcial'].includes(getStatus(i, t)), vencidos: (i) => getStatus(i, t) === 'vencido', pagos: (i) => i.pago }[state.filter];
  const q = state.query.trim().toLocaleLowerCase('pt-BR');
  const rows = inMonth(state.items, state.ym).filter(f).filter(i => (!state.category || i.categoria === state.category) && (!q || [i.nome,i.descricao,i.observacoes].some(v=>String(v||'').toLocaleLowerCase('pt-BR').includes(q)))).sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  return `${monthBar()}
  <div class="searchtools"><input id="search" type="search" aria-label="Buscar conta" placeholder="Buscar conta…" value="${esc(state.query)}"><select id="category-filter" aria-label="Filtrar categoria"><option value="">Todas as categorias</option>${categories().map(c=>`<option value="${esc(c.id)}" ${state.category===c.id?'selected':''}>${esc(c.nome)}</option>`).join('')}</select></div>
  <div class="chips">${Object.entries(FILTERS).map(([k, v]) => `<button data-act="filter" data-id="${k}" class="${state.filter === k ? 'on' : ''}">${v}</button>`).join('')}</div>
  <div id="results">${rows.length ? `<ul class="list panel">${rows.map((i) => itemRow(i, t)).join('')}</ul>` : empty('Nenhum compromisso encontrado.')}</div>`;
}

function calHtml() {
  const t = todayISO(), ev = {};
  for (const i of state.items) {
    (ev[i.vencimento] ??= []).push({ i, f: 0 });
    if (i.fechamento) (ev[i.fechamento] ??= []).push({ i, f: 1 });
  }
  const cells = calendarGrid(state.ym).map((iso) => {
    if (!iso) return '<span></span>';
    const dots = (ev[iso] || []).slice(0, 4).map((x) => `<b class="d ${x.f ? 'f' : getStatus(x.i, t)}"></b>`).join('');
    return `<button data-act="day" data-id="${iso}" class="day${iso === state.sel ? ' sel' : ''}${iso === t ? ' today' : ''}">${+iso.slice(8)}<em>${dots}</em></button>`;
  }).join('');
  const sel = ev[state.sel] || [];
  const row = (x) => x.f
    ? `<li class="row"><span class="dot" style="background:var(--warn)"></span><div class="grow"><strong>${esc(x.i.nome)}</strong><small>Fechamento da fatura</small></div></li>`
    : itemRow(x.i, t);
  return `${monthBar()}<div class="cal">${[...'DSTQQSS'].map((d) => `<small>${d}</small>`).join('')}${cells}</div>
  <section class="panel"><h2>${fmtDate(state.sel)}</h2>${sel.length ? `<ul class="list">${sel.map(row).join('')}</ul>` : empty('Nada neste dia.')}</section>`;
}

function histHtml() {
  const ps = state.items.flatMap((i) => i.pagamentos.map((p) => ({ p, i }))).filter((x) => x.p.data.startsWith(state.ym)).sort((a, b) => b.p.data.localeCompare(a.p.data));
  const tot = ps.reduce((s, x) => s + x.p.valor, 0);
  const row = ({ p, i }) => `<li class="row"><span class="dot" style="background:${catOf(i.categoria).cor}"></span>
    <div class="grow"><strong>${esc(i.nome)}</strong><small>${fmtDate(p.data)}${i.parcela ? ` · parcela ${i.parcela}/${esc(i.parcelas)}` : ''}${p.antecipado ? ' · antecipado' : ''}${p.quitar === false && i.variavel || p.valor < i.valor ? ' · parcial' : ''}</small></div>
    <div class="amt">${fmtBRL(p.valor)}</div><div class="acts"><button data-act="delpay" data-id="${p.id}">Desfazer</button></div></li>`;
  return `${monthBar()}<section class="panel"><h2>Pago no mês · ${fmtBRL(tot)}</h2>${ps.length ? `<ul class="list">${ps.map(row).join('')}</ul>` : empty('Nenhum pagamento neste mês.')}</section>`;
}

const theme = () => localStorage.getItem('finalert:theme') || 'auto';
function applyTheme() { document.documentElement.dataset.theme = theme(); }
function settingsHtml() { return `<h1>Ajustes</h1>${cloudHtml()}${pushHtml(esc)}<section class="panel"><h2>Aparência</h2><label>Tema <select id="theme-select">${[['auto','Sistema'],['light','Claro'],['dark','Escuro']].map(([k,v])=>`<option value="${k}" ${theme()===k?'selected':''}>${v}</option>`).join('')}</select></label></section><small>FinAlert · v0.8.3</small>`; }
function download(name, content, type) { const url=URL.createObjectURL(new Blob([content],{type})); const a=document.createElement('a'); a.href=url; a.download=name; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000); }
let toastTimer;
function toast(message) { let el=$('#toast'); if(!el){el=document.createElement('div'); el.id='toast'; el.setAttribute('role','status'); document.body.append(el);} el.textContent=message; el.hidden=false; clearTimeout(toastTimer); toastTimer=setTimeout(()=>el.hidden=true,3000); }
const VIEWS = { dash: dashHtml, list: listHtml, cal: calHtml, hist: histHtml, settings: settingsHtml };
const NAV = [['dash', '▦', 'Painel'], ['list', '☰', 'Contas'], ['cal', '▣', 'Agenda'], ['hist', '↺', 'Histórico'], ['settings','⚙','Ajustes']];
const navHtml = () => `<nav><b class="brand">Fin<span>Alert</span></b>
  ${NAV.map(([k, i, l]) => `<button data-act="nav" data-id="${k}" class="${state.view === k ? 'on' : ''}" ${state.view===k?'aria-current="page"':''}><i>${i}</i>${l}</button>`).join('')}
  <button data-act="new" class="add"><i>＋</i>Novo</button></nav>`;
const render = () => { if(!cloud?.session){ $('#app').innerHTML=authHtml(authMode,cloudMessage); return; } $('#app').innerHTML = navHtml() + `<main>${unsynced ? saveWarningHtml() : ''}${VIEWS[state.view]()}</main>`; };

// Carrega dados, gera ocorrências recorrentes que faltam (sem duplicar) e redesenha.
async function load() {
  if(!cloud?.session){state.raw={};state.items=[];render();return;}
  await syncCloud();
  let raw = await loadAll();
  const h = horizonFor(todayISO(), state.ym);
  const add = raw.compromissos.flatMap((c) => missingOccurrences(c, raw.ocorrencias, h, newId));
  if (add.length) { await addOccurrences(add); await syncCloud(); raw = await loadAll(); }
  state.raw = raw;
  state.items = buildItems(raw.compromissos, raw.ocorrencias, raw.pagamentos);
  if (!state.sel.startsWith(state.ym)) state.sel = todayISO().startsWith(state.ym) ? todayISO() : `${state.ym}-01`;
  render();
}

function openForm(itemId) {
  const it = state.items.find((x) => x.id === itemId), c = it && state.raw.compromissos.find((x) => x.id === it.compromissoId);
  const v = c ? { ...c, vencimento: c.inicio, fechamento: c.fechamentoOffset != null ? addDays(c.inicio, -c.fechamentoOffset) : '' } : {};
  $('#dlg').innerHTML = `<div class="sheet"><h2>${c ? 'Editar' : 'Novo'} compromisso</h2>${formHtml(v, todayISO(), !!c && c.recorrencia !== 'unica',categories())}</div>`;
  $('#dlg').showModal();
}
function openPay(item) {
  $('#dlg').innerHTML = `<div class="sheet"><h2>${item.vencimento > todayISO() ? 'Antecipar' : 'Registrar'} pagamento</h2>${payFormHtml(item, todayISO())}</div>`;
  $('#dlg').showModal();
}

async function saveCommitment(form) {
  const fd = Object.fromEntries(new FormData(form));
  const old = state.raw.compromissos.find((c) => c.id === fd.recordId);
  const rec = old ? old.recorrencia : fd.recorrencia;
  const inicio = old && rec !== 'unica' ? old.inicio : fd.vencimento;
  const data = {
    ativo: true, criadoEm: new Date().toISOString(), ...old,
    id: old ? old.id : newId(), nome: (fd.nome || '').trim(), descricao: (fd.descricao || '').trim(), valor: toCents(fd.variavel && !fd.valor?.trim() ? '0' : fd.valor),
    variavel: !!fd.variavel, categoria: fd.categoria==='__custom'?customCategory(fd.customCategory):fd.categoria, recorrencia: rec, inicio,
    parcelas: rec === 'parcelado' ? (old ? old.parcelas : Number(fd.parcelas)) : null,
    fechamentoOffset: validDate(fd.fechamento) && validDate(inicio) ? daysBetween(fd.fechamento, inicio) : null, observacoes: (fd.observacoes || '').trim(),
  };
  const errs = fieldErrors({ ...data, vencimento: inicio, fechamento: fd.fechamento });
  if(fd.categoria==='__custom'&&!categoryValid(data.categoria)){delete errs.categoria;errs.customCategory='Informe uma categoria válida de até 40 caracteres.';}
  if (Object.keys(errs).length) return errs;
  if (isDuplicateCommitment(state.raw.compromissos, data)) return 'Compromisso idêntico já cadastrado.';
  if (old && rec === 'unica' && state.raw.ocorrencias.some(o => o.compromissoId === old.id && !canDeleteOccurrence(o, state.raw.pagamentos))) return 'Desfaça os pagamentos antes de editar esta conta única.';
  const next = await loadAll();
  if (old) { // edição: só ocorrências futuras sem pagamento (recorrentes) preservam o histórico
    const t = todayISO();
    next.ocorrencias = next.ocorrencias.map((o) => {
        if (o.compromissoId !== data.id || !editableOccurrence(o, next.pagamentos, t, rec !== 'unica')) return o;
        const v = rec === 'unica' ? inicio : o.vencimento;
        return { ...o, snapshot: snapshot(data), valor: data.valor, vencimento: v, fechamento: data.fechamentoOffset != null ? addDays(v, -data.fechamentoOffset) : '' };
      });
  }
  restoreAll(validateBackup(makeBackup(withCommitment(next, data, horizonFor(todayISO(), inicio.slice(0,7)), newId))));
  if (!old) {state.view = 'list'; state.filter = 'todos'; state.query = ''; state.category = '';}
  if (!old || rec === 'unica') state.ym = inicio.slice(0, 7);
  return '';
}

async function savePayment(form) {
  const fd = Object.fromEntries(new FormData(form));
  const it = state.items.find((i) => i.id === fd.recordId), valor = toCents(fd.valor);
  const err = paymentError(it, valor, fd.data);
  if (err) return !validDate(fd.data) || fd.data > todayISO() ? {data: err} : {valor: err};
  await upsert('pagamentos', { id: newId(), ocorrenciaId: it.id, valor, data: fd.data, antecipado: fd.data < it.vencimento, quitar: !!(it.variavel && fd.quitar) });
  return '';
}

function openDelete(item) {
  if(!item)return;
  const c=state.raw.compromissos.find(x=>x.id===item.compromissoId);
  if(!c)return;
  const paid=new Set(state.raw.pagamentos.map(p=>p.ocorrenciaId));
  const count=state.raw.ocorrencias.filter(o=>o.compromissoId===c.id&&paid.has(o.id)).length;
  $('#dlg').innerHTML=deleteHtml(item,c,count);
  $('#dlg').showModal();
}
async function removeItem(item, mode) {
  if(!item)throw Error('Conta indisponível.');
  const next=deleteCommitment(await loadAll(),item.id,mode);
  restoreAll(validateBackup(makeBackup(next)));
  $('#dlg').close();
  await load();
  const keptHistory=mode==='all'&&next.compromissos.some(c=>c.id===item.compromissoId);
  toast(unsynced?'Não foi possível salvar a exclusão. Tente novamente.':keptHistory?'Repetição encerrada. Histórico preservado.':mode==='all'?'Compromisso excluído.':'Conta excluída.');
}

async function endRecurrence(id) {
  const c = state.raw.compromissos.find((x) => x.id === id);
  if (!confirm('Encerrar? Ocorrências futuras sem pagamento serão removidas; o histórico é mantido.')) return;
  const t = todayISO(), paid = new Set(state.raw.pagamentos.map((p) => p.ocorrenciaId));
  await upsert('compromissos', { ...c, ativo: false });
  await removeWhere('ocorrencias', (o) => o.compromissoId === id && o.vencimento >= t && !paid.has(o.id));
  $('#dlg').close();
}

document.addEventListener('click', async (e) => {
  if (e.target.id === 'dlg') return $('#dlg').close();
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const { act, id } = b.dataset, item = state.items.find((x) => x.id === id);
  if (act === 'toggle-password') return togglePassword(b);
  if (state.busy) return;
  if (act === 'auth-mode' && !cloud?.session) {authMode=id;cloudMessage='';render();return;}
  if (!cloud?.session) return;
  if (act === 'backup') return download('finalert-backup-'+todayISO()+'.json',JSON.stringify(makeBackup(state.raw),null,2),'application/json');
  if (act === 'csv') return download('finalert-pagamentos.csv',csvPayments(state.items),'text/csv;charset=utf-8');
  if (act === 'restore') return $('#backup-file').click();
  if (act === 'nav') { state.view = id; render(); if(id==='settings'){try{await readPush(cloud);}catch(e){pushState.message=e.message;}if(state.view==='settings')render();}return; }
  if (act === 'filter') { state.filter = id; return render(); }
  if (act === 'day') { state.sel = id; return render(); }
  if (act === 'new') return openForm();
  if (act === 'edit') return openForm(id);
  if (act === 'pay') return openPay(item);
  if (act === 'del') return openDelete(item);
  if (act === 'close') return $('#dlg').close();
  state.busy = true;
  try {
  if(act==='push-test'||act==='push-disable'){try{await (act==='push-test'?testPush(cloud):disablePush(cloud));}catch(e){pushState.message=e.message;}render();return;}
  if (act === 'sync') { await load(); if(!unsynced)toast('Alterações salvas.'); return; }
  if (act === 'pull-cloud') {
    if (!confirm('Descartar as alterações não salvas deste dispositivo e carregar os dados da sua conta? Salve uma cópia antes.')) return;
    const remote = await cloud.read(); restoreAll(validateBackup(makeBackup(remote.data))); baselineMemory=remote; await load(); return;
  }
  if (act === 'logout') {
    await syncCloud(); if(unsynced){alert('Há alterações que ainda não foram salvas. Tente novamente ou salve uma cópia antes de sair.');return;} if (!confirm('Sair da conta?')) return;
    try{await disablePush(cloud);}catch(e){alert('Não foi possível desativar as notificações deste dispositivo. Verifique a conexão.');return;} await cloud.logout(); cloudMessage = "Sessão encerrada.";
    baselineMemory=null; recoveryCode=''; syncProblem=null; setScope(null); state.view='dash'; state.query='';state.category='';state.filter='todos';authMode='login'; await load(); return;
  }
  if (act === 'prev' || act === 'next') state.ym = shiftMonth(state.ym, act === 'next' ? 1 : -1);
  else if (act === 'undo' && confirm('Desfazer o último pagamento?')) await removeWhere('pagamentos', (p) => p.id === item.pagamentos[item.pagamentos.length - 1].id);
  else if (act === 'delpay' && confirm('Desfazer este pagamento?')) await removeWhere('pagamentos', (p) => p.id === id);
  else if (act === 'delete-single' || act === 'delete-all') {await removeItem(item,act==='delete-all'?'all':'single');return;}
  else if (act === 'end') await endRecurrence(id);
  await load();
  } catch (err) { console.error(err); alert('Não foi possível concluir a operação.'); } finally { state.busy = false; }
});

function clearField(field) {
  if (!field?.name) return;
  field.removeAttribute('aria-invalid');
  field.removeAttribute('aria-describedby');
  field.parentElement.querySelector('.field-error')?.remove();
}
function showErrors(form, errors) {
  let first;
  for (const [name, message] of Object.entries(errors)) {
    const field = form.elements.namedItem(name);
    if (!field || field.disabled) continue;
    field.setAttribute('aria-invalid', 'true');
    const note = document.createElement('small');
    note.className = 'field-error'; note.id = `error-${name}`; note.textContent = message;
    field.setAttribute('aria-describedby', note.id);
    field.parentElement.append(note);
    first ||= field;
  }
  $('#err').textContent = 'Revise os campos indicados. ' + Object.values(errors).join(' ');
  first?.focus();
}
document.addEventListener('input', e => { if(e.target.id==='search'){state.query=e.target.value; const temp=document.createElement('div'); temp.innerHTML=listHtml(); $('#results').replaceWith(temp.querySelector('#results')); return;}  if (e.target.form?.matches('#f,#pf')) clearField(e.target); });
document.addEventListener('focusout', e => { if(e.target.name==='valor' && e.target.value.trim()){const cents=toCents(e.target.value); if(Number.isSafeInteger(cents)) e.target.value=fromCents(cents);} });
document.addEventListener('change', async (e) => {
  if(e.target.id==='theme-select'){localStorage.setItem('finalert:theme',e.target.value); applyTheme(); return;}
  if(e.target.id==='category-filter'){state.category=e.target.value; render(); return;}
  if(e.target.id==='backup-file'){
    if(state.busy)return; state.busy=true;
    const file=e.target.files[0]; if(!file){state.busy=false;return;}
    try { if(file.size>10_000_000)throw Error('Arquivo muito grande.'); const data=validateBackup(JSON.parse(await file.text())); if(confirm('Substituir os dados atuais pelo backup? Exporte os dados atuais antes de continuar.')) {restoreAll(data); await load(); toast(unsynced?'A cópia foi carregada, mas ainda não foi salva.':'Dados restaurados.');} } catch(err){alert('Não foi possível restaurar: '+err.message);} finally {e.target.value='';state.busy=false;} return;
  }

  if(e.target.name==='categoria'&&e.target.form?.matches('#f')){const active=e.target.value==='__custom';$('#custom-category-box').hidden=!active;const field=e.target.form.elements.customCategory;field.disabled=!active;field.required=active;if(active)field.focus();}
  if (e.target.name === 'recorrencia') {
    const active = e.target.value === 'parcelado';
    $('#pbox').style.display = active ? 'block' : 'none';
    e.target.form.elements.parcelas.required = active;
    if (!active) clearField(e.target.form.elements.parcelas);
  }
  if (e.target.name === 'variavel') {
    e.target.form.elements.valor.required = !e.target.checked;
    $('#value-required').textContent = e.target.checked ? '(opcional)' : '*';
    clearField(e.target.form.elements.valor);
  }
});

document.addEventListener('submit', async (e) => {
  const f = e.target.getAttribute('id');
  if(f==='push-form'){e.preventDefault();if(state.busy||!cloud?.session)return;state.busy=true;const fd=new FormData(e.target);const p={hour:Number(fd.get('hour')),lead:Number(fd.get('lead'))};for(const k of ['closing','upcoming','due','overdue','details'])p[k]=fd.has(k);
    try{await enablePush(cloud,p);}catch(e){pushState.message=e.message;}finally{state.busy=false;render();}return;}

  if(f==='recovery-code-form'||f==='recover-form'){
    e.preventDefault();if(state.busy)return;state.busy=true;const fd=new FormData(e.target);
    if(f==='recover-form'){const error=authError('recover',fd.get('password'),fd.get('confirmPassword'));if(error){state.busy=false;e.target.querySelector('.auth-message').textContent=error;return;}}
    try{if(f==='recovery-code-form'){recoveryCode=(await cloud.recoveryCode(fd.get('password'))).code;cloudMessage='Código gerado. Guarde-o em local seguro.';}else{await cloud.recover(fd.get('email'),fd.get('code').trim(),fd.get('password'));cloudMessage='Senha redefinida. Entre novamente.';authMode='login';}}catch(err){cloudMessage=err.message;}finally{state.busy=false;render();}return;
  }
  if (f === 'cloud-form') {
    e.preventDefault(); if(state.busy)return; state.busy=true;
    const fd=new FormData(e.target);
    const error=authError(authMode,fd.get('password'),fd.get('confirmPassword'));if(error){state.busy=false;e.target.querySelector('.auth-message').textContent=error;return;}
    const submit=e.target.querySelector('[type=submit]');submit.disabled=true;submit.textContent='Aguarde…';
    try {
      const session=await (e.submitter?.value==='signup'?cloud.signup(fd.get('email'),fd.get('password')):cloud.login(fd.get('email'),fd.get('password')));
      if(session){baselineMemory=null; cloudMessage=''; setScope(session.user.id);state.view='dash';await detachForeignPush(cloud);await load();}else {cloudMessage='Não foi possível iniciar a sessão.';render();}
    }catch(err){cloudMessage=err.message;render();}finally{state.busy=false;} return;
  }
  if (!cloud?.session || (f !== 'f' && f !== 'pf')) return;
  e.preventDefault();
  if (state.busy) return;
  state.busy = true;
  const submit = e.target.querySelector('[type=submit]');
  try {
    submit.disabled = true;
    for (const field of e.target.elements) clearField(field);
    $('#err').textContent = '';
    const err = await (f === 'f' ? saveCommitment : savePayment)(e.target);
    if (err) { if (typeof err === 'string') $('#err').textContent = err; else showErrors(e.target, err); return; }
    $('#dlg').close();
    await load();
    toast(unsynced ? 'Não foi possível salvar. Tente novamente.' : f === 'f' ? 'Compromisso salvo.' : 'Pagamento registrado.');
  } catch (err) { console.error(err); const box = $('#err'); if (box && $('#dlg').open) box.textContent = 'Não foi possível salvar: '+err.message; else toast('Não foi possível concluir: '+err.message); } finally { state.busy = false; submit.disabled = false; }
});

applyTheme();
$('#app').textContent='Verificando sessão…';
async function start(){ if(cloud){try{const session=await cloud.restore();if(session){baselineMemory=null; setScope(session.user.id);state.view='dash';await detachForeignPush(cloud);}}catch(e){cloudMessage='Não foi possível conectar. Tente novamente em instantes.';}} await load(); }
start().catch(err => { console.error(err); $('#app').textContent = 'Não foi possível carregar os dados.'; });

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  addEventListener('load', () => navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js'));
}
