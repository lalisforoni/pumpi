# Inventário funcional

| Área | Funcionalidades existentes | Verificação da regressão |
| --- | --- | --- |
| Treinos | Lista de sessões, estados pendente/em andamento/concluído, treino livre, registro manual retroativo, edição, exclusão com confirmação, duração e navegação. | Chromium cobre início e finalização. Unidade cobre atualização, exclusão, restauração e fila. |
| Exercícios | Lower/upper, catálogo e máquina personalizada, carga, séries, repetições, RP, histórico por exercício e reaproveitamento de cargas. | Chromium cobre máquina, carga e restauração. Registro manual e demais campos fazem parte da matriz de homologação. |
| Fichas | Criação, edição de nome/descrição, composição por grupo, exclusão, início com exercícios pré-carregados e progresso por exercícios concluídos. | Chromium cobre criação, nome, uso como modelo e reabertura. |
| Evolução | Streak, meta semanal, dias programados, horas, volumes, PRs, frequência, histórico e estatísticas por máquina. | Regras existentes preservadas. Conferir totais com o mesmo conjunto de sessões na homologação. |
| Gamificação e aparência | Níveis, progresso, conquistas, mensagens, celebração e confete, personas/avatares, temas pelo horário e ícone PWA. | Chromium verifica exibição da celebração. Demais componentes e regras são os originais. |
| Conta e perfil | Login, cadastro, confirmação, senha, exportação CSV e sugestões/relato enviado ao Supabase. | A configuração Supabase e o fluxo de e-mail real fazem parte da homologação. |
| Amigos | Busca por e-mail, convites recebidos/enviados, aceitar convite, lista, sugestões, métricas/histórico de amigo conforme políticas do servidor. | Tela, API e navegação mantidas. Testar com duas contas isoladas em homologação. |
| Batalhas | Convite por modalidade, listagem, detalhes, períodos e pontuação comparativa calculada a partir das sessões. | Componentes e consultas mantidos. Testar convite e pontuação com duas contas em homologação. |
| Preferências e páginas | Lembretes configuráveis, manifesto, política de privacidade, suporte e confirmação de e-mail. | Preferências agora isoladas. Páginas estáticas incluídas no build. A base só armazenava preferências de lembrete. |

Na homologação, execute também a mesma sequência online e offline, force HTTP 401/503 durante uma edição, troque de conta com operações pendentes, reative a conta original e compare os registros locais e remotos. Valide a reconexão ao abrir a aba e quando a rede voltar.
