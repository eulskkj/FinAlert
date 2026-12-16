import test from 'node:test';
import assert from 'node:assert/strict';
import {authHtml,authError} from '../src/ui/auth.js';
test('telas de autenticação independentes e mensagens escapadas',()=>{assert.match(authHtml('login','<script>'),/&lt;script&gt;/);assert.match(authHtml('login'),/cloud-form/);assert.doesNotMatch(authHtml('login'),/confirmPassword/);assert.match(authHtml('signup'),/confirmPassword/);assert.match(authHtml('recover'),/recover-form/);});
test('confirmação e comprimento de senha',()=>{assert.ok(authError('signup','abcdefghij','different'));assert.ok(authError('recover','short','short'));assert.equal(authError('signup','abcdefghij','abcdefghij'),'');assert.equal(authError('login','short',null),'');});
