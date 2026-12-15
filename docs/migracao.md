# Migração e reversão dos dados locais

## O que ocorre no primeiro carregamento

1. Na mesma origem e perfil de navegador da versão anterior, o app busca as sete chaves globais conhecidas de treinos, fila, exclusões, dias, cache social, fichas e notificações.
2. Um registro `legacy-v1` no object store `records` do IndexedDB `pumpi-local` preserva o texto bruto, a versão do formato, a data de captura e um mapa de validação estrutural. Uma entrada inválida fica guardada para análise. O snapshot inicial permanece estável em reinicializações.
3. As chaves originais permanecem disponíveis para reversão. Credenciais de autenticação ficam fora do backup.
4. O histórico comprovado pela nuvem entra no espaço da conta por meio da leitura da API autenticada. As chaves globais legadas não oferecem prova geral de titularidade. Fichas somente locais, pendências, registros sem correspondência e exclusões globais permanecem na cópia de segurança, fora da UI e da fila v2.

## Procedimento de homologação

- Faça uma cópia privada das chaves legadas e do banco Supabase de homologação antes de ativar a v2 para usuários reais. Guarde os arquivos criptografados com acesso restrito e registre checksums e contagens em canal privado.
- Compare o conteúdo bruto de cada chave com `legacy-v1.entries` pelo inspetor de armazenamento do próprio navegador. Use `legacy-v1.valid` para localizar problemas de formato. Confira IDs duplicados, datas, exercícios e cargas antes de qualquer importação.
- Compare IDs e a identidade da sessão com a fonte autenticada da conta. A ausência do registro no servidor, o último login no navegador, a presença de uma pendência ou a coincidência do ID sozinha não provam titularidade.
- Para fichas e treinos exclusivamente locais, obtenha evidência de origem em exportação anterior por conta ou em backup de dispositivo com cadeia de custódia. Mantenha casos ambíguos em quarentena. O PR prepara captura e validação estrutural. A ferramenta de reconciliação e importação de registros legados exclusivos do dispositivo ainda precisa ser implementada antes de liberar a v2 para quem depende desses dados.
- Refaça a coleta das chaves originais antes de uma eventual nova tentativa após rollback. O registro de backup da primeira captura permanece deliberadamente imutável.

## Reversão

- Antes de voltar à versão anterior, preserve o banco IndexedDB integral e, em especial, `workouts:<UID>`, `workouts:device` e o outbox. O CSV do perfil é uma exportação de consulta e não contém a representação completa das fichas e operações.
- Publique o build anterior na mesma origem e aposente o Service Worker v2 no navegador, mantendo o armazenamento do site. As chaves originais estão disponíveis para a versão anterior. A v1 não lê dados novos do IndexedDB.
- Desabilite `VITE_PUMPI_PLANS_SYNC` no build de rollback. Preserve a tabela de fichas e seus tombstones se ela tiver sido ativada. Valide a retomada em um perfil de teste, com cópias fora dos ambientes de produção.
- Para evitar divergência, pause novas gravações durante a reversão e reconcilie no ambiente de homologação as gravações novas e pendentes antes de reabrir a v1 para usuários ativos.

## Ensaio com dados fictícios

O cenário `e2e/migracao.spec.js` executa o build v2 no Chromium. Na mesma origem, ele injeta as sete chaves legadas, incluindo um JSON corrompido, uma ficha de titularidade incerta e uma chave fictícia de autenticação. Confere o backup integral das chaves legadas, a classificação da entrada inválida, a exclusão da credencial do backup e a ausência de importação para o espaço local.

O cenário cria uma ficha v2, aposenta o Service Worker e abre uma página que simula a leitura do armazenamento pela v1. As chaves originais e os registros v2 permanecem íntegros. Por fim, o cenário restaura uma cópia JSON dos registros IndexedDB em um perfil novo e verifica que o app volta a exibir a ficha v2 e mantém a ficha antiga em quarentena.

O ensaio passou junto aos quatro cenários existentes. Ele valida o mecanismo de preservação e recuperação do armazenamento com dados fictícios. A página de reversão simula o acesso da v1 às chaves originais. A homologação de rollback com um deploy real e uma cópia autorizada dos dados ainda está pendente.

## Atualização do site original

A integração acrescenta uma exceção à quarentena descrita acima. Depois de consultar sessões e fichas da conta, ela recupera modelos locais quando uma sessão do servidor confirma ID, nome e lista ordenada de exercícios por grupo. A cópia recebe um ID estável com prefixo legacy- e entra na fila quando editada. A recuperação respeita exclusões e mantém o backup original. Modelos sem sessão correspondente permanecem no backup. O CSV de sessões não identifica sozinho o modelo de origem.
