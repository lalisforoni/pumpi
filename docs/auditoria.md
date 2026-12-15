# Auditoria técnica do Pumpi 1.0

Base auditada `7bab44aa0aa153cd9397995bd35d2cb9be8109d6`, branch `main`. Escopo da revisão estática incluiu os pontos de entrada web, telas e componentes, utilitários, APIs Supabase, manifesto, worker, páginas estáticas e arquivos rastreados. A base remota de produção, o painel Supabase, o provedor de hospedagem e os dispositivos não foram inspecionados.

| Item | Evidência na base | Tratamento |
| --- | --- | --- |
| 1. Dependência de autenticação | `Pumpi.jsx` renderizava o login na ausência de usuário e o salvamento na nuvem exigia UID. | Modo neste dispositivo e retomada do espaço da conta previamente aberta. Social continua condicionado à sessão. |
| 2. Service Worker | `public/sw.js` fazia apenas install/activate. O ponto de entrada web também não registrava o worker. | Registro no build de produção e cache versionado do shell estático. |
| 3. Descarte de fila | `loadData` removia a chave inteira depois de chamar `saveWithRetry`, que podia retornar falso. | Fila persistente por conta e confirmação individual, incluindo exclusões. |
| 4. Perda no logout | `logout` removia `pumpi_v1`. | Logout fecha o espaço e limpa credenciais locais sem limpar o histórico nem a fila. |
| 5. Isolamento | Sessões, fichas, preferências e operações eram chaves globais. O cache social continha UID opcional. | Espaços identificados pela conta ou modo local. Dados legados em quarentena. |
| 6. Fichas na nuvem | O CRUD só passava por `storage.js` e `localStorage`. | CRUD em IndexedDB. Sincronização opt-in com SQL aditivo para homologação. |
| 7. Histórico limitado | A consulta individual em `Pumpi.jsx` usava `.limit(150)`. | Paginação por ID até o esgotamento, preservando registros locais. |
| 8. Testes | Nenhum arquivo de teste ou script de teste rastreado na base. | Testes Node e cenários Chromium. |
| 9. Persistência | Treinos e preferências usavam localStorage síncrono e engoliam falhas de gravação. | IndexedDB e indicação de falha de persistência. O SDK ainda guarda a sessão web em localStorage. |
| 10. iOS | Nenhum projeto Xcode, código iOS/Capacitor ou configuração de assinatura na árvore. | Interface de persistência preparada para adaptador SQLite. Empacotamento nativo depende do projeto e do toolchain. |
| 11. Recuperação | Login e perfil redirecionavam para uma página estática que só confirmava cadastro. | Retorno de recuperação ao app, evento do SDK, formulário e atualização da senha. Validação de entrega de e-mail depende de homologação. |
| 12. Notificações | Componentes só liam e gravavam preferências. Nenhuma solicitação de permissão, API de entrega, scheduler ou push no código. | Preferências ficam no espaço local. A UI indica o estado real da entrega. |

Outros pontos observados incluem a ausência de lockfile, a configuração de Supabase incorporada ao fonte, o uso de IDs numéricos de sessões com conflito por ID global e a falta de políticas RLS ou DDL do backend no repositório. A configuração do cliente foi externalizada. A validação das permissões e o desenho de conflitos entre dispositivos estão no roadmap.
