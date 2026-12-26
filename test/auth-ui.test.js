import test from 'node:test';
import assert from 'node:assert/strict';
import {authHtml,authError,togglePassword,passwordField} from '../src/ui/auth.js';
test('telas de autenticação independentes e mensagens escapadas',()=>{assert.match(authHtml('login','<script>'),/&lt;script&gt;/);assert.match(authHtml('login'),/cloud-form/);assert.doesNotMatch(authHtml('login'),/confirmPassword/);assert.match(authHtml('signup'),/confirmPassword/);assert.match(authHtml('recover'),/recover-form/);});
test('confirmação e comprimento de senha',()=>{assert.ok(authError('signup','abcdefghij','different'));assert.ok(authError('recover','short','short'));assert.equal(authError('signup','abcdefghij','abcdefghij'),'');assert.equal(authError('login','short',null),'');});

test('todos os campos de senha começam ocultos e possuem botão independente',()=>{
 for(const [mode,count] of [['login',1],['signup',2],['recover',2]]){
  const html=authHtml(mode);
  assert.equal((html.match(/type="password"/g)||[]).length,count);
  assert.equal((html.match(/type="button" class="password-toggle"/g)||[]).length,count);
  assert.equal((html.match(/aria-label="Mostrar senha"/g)||[]).length,count);
 }
});

test('olhinho alterna visibilidade sem modificar a senha nem enviar o formulário',()=>{
 const input={type:'password',value:'senhaDeTeste'};
 const button={closest:()=>({querySelector:()=>input}),setAttribute(k,v){this[k]=v;}};
 togglePassword(button);
 assert.equal(input.type,'text');
 assert.equal(input.value,'senhaDeTeste');
 assert.equal(button['aria-label'],'Ocultar senha');
 togglePassword(button);
 assert.equal(input.type,'password');
 assert.equal(input.value,'senhaDeTeste');
 assert.equal(button['aria-label'],'Mostrar senha');
 assert.match(passwordField({label:'Senha atual'}),/autocomplete="current-password"/);
});
