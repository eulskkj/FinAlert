import { CATEGORIES, catOf, fmtBRL, fmtDate, fromCents, getStatus, closingInfo } from '../core/finance.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LABEL = { pago: 'Pago', vencido: 'Vencido', proximo: 'Vence em breve', pendente: 'Pendente', parcial: 'Parcial' };
const REC = { unica: 'Único', semanal: 'Semanal', mensal: 'Mensal', anual: 'Anual', parcelado: 'Parcelado' };
export const badge = (st) => `<span class="badge ${st}">${LABEL[st]}</span>`;
export const empty = (t) => `<p class="empty">${t}</p>`;
export const card = (label, cents, cls = '') =>
  `<div class="card ${cls}"><small>${label}</small><strong>${fmtBRL(cents)}</strong></div>`;

export function itemRow(i, today) {
  const st = getStatus(i, today), cl = closingInfo(i, today), cat = catOf(i.categoria);
  const meta = [
    cat.nome, `vence ${fmtDate(i.vencimento)}`,
    i.parcela ? `parcela ${i.parcela}/${i.parcelas} · restam ${i.parcelasRestantes}` : (['semanal', 'mensal', 'anual'].includes(i.recorrencia) ? REC[i.recorrencia].toLowerCase() : ''),
    cl, i.variavel ? 'valor variável' : '',
    i.valorPago > 0 && !i.pago ? `pago ${fmtBRL(i.valorPago)} · resta ${fmtBRL(i.restante)}` : '',
  ].filter(Boolean).join(' · ');
  return `<li class="row ${st}">
    <span class="dot" style="background:${cat.cor}"></span>
    <div class="grow"><strong>${esc(i.nome)}</strong><small>${esc(meta)}</small></div>
    <div class="amt">${fmtBRL(i.valor)}${badge(st)}</div>
    <div class="acts">
      ${i.pagamentos.length ? `<button data-act="undo" data-id="${i.id}">Desfazer</button>` : ''}
      ${i.pago ? '' : `<button class="ok" data-act="pay" data-id="${i.id}">${i.vencimento > today ? 'Antecipar' : 'Pagar'}</button>`}
      <button data-act="edit" data-id="${i.id}" aria-label="Editar">✎</button>
      <button data-act="del" data-id="${i.id}" aria-label="Excluir">✕</button>
    </div></li>`;
}

export function deleteHtml(item, commitment, protectedCount) {
  const recurring=commitment.recorrencia!=='unica';
  const singleProtected=!!item.pagamentos.length;
  return `<div class="sheet"><h2>Excluir compromisso</h2><p><strong>${esc(item.nome)}</strong> · ${fmtDate(item.vencimento)}</p>
    ${recurring?`<p>Esta conta se repete. O que você quer excluir?</p>
      <div class="settings-actions">${singleProtected?'':`<button class="danger" data-act="delete-single" data-id="${esc(item.id)}">Somente esta conta</button>`}<button class="danger" data-act="delete-all" data-id="${esc(item.id)}">Todas as ocorrências</button></div>
      <p><small>${protectedCount?'Todos os registros sem pagamento serão removidos. As contas com pagamentos e seu histórico serão preservados.':'Excluir todas as ocorrências remove as contas anteriores e futuras e encerra a repetição.'}</small></p>
      ${singleProtected?'<p><small>Esta ocorrência possui pagamento e não pode ser excluída individualmente.</small></p>':''}`
      :singleProtected?'<p>Esta conta possui pagamentos registrados. Para excluí-la, desfaça os pagamentos primeiro.</p>':`<p>Deseja excluir esta conta?</p><button class="danger" data-act="delete-single" data-id="${esc(item.id)}">Excluir conta</button>`}
    <div class="settings-actions"><button data-act="close">Cancelar</button></div>
    </div>`;
}

// c: compromisso (vencimento = primeiro vencimento). locked: recorrência/datas/parcelas não editáveis.
export function formHtml(c = {}, today, locked = false, categories = CATEGORIES) {
  const lk = locked ? 'disabled' : '';
  const rec = c.recorrencia || '';
  return `<form id="f" novalidate>
    <input type="hidden" name="recordId" value="${c.id || ''}" />
    <label>Nome *<input name="nome" required maxlength="80" value="${esc(c.nome)}" placeholder="Ex.: Spotify Família" /></label>
    <label>Descrição<input name="descricao" maxlength="160" value="${esc(c.descricao)}" /></label>
    <div class="two">
      <label>Valor (R$) <span id="value-required">${c.variavel ? "(opcional)" : "*"}</span><input ${c.variavel ? "" : "required"} name="valor" inputmode="decimal" value="${c.valor != null ? fromCents(c.valor) : ''}" placeholder="0,00" /></label>
      <label>Categoria *<select name="categoria" required><option value="" disabled ${!c.categoria ? "selected" : ""}>Selecione</option>${categories.map((k) => `<option value="${esc(k.id)}" ${c.categoria === k.id ? 'selected' : ''}>${esc(k.nome)}</option>`).join('')}<option value="__custom">+ Nova categoria</option></select></label>
    </div>
    <label id="custom-category-box" hidden>Nova categoria *<input name="customCategory" maxlength="40" placeholder="Ex.: Transporte" disabled></label>
    <label class="chk"><input type="checkbox" name="variavel" ${c.variavel ? 'checked' : ''} /> Valor variável (estimado)</label>
    <div class="two">
      <label>Recorrência *<select name="recorrencia" required ${lk}><option value="" disabled ${!rec ? "selected" : ""}>Selecione</option>${Object.entries(REC).map(([k, v]) => `<option value="${k}" ${rec === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <label id="pbox" style="display:${rec === 'parcelado' ? 'block' : 'none'}">Parcelas *<input ${rec === "parcelado" ? "required" : ""} type="number" name="parcelas" min="2" max="120" value="${c.parcelas || ''}" ${lk} /></label>
    </div>
    <div class="two">
      <label>Vencimento *<input type="date" name="vencimento" required value="${c.vencimento || ''}" ${lk} /></label>
      <label>Fechamento (opcional)<input type="date" name="fechamento" value="${c.fechamento || ''}" /></label>
    </div>
    <label>Observações<textarea name="observacoes" rows="2" maxlength="300">${esc(c.observacoes)}</textarea></label>
    ${locked && c.ativo ? `<button type="button" class="full" data-act="end" data-id="${c.id}">Encerrar recorrência</button>` : ''}
    <p class="form-hint">* Campos obrigatórios</p><p id="err" class="err" role="alert"></p>
    <div class="two"><button type="button" data-act="close">Cancelar</button><button class="primary" type="submit">Salvar</button></div>
  </form>`;
}

export const payFormHtml = (i, today) => `<form id="pf" novalidate>
  <input type="hidden" name="recordId" value="${i.id}" />
  <p><strong>${esc(i.nome)}</strong><br><small>Restante: ${fmtBRL(i.restante)} · vence ${fmtDate(i.vencimento)}</small></p>
  <div class="two">
    <label>Valor pago (R$) *<input required name="valor" inputmode="decimal" value="${fromCents(i.restante)}" /></label>
    <label>Data *<input required type="date" name="data" max="${today}" value="${today}" /></label>
  </div>
  ${i.variavel ? '<label class="chk"><input type="checkbox" name="quitar" checked /> Quita a conta (valor final)</label>' : ''}
  <p class="form-hint">* Campos obrigatórios</p><p id="err" class="err" role="alert"></p>
  <div class="two"><button type="button" data-act="close">Cancelar</button><button class="primary" type="submit">Confirmar</button></div>
</form>`;
