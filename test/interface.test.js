import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Cloud } from '../src/core/cloud.js';
const main=readFileSync(new URL('../src/main.js',import.meta.url),'utf8');
test('ajustes limpos: sem painel de sincronização nem linguagem técnica',()=>{
  assert.doesNotMatch(main,/Dados e sincronização|Salvo no MySQL|versão do MySQL|Não salvo no MySQL/i);
  const settings=main.slice(main.indexOf('function settingsHtml'),main.indexOf('function download'));
  assert.match(settings,/cloudHtml\(\)/);
  assert.match(settings,/pushHtml\(esc\)/);
  assert.match(settings,/Aparência/);
  assert.doesNotMatch(settings,/data-act="sync"|data-act="pull-cloud"/);
});
test('erro ao salvar conserva opção de tentar novamente e recuperar dados',()=>{
  const warning=main.slice(main.indexOf('function saveWarningHtml'),main.indexOf("import { validateBackup"));
  assert.match(warning,/data-act="sync"/);
  assert.match(warning,/data-act="backup"/);
  assert.match(warning,/data-act="pull-cloud"/);
  assert.match(main,/unsynced \? saveWarningHtml\(\) : ''/);
  assert.match(main,/await syncCloud\(\)/);
});
test('falhas de rede e do servidor ficam em linguagem de usuário',async()=>{
  const offline=new Cloud(async()=>{throw Error('Failed to fetch');});
  await assert.rejects(()=>offline.read(),/Verifique sua internet/);
  const error=new Cloud(async()=>new Response(JSON.stringify({message:'Erro no MySQL: tabela ausente'}),{status:500}));
  await assert.rejects(()=>error.read(),e=>e.status===500&&/Não foi possível concluir/.test(e.message)&&!/MySQL/.test(e.message));
});
