# Arquitetura offline-first

```mermaid
flowchart LR
  UI[Telas React] -->|Grava e lê treinos e fichas| Store[Repositório do espaço ativo]
  Store -->|Transação atômica| IDB[(IndexedDB)]
  IDB -->|Operações pendentes| Sync[Sincronização]
  Sync -->|Envio confirmado e leitura paginada| Cloud[(Supabase)]
  Social[Amigos e batalhas] <-->|Sessão autenticada| Cloud
  SW[Service Worker] --> Cache[(Arquivos estáticos)]
```

## Espaços locais

A seleção persistida identifica o espaço do dispositivo ou o UID de uma conta que já abriu o app. Os dados de cada espaço incluem treinos, fichas, histórico, preferências e cache social. A autenticação online pode ficar indisponível sem bloquear o espaço local selecionado. Ao sair explicitamente, a seleção e as credenciais locais são encerradas. A confirmação de login seleciona a conta correspondente. O modo local possui espaço próprio e as gravações desse modo ficam no dispositivo.

Uma seleção local representa continuidade no mesmo perfil de navegador. Se um dispositivo for compartilhado, use a opção Sair antes de emprestá-lo. O IndexedDB é isolado pela origem e pelo perfil do navegador. A separação por UID é lógica. Criptografia por conta e bloqueio por biometria ficam para a etapa nativa.

## Persistência

`createWorkoutStore` usa um adaptador com `read(key)` e `update(key, change)`. O adaptador IndexedDB aplica a mutação síncrona dentro de uma transação e só retorna êxito no commit. O mesmo contrato permite implementar SQLite com uma transação que leia a versão atual e escreva estado e fila juntos. Um erro de persistência é apresentado na interface. A versão web guarda um snapshot por espaço, uma escolha simples para esta etapa. O roadmap prevê separar coleções e indexar paginação local para volumes maiores.

## Sincronização

Cada alteração de uma conta gera uma operação com ID próprio e payload completo, inclusive tombstone em exclusões. A fila é processada em ordem por coleção. A operação exata é descartada após confirmação do servidor. O app tenta sincronizar na abertura, no retorno da rede, ao atualizar e em intervalo enquanto aberto. Web Locks coordena o envio entre abas quando disponível. Há um envio em andamento por instância da tela. O SDK aplica os filtros de UID e a política RLS é a fronteira de autorização.

Sessões usam a API existente e leitura crescente paginada por ID. O merge compara versões e preserva operações locais ainda pendentes. Uma exclusão local continua filtrada depois do reconhecimento. O contrato atual de sessões usa exclusão física no servidor. A propagação de exclusões entre dispositivos, o controle de concorrência no servidor e a prevenção de ressurgimento por clientes antigos exigem uma versão futura da API. Com relógios divergentes, a comparação por timestamp pode escolher a versão errada. Para fichas, o SQL proposto cria tombstones remotos e rejeita versões anteriores, com empates de exclusão a favor do tombstone.

O Service Worker armazena somente arquivos públicos do build, com versão baseada no conteúdo e fallback para a navegação principal. O primeiro carregamento precisa concluir a instalação do cache. O service worker não executa a fila de sincronização em segundo plano. Fontes externas podem usar o fallback do sistema offline.

## Fronteiras externas

O Supabase mantém autenticação, sessões, perfis, amigos, batalhas e sugestões. O PR inclui um SQL opt-in apenas para fichas, sem execução remota. O e-mail de recuperação com PKCE deve voltar ao navegador que fez a solicitação. O cadastro com confirmação pode provisionar o perfil via trigger existente ou na primeira autenticação usando o username informado nos metadados.
