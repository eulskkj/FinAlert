# FinAlert 0.8.0 — Notificações Web Push

Organizador de compromissos financeiros sem integração bancária. PWA com Node.js/Express, Vite, TiDB (compatível com MySQL) e Render.

## Atualizar a instalação online existente
1. Faça backup pelo app e do banco. Extraia este ZIP na pasta principal do projeto, mantendo a pasta .git e o arquivo .env existentes. Não envie .env ao GitHub.
2. No MySQL Workbench, conexão **FinAlert Cloud**, com usuário administrativo do TiDB, abra e execute `database/notifications.sql`. Ele cria duas tabelas sem apagar dados anteriores: push_subscriptions e push_deliveries. Execute antes de publicar o código. O usuário dedicado do app já tem permissões SELECT, INSERT, UPDATE e DELETE em finalert.*.
3. No terminal do projeto execute:
   ```sh
   npm ci
   npm test
   npm run build
   npx web-push generate-vapid-keys
   node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
   ```
   Guarde as duas chaves VAPID e o segredo aleatório. Não envie chaves privadas, senhas, inscrições ou segredos no chat, código e GitHub.
4. Render > finalert > Environment: preserve as variáveis DB existentes e adicione:
   - VAPID_PUBLIC_KEY: Public Key gerada pelo web-push
   - VAPID_PRIVATE_KEY: Private Key gerada pelo web-push
   - VAPID_SUBJECT: mailto:seu-email (um endereço de contato válido)
   - NOTIFICATION_CRON_SECRET: segredo aleatório de 64 caracteres gerado acima.
   Mantenha as chaves iguais entre deploys. Trocar as chaves exige desativar e ativar os dispositivos novamente.
   Build Command: `npm ci --include=dev && npm run build`. Start Command: `node server/index.js`. O health check opcional é /health.
5. GitHub > repositório finalert > Settings > Secrets and variables > Actions:
   - Secrets > New repository secret: NOTIFICATION_CRON_SECRET (mesmo segredo do Render)
   - Variables > New repository variable: FINALERT_URL = https://finalert.onrender.com
6. Confira `git status` e `git ls-files .env` (este último deve sair vazio). Envie os arquivos atualizados, incluindo a pasta .github:
   ```sh
   git add .github database server src public test package.json package-lock.json README.md .env.example
   git commit -m "Adiciona notificacoes Web Push"
   git push origin main
   ```
7. Aguarde o novo deploy ficar Live. No GitHub, Actions > Lembretes do FinAlert > Run workflow: faça um teste do agendador. O resultado mostra quantidades enviadas, ignoradas e com falha, sem detalhes financeiros.
8. No iPhone (iOS 16.4+), abra a PWA pelo ícone da tela inicial (Safari > Compartilhar > Adicionar à Tela de Início). Se aparecer a interface antiga, feche e reabra ou atualize. Entre, vá a Ajustes > Notificações, configure e toque em Ativar neste dispositivo. Autorize o sistema e use Testar. Android/desktop compatíveis também podem ativar. Cada dispositivo tem suas próprias preferências. Se a inscrição expirar, desative e reative.

## Como funcionam os lembretes
- Fechamento pela data **prevista cadastrada**, não pela fatura real de um banco.
- Antecedência de 1, 2, 3, 5 ou 7 dias; vencimento no dia; atraso no dia seguinte; opções independentes.
- Um resumo por dispositivo/dia, a partir do horário escolhido (08h–20h, Brasília), em vez de uma notificação por conta.
- Contas pagas e ocorrências canceladas são ignoradas com base nos dados sincronizados. Pagamentos parciais não suprimem contas pendentes. Recorrências faltantes são calculadas para os avisos.
- Por padrão, o resumo não revela nomes de contas nem valores na tela bloqueada. Mostrar nomes é opcional.
- Sair da conta desativa a inscrição do dispositivo; redefinir a senha revoga inscrições da conta. O envio do teste é limitado a um por minuto por conta.
- O agendador GitHub Actions verifica às xx:17 entre 08h e 21h de Brasília. Faz até três tentativas por execução para lidar com o despertar do Render. O endpoint exige o segredo em Authorization. Não há segredo na URL nem credenciais do banco no GitHub.
- O banco registra um envio por dispositivo/dia; falhas confirmadas liberam uma tentativa posterior; a entrega exatamente uma vez não é garantida se a conexão cair após o serviço push aceitar um envio. O tag de notificação agrupa o resumo. Se a entrega falhar, a próxima execução tenta de novo no mesmo dia.
- Web Push, Render Free e GitHub Actions não garantem horários exatos nem entrega. Jobs agendados podem atrasar ou ser descartados e, em repositório público, podem ser suspensos após 60 dias sem atividade. Repositórios privados consomem minutos da franquia. Acompanhe Actions e uso do Render. Não use como único lembrete para obrigações críticas.
- Notificações não funcionam sem autorização, se o sistema bloquear, com chaves inválidas, inscrição expirada ou serviços indisponíveis. O teste confirma aceitação pelo serviço push; verifique a entrega no dispositivo.

## Desenvolvimento
Use o .env com o TiDB, nunca um banco local sem TLS. `npm run api` e `npm run dev` permitem testar o app local com banco online; o Service Worker só é registrado em build de produção. `npm run build` cria dist. O servidor publicado serve dist e /api no mesmo domínio.
A autenticação usa scrypt, sessões HttpOnly e validação de origem. Dados financeiros ficam no banco; o frontend guarda os dados autenticados em memória na sessão. Exporte um backup antes de fechar a aba com mudanças não sincronizadas. Não há e-mail de recuperação: gere um código único em Ajustes e guarde-o.

## Validação desta versão
55 testes automatizados (incluindo regras de avisos e simulação de deduplicação), build de produção e auditoria de dependências de produção. O envio Web Push real, migração TiDB e novo deploy precisam ser verificados pelo usuário; ainda não foram executados por esta revisão.
