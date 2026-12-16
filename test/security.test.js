import test from 'node:test';import assert from 'node:assert/strict';
import {hashPassword,verifyPassword,passwordValid,emailValid,sessionToken,newToken,hashToken,originAllowed} from '../server/security.js';
test('senha armazenada com salt e verificação',async()=>{const p='senha longa 123';const a=await hashPassword(p),b=await hashPassword(p);assert.notEqual(a,b);assert.ok(await verifyPassword(p,a));assert.equal(await verifyPassword('errada',a),false);});
test('valida credenciais',()=>{assert.equal(passwordValid('123'),false);assert.equal(passwordValid('          '),false);assert.equal(passwordValid('senha longa'),true);assert.equal(emailValid('a@b.com'),true);assert.equal(emailValid('a@b'),false);});
test('tokens e origem',()=>{const t=newToken();assert.equal(sessionToken('x=1; finalert_session='+t),t);assert.equal(sessionToken('finalert_session=invalid'),null);assert.notEqual(hashToken(t),t);assert.equal(originAllowed('http://evil.test','http://localhost:5173'),false);});
test('hash malformado não derruba autenticação',async()=>{assert.equal(await verifyPassword('senha longa','invalido'),false);});
