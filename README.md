# FinAlert 0.7.2 — MySQL local
Gerenciador de compromissos financeiros, sem integração bancária. Frontend JavaScript/Vite, API Node.js/Express e MySQL. Notificações em segundo plano e deploy permanecem fora desta versão.

## Instalação ou atualização (Windows / XAMPP)
1. Instale Node.js 22 LTS. Inicie MySQL no XAMPP; Apache é necessário apenas para phpMyAdmin.
2. Antes de atualizar, exporte um backup dos dados do aplicativo e do banco. Importe `database/schema.sql` pelo phpMyAdmin. O script cria tabelas faltantes sem apagar as existentes.
3. Crie um usuário dedicado se ainda não existir (substitua a senha):
   ```sql
   CREATE USER 'finalert_app'@'localhost' IDENTIFIED BY 'SUA_SENHA_FORTE';
   GRANT SELECT, INSERT, UPDATE, DELETE ON finalert.* TO 'finalert_app'@'localhost';
   ```
4. Copie `.env.example` para `.env` e preencha DB_PASSWORD. Preserve o `.env` antigo ao atualizar, se já configurado. Não compartilhe esse arquivo. Mantenha APP_ORIGIN=http://localhost:5173 e API_PORT=3001 para o proxy padrão.
5. Na pasta `finalert`, rode `npm install`.
6. Em dois terminais, rode `npm run api` e `npm run dev`, respectivamente. Abra http://localhost:5173 (não use 127.0.0.1 no navegador).
7. Na tela inicial, crie uma conta, entre e confirme o status “Salvo no MySQL”. O login é obrigatório. Para importar dados antigos do modo anônimo, exporte um backup na versão anterior e restaure em Ajustes após entrar.

## Recuperação de senha
Em Ajustes > Conta local > Recuperação de conta, informe sua senha e gere um código. Guarde-o fora do app. Ele é exibido na sessão atual e armazenado no banco apenas como hash. Gerar outro invalida o anterior. Na tela sem login, use “Esqueci minha senha” com e-mail, código e nova senha. O código é consumido e todas as sessões anteriores são revogadas. Não há envio de e-mails nem verificação de endereço de e-mail nesta versão local; sem código, não há recuperação autônoma.

## Dados e segurança
- `financial_state` continua sendo a fonte de sincronização versionada. `commitments`, `occurrences` e `payments` são projeções relacionais atualizadas na mesma transação, com chaves estrangeiras, unicidade e isolamento por usuário. Em instalações antigas as projeções são preenchidas na próxima gravação bem-sucedida. A migração para uma fonte exclusivamente relacional ainda não foi realizada.
- Senhas com scrypt e salt, cookies HttpOnly/SameSite, sessões revogáveis, consultas parametrizadas, validação de origem, limite de tentativas em memória, validação de backup e pagamentos no servidor.
- Contas autenticadas mantêm os dados da sessão na memória da aba, não em armazenamento persistente do navegador. Caches legados são removidos após sincronização bem-sucedida. Se a conexão falhar, exporte backup antes de fechar a aba: alterações não sincronizadas em memória podem ser perdidas. O painel não é exibido sem login; os dados anônimos anteriores são preservados, mas não são carregados automaticamente.
- Categorias personalizadas são cadastradas no formulário de compromisso e reaparecem nos filtros e no cadastro enquanto referenciadas por compromissos ou ocorrências.
- O Service Worker não armazena respostas da API. A API escuta apenas no loopback. Antes de publicar, será necessário configurar HTTPS, rever limites de acesso, gestão de sessões, políticas de segurança e executar testes integrados.

## Comandos e verificação
- `npm test` — testes automatizados.
- `npm run build` — compilação frontend.
- `npm run api` — servidor local.
- `npm run dev` — interface local.

Testes unitários e de transação simulada aprovados; sintaxe dos módulos verificada. O ambiente de revisão não tinha Vite nem MySQL ativo. A tentativa de teste no Chromium foi bloqueada pela política do ambiente. Build, navegação, conexão MySQL real, recuperação de conta ponta a ponta e teste no iPhone permanecem pendentes. Não houve deploy.

## Correção 0.7.2
O cadastro gera ocorrências antes da gravação no MySQL. Após um novo cadastro, a lista abre no mês correspondente sem filtros. Falhas de sincronização são apresentadas explicitamente. Se faltar tabela, importe o schema sem apagar o banco. Preserve o .env existente.

### v0.7.3
Corrige o conflito entre o campo oculto `id` e a propriedade DOM `form.id`, que impedia o despacho dos formulários de cadastro e pagamento. O campo agora se chama `recordId`; o evento lê o atributo `id` explicitamente. Não há alteração de schema. Testes unitários e de regressão estática executados; teste visual automatizado bloqueado pelo ambiente, MySQL real não testado.
