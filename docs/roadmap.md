# Roadmap

1. **Homologar dados e autenticação.** Criar ambiente isolado com RLS real, duas contas, testes de entrega de e-mail e dispositivos Safari/Android. Auditar a evidência de titularidade legada e implantar reconciliação idempotente, com exportação, prévia e validação de rollback.
2. **Homologar fichas na nuvem.** Aplicar o SQL aditivo em staging, exercitar leitura, edição, exclusão e conflitos em dois dispositivos, além de validar fila durante perda de rede. Ativar por ambiente depois da revisão.
3. **Evoluir sincronização de treinos.** Adicionar versões do servidor, tombstones remotos, cursor incremental, resolução de conflitos e backoff. Planejar uma transição compatível com clientes antigos.
4. **Integrar SQLite e iOS.** Implementar o contrato transacional no projeto mobile existente. Validar atualização de versão com backup, migração e modo avião em dispositivos reais. Implementar a entrega de lembretes via plataforma nativa e avaliar os recursos de push web separadamente.
5. **Preparar lançamento gradual.** Rodar a matriz de regressão incl. social, monitorar erros de armazenamento e duração de fila sem coletar dados pessoais, testar rollback e liberar conforme os resultados.
