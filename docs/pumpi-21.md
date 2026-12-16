# Validação e ativação

## Treino individual

1. Em Fichas, importe uma ficha por vez. Para testar, cole `Leg press 1x15 aquecimento + 3x12 40 kg`. Também é possível carregar foto, PDF de até oito páginas, CSV, texto ou arquivo Pumpi. Limite de 15 MB. Baixe o app web com conexão antes de testar a leitura offline.
2. Revise os números, grupos e linhas ignoradas. O reconhecimento de imagem e de tabelas pode errar. Salve uma nova ficha. Para o personal, compartilhe a prescrição por arquivo e peça ao aluno que a importe. Revise nome e descrição antes do envio. Não há acesso direto à conta do aluno.
3. Comece pela ficha ou inicie um treino livre em Treinos. Marque cada série realizada. Experimente trocar um exercício, finalizar e reabrir a ficha original. A memória da máquina fica neste dispositivo.
4. No histórico, gere um Story de 1080 × 1920 e confira a imagem antes de compartilhar. Em navegadores sem compartilhamento de arquivos, use o PNG baixado.

O novo formato mantém campos de resumo e adiciona séries aos exercícios no JSON existente. Não há regravação em massa. Antes de reverter o site, preserve o JSON e os espaços locais. Um editor antigo pode descartar detalhes ao salvar. CSV é relatório, não backup integral.

## Clubes privados

O treino individual independe desta ativação. Teste primeiro com contas fictícias, em PostgreSQL 16 ou superior, com os papéis e funções de autenticação do Supabase e public.sessions(user_id, data). Confirme backup e ausência prévia do esquema pumpi_clubs e da função pública pumpi_club. Após aprovação aplique [clubs.sql](../supabase/clubs.sql) uma vez no projeto original. O script cria os objetos em transação e não altera as tabelas de treino.

Valide convite, rotação do código, rejeição de terceiros e check-in após sincronizar um treino concluído no dia em Brasília. Cada pessoa pontua uma vez por dia em cada clube. A foto JPEG é opcional e fica no banco. O mural mostra as 12 publicações mais recentes. Antes de ampliar o uso, avalie armazenamento e retenção de fotos. Sair remove as contribuições pessoais e encerrar exclui o clube com suas publicações.

Para suspender a função preservando dados, execute apenas se necessário em manutenção:

```sql
revoke execute on function public.pumpi_club(text,jsonb) from authenticated;
```

Para reativar, restaure o GRANT do fim do script. Não repita a criação do esquema.

## Testes

Use npm ci, npm test, npm run build e npm run test:e2e com Chromium. A suíte usa dados fictícios, PostgreSQL local via PGlite e respostas simuladas de rede. Valide compartilhamento nativo, armazenamento e OCR no Safari móvel antes da publicação.
