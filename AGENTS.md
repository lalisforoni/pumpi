# Pumpi 2.0

- O app React/Vite existente define a identidade visual e os fluxos de treino, métricas e social. Mantenha temas, personas, celebrações e regras de gamificação ao evoluir esses fluxos.
- A branch de desenvolvimento desta etapa é `pumpi-v2`. Não publique em produção nem aplique SQL em produção durante a revisão.
- O IndexedDB fornece o estado local de treinos. Alterações e operações pendentes de uma conta são gravadas juntas. Remova somente a operação específica cuja aplicação foi confirmada.
- A seleção local identifica o espaço usado no dispositivo. O Supabase é a autoridade para acesso à rede. Um logout explícito fecha a seleção e preserva o espaço local da conta.
- Nunca atribua chaves globais do Pumpi 1.0 à conta ativa por conveniência. Preserve a cópia bruta, valide a estrutura e exija evidência de titularidade para transferir registros.
- Use somente chaves públicas do cliente Supabase em variáveis Vite. RLS define as permissões do servidor. Use fixtures nos testes e mantenha dados de usuários e tokens fora de código, logs e relatórios.
- Execute `npm test`, `npm run build` e `npm run test:e2e` antes de alterar os fluxos local e de autenticação. As dependências externas e os cenários de homologação estão em [Configuração externa](docs/configuracao-externa.md).

- Batalhas usam a função `pumpi_battle_scoreboard` para consultar agregados do período. Preserve a autorização por participante e a revogação por batalha. Mantenha a leitura de sessões restrita ao titular.

- Ative `VITE_PUMPI_RECOVERY_CODE` somente quando o template Reset Password enviar o código no Supabase correspondente. A verificação usa uma sessão temporária separada da sessão do aplicativo.
