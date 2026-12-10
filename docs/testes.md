# Validação do Pumpi 2.0

Executada com Node 24.22.3, Chromium 156 e Vite 5.4.21.

| Comando | Resultado |
| --- | --- |
| `npm test` | 7 testes passaram. Cobertura de isolamento, escrita atômica, reabertura, falha e confirmação da fila, exclusão, paginação e backup legado. |
| `PUMPI_CHROMIUM=/usr/bin/chromium npm run test:e2e` | 4 cenários passaram. Cobertura de ficha e treino com carga e histórico offline, troca de conta com logout offline, recuperação PKCE simulada, retenção em HTTP 503 e confirmação da fila. |
| `npm run build` | Build de produção gerado com worker versionado e páginas estáticas. |
| `git diff --check` | Sem erros de whitespace. |

O browser testou o build real, o IndexedDB e o Service Worker. As chamadas Supabase foram simuladas. SQL, políticas RLS, entrega de e-mail, social com duas contas reais, recuperação de legados ambíguos e Safari/iOS nativo ainda exigem homologação.
