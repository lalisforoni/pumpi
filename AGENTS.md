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

## Integração com o site publicado

- A versão integrada usa o editor de WorkoutPlansView para fichas locais e remotas. O site pumpi-two.vercel.app mantém o cliente público do projeto original com a sincronização de fichas ativa.
- O vínculo automático de uma ficha antiga exige uma sessão recuperada da conta pelo Supabase com origem em ficha, ID, nome e exercícios na mesma ordem e nos mesmos grupos. Só recupere modelos válidos. Mantenha os demais no backup. A recuperação inicial é local e a edição usa a fila da conta.
- Verifique os temas dia e noite e o teste de quatro fichas em e2e/account.spec.js antes de publicar.

## Pumpi Essencial

- Mantenha as cinco abas e os ícones vetoriais locais. A opção de aparência é uma preferência local por espaço. Sem escolha explícita, preserve o ciclo dia/noite.
- Na aba Treinos, Iniciar treino sempre abre uma sessão livre sem exercícios. Inicie sessões com ficha somente pela aba Fichas. O calendário filtra o histórico, sem agendar treinos nem alterar a data da sessão.
- Exiba volume acumulado com a mesma fórmula já usada no aplicativo (carga × séries). A curva mostra os últimos oito registros. Não exiba metas, tendências ou placares fictícios.
- Valide a navegação, os recordes, a seleção de ficha e a persistência do tema em e2e/essential.spec.js. CAPTURE pode indicar uma pasta para capturas de teste sem dados reais.
- O pêssego 🍑 é o logo permanente do Pumpi. Mantenha-o ao lado do nome nas cinco abas.
- O cronômetro de descanso fica logo abaixo do tempo total de sessões ativas, livres ou por ficha. Ele usa o horário de término e não altera o tempo total, os dados da sessão nem a fila.

## Séries, intercâmbio de fichas e clubes

- Para exercícios com `sets`, some a carga de cada série efetiva concluída. Exclua aquecimentos e exercícios pulados. Preserve a fórmula anterior para registros sem `sets`. Alterações por máquina ocupada afetam só a sessão.
- O arquivo compartilhado contém somente a prescrição. Exija revisão antes de criar outra ficha e mantenha OCR e leitura do PDF no aparelho. A memória da máquina pertence ao espaço local.
- Clubes dependem da migração opcional documentada em [Validação e ativação](docs/pumpi-21.md). Preserve o isolamento dos treinos, a verificação de participação na função e o limite diário por pessoa e clube. Não aplique SQL na revisão.
- O Story abre em Transparente e mantém o fundo vazio no PNG. O quadriculado é apenas CSS da prévia. Valide os pixels do arquivo baixado em e2e/training.spec.js.

## Acesso social e compartilhamento

- Consulte as opções públicas de Auth do Supabase antes de apresentar Google ou Apple. Se a rede falhar, mantenha o login tradicional e o acesso offline. Separe o retorno PKCE iniciado nesta aba da recuperação de senha. O identificador do espaço é sempre o ID confirmado pelo Supabase. Nunca combine históricos por endereço de e-mail.
- A ação Compartilhar abre a prévia do treino. Ofereça salvar o PNG transparente mesmo quando o compartilhamento nativo estiver disponível.
