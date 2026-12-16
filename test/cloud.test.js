import test from 'node:test';
import assert from 'node:assert/strict';
import {Cloud, decide, emptyData} from '../src/core/cloud.js';
const data=emptyData();
const changed={...data,compromissos:[{id:'1'}]};
test('cópia limpa recebe revisão remota',()=>assert.equal(decide(data,{data,revision:1},2),'pull'));
test('alteração local usa revisão de origem',()=>assert.equal(decide(changed,{data,revision:1},1),'push'));
test('alterações concorrentes não sobrescrevem',()=>assert.equal(decide(changed,{data,revision:1},2),'conflict'));
test('API envia revisão e rejeita conflito',async()=>{let call;const c=new Cloud(async(url,options)=>{call={url,options};return new Response(JSON.stringify({message:'Conflito'}),{status:409});});await assert.rejects(()=>c.write(changed,5),/Conflito/);assert.equal(call.url,'/api/state');assert.equal(JSON.parse(call.options.body).revision,5);assert.equal(call.options.credentials,'same-origin');});

test('ordem de chaves do JSONB não cria alteração falsa',()=>assert.equal(decide({a:1,b:2},{data:{b:2,a:1},revision:1},2),'pull'));
test('cache autenticado fica em memória e não grava no localStorage',async()=>{const m=new Map();globalThis.localStorage={getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};const s=await import('../src/core/storage.js');s.setScope('user1');await s.upsert('compromissos',{id:'secret'});assert.equal(m.size,0);assert.equal((await s.loadAll()).compromissos.length,1);s.setScope('user2');assert.equal((await s.loadAll()).compromissos.length,0);s.setScope(null);delete globalThis.localStorage;});
