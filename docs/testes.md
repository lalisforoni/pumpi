# Validação do Pumpi 2.0

Executada com Node 24.22.3, Chromium 156 e Vite 5.4.21.

| Comando | Resultado |
| --- | --- |
| `npm test` | 7 testes passaram. Cobertura de isolamento, escrita atômica, reabertura, falha e confirmação da fila, exclusão, paginação e backup legado. |
| `PUMPI_CHROMIUM=/usr/bin/chromium npm run test:e2e` | 7 cenários passaram. Cobertura de ficha e treino com carga e histórico offline, troca de conta com logout offline, recuperação PKCE simulada, retenção em HTTP 503, confirmação da fila e ensaio de reversão do legado e compartilhamento do placar e recuperação por código. |
| `npm run build` | Build de produção gerado com worker versionado e páginas estáticas. |
| `git diff --check` | Sem erros de whitespace. |
| PostgreSQL 17 descartável | A migração de fichas passou no teste de criação, edição, isolamento por conta e exclusão com reenvio de versão antiga. |

O browser testou o build real, o IndexedDB e o Service Worker. As chamadas Supabase foram simuladas. Políticas RLS do projeto hospedado, entrega de e-mail, social com duas contas reais, recuperação de legados ambíguos e Safari/iOS nativo ainda exigem homologação.

O teste SQL está em `test/workout-plans.sql` e deve rodar em um PostgreSQL novo e descartável. Ele aplica a migração real de fichas. Os papéis e a identidade `auth.uid()` são simulados com duas contas fictícias. O ensaio verifica a aplicação da política e da função no banco, e a integração Auth/PostgREST do Supabase hospedado fica para a homologação.

O ensaio PostgreSQL de `test/battle-scores.sql` verificou as três modalidades, a invisibilidade do placar antes da autorização, o bloqueio a terceiros, a revogação e a invalidação ao mudar o período. Rode em uma base de teste com a estrutura de sessões, perfis e batalhas e a migração de placar já aplicada.
