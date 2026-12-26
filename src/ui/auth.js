import { esc } from './components.js';

const eyeIcon = visible => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>${visible?'<path d="m3 3 18 18"/>':''}</svg>`;

export function passwordField({label, name='password', autocomplete='current-password', minlength, placeholder=''}) {
 const id='auth-'+name;
 return `<div class="password-field"><label for="${id}">${esc(label)}</label><div class="password-entry"><input id="${id}" name="${name}" type="password" required ${minlength?`minlength="${minlength}"`:''} maxlength="128" autocomplete="${autocomplete}" placeholder="${esc(placeholder)}" autocapitalize="none" spellcheck="false"><button type="button" class="password-toggle" data-act="toggle-password" aria-controls="${id}" aria-label="Mostrar senha" title="Mostrar senha">${eyeIcon(false)}</button></div></div>`;
}

export function togglePassword(button) {
 const input=button.closest('.password-entry')?.querySelector('input');
 if (!input || !['password','text'].includes(input.type)) return;
 const visible=input.type==='password';
 input.type=visible?'text':'password';
 const label=visible?'Ocultar senha':'Mostrar senha';
 button.setAttribute('aria-label',label);
 button.title=label;
 button.innerHTML=eyeIcon(visible);
}

export function authHtml(mode='login',message='') {
 const signup=mode==='signup', recover=mode==='recover';
 const title=recover?'Recuperar senha':signup?'Crie sua conta':'Bem-vindo de volta';
 return `<div class="auth-layout"><aside class="auth-intro"><div class="auth-brand">Fin<span>Alert</span></div><div><p class="auth-kicker">ORGANIZAÇÃO FINANCEIRA</p><h2>Suas contas.<br>Em dia.</h2><p>Organize compromissos, acompanhe parcelas e planeje seus próximos pagamentos.</p></div><small>Seus dados, sua conta.</small></aside><section class="auth-content"><div class="auth-card"><div class="auth-brand mobile-brand">Fin<span>Alert</span></div><h1>${title}</h1><p class="auth-subtitle">${recover?'Use o código de recuperação que você guardou.':signup?'Comece a organizar seus compromissos.':'Entre para acessar seus compromissos financeiros.'}</p><form id="${recover?'recover-form':'cloud-form'}"><label>E-mail *<input name="email" type="email" required maxlength="254" autocomplete="email" placeholder="seu@email.com"></label>${recover?'<label>Código de recuperação *<input name="code" required pattern="[a-fA-F0-9]{64}" minlength="64" maxlength="64" autocomplete="off"></label>':''} ${passwordField({label:recover?'Nova senha *':'Senha *',autocomplete:signup||recover?'new-password':'current-password',minlength:signup||recover?10:undefined,placeholder:signup||recover?'Mínimo de 10 caracteres':'Sua senha'})}${signup||recover?passwordField({label:'Confirme a senha *',name:'confirmPassword',autocomplete:'new-password'}):''}${!signup&&!recover?'<button type="button" class="auth-link forgot" data-act="auth-mode" data-id="recover">Esqueci minha senha</button>':''}<p class="auth-message" role="status" aria-live="polite">${esc(message)}</p><button class="auth-primary" type="submit" value="${signup?'signup':'login'}">${recover?'Redefinir senha':signup?'Criar conta':'Entrar'}</button></form><div class="auth-footer">${signup||recover?'Já possui uma conta?':'Ainda não tem conta?'} <button class="auth-link" data-act="auth-mode" data-id="${signup||recover?'login':'signup'}">${signup||recover?'Voltar ao login':'Criar conta'}</button></div></div></section></div>`;
}
export function authError(mode, password, confirmation) {
 if(mode!=='login' && password!==confirmation) return 'As senhas não coincidem.';
 if(mode!=='login' && (new TextEncoder().encode(password).length<10 || new TextEncoder().encode(password).length>128)) return 'Escolha uma senha de pelo menos 10 caracteres, sem ultrapassar o limite de tamanho.';
 return '';
}
