# Configuração externa e homologação

- Defina `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` no ambiente de build para disponibilizar o login e os recursos de rede. Use a chave pública/publishable ou anon do cliente web. Variáveis Vite integram o bundle público. Chaves administrativas devem permanecer fora desse ambiente.
- Confirme no Supabase de homologação as tabelas `sessions`, `profiles`, `friendships`, `battles` e `suggestions`, incluindo RLS e permissões já usadas pelo cliente. Para `sessions`, confirme a coluna de ordenação `id`, a chave única usada pelo upsert, `data`, `user_id`, `updated_at` e visibilidade própria em select/update/delete. Exercite o acesso social permitido com duas contas de teste.
- Configure a Site URL e a allowlist do Supabase Auth para a origem HTTPS do app e o retorno `/?recovery=1`. Verifique SMTP, templates, confirmação de cadastro e recuperação PKCE no navegador que solicitou o link. Confirme se o provisionamento do perfil aceita `user_metadata.username` com e-mail confirmado.
- Para homologar fichas na nuvem, revise [o SQL aditivo](../supabase/workout-plans.sql), aplique-o somente em homologação, teste RLS e chamadas RPC com duas contas e então faça um build com `VITE_PUMPI_PLANS_SYNC=true`. O valor padrão mantém as fichas locais funcionais e a fila preservada. Nenhum SQL do PR foi aplicado.
- Sirva o build em HTTPS na raiz da origem configurada, com atualização do `sw.js` e dos HTMLs em cada publicação. A origem antiga é necessária para acessar o armazenamento legado. Teste em Safari/PWA iOS, Chrome/Android e web privada ou com quota reduzida.
- Para SQLite nativo, disponibilize o projeto mobile existente, o identificador do app, o projeto Xcode ou Capacitor, o provisionamento e um ambiente macOS/iOS. Verifique a associação entre URL de autenticação, WebView, sistema de arquivos e notificações do sistema.

## Ensaio com duas contas

Execute somente em um projeto Supabase separado de produção. Carregue as variáveis do aplicativo e as variáveis abaixo pelo gerenciador de segredos ou por um arquivo local ignorado pelo Git. As duas contas devem ser fictícias e já estar confirmadas.

| Variáveis | Origem |
| --- | --- |
| `PUMPI_STAGING_PROJECT_REF` | Referência do projeto isolado, conferida com a URL. |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | URL e chave pública do mesmo projeto. |
| `PUMPI_STAGING_A_EMAIL`, `PUMPI_STAGING_A_PASSWORD` | Conta de teste A. |
| `PUMPI_STAGING_B_EMAIL`, `PUMPI_STAGING_B_PASSWORD` | Conta de teste B. |

```sh
node --env-file=.env.staging.local scripts/check-staging.mjs
```

O preflight autentica as contas e verifica acesso básico de leitura. As consultas HEAD verificam o contrato de colunas sem imprimir linhas. O resultado não comprova isolamento RLS, permissões de escrita ou entrega de e-mail. Use a matriz abaixo para comprovar esses comportamentos.

| Fluxo | Critério para aprovação |
| --- | --- |
| Login e recuperação | A e B conseguem entrar separadamente. O link de recuperação chega ao e-mail de teste, abre no navegador que fez o pedido e aceita uma nova senha. |
| Treino e sincronização | A finaliza um treino fictício offline. Ele persiste ao reabrir e é enviado ao reconectar. Em outro navegador, A vê uma única sessão com a mesma carga. |
| Isolamento | Antes de qualquer amizade, B não vê o treino de A ao entrar no mesmo navegador nem ao consultá-lo com a sessão de B. B não pode gravar treinos em nome de A. |
| Amigos e batalhas | A busca B, envia convite e B aceita. A inicia uma batalha, e ambas as contas veem a mesma disputa e pontuações coerentes com os treinos fictícios. |
| Fichas na nuvem | Depois de homologar o SQL aditivo e ativar a flag, A cria, edita e exclui uma ficha em dois navegadores. B não consegue ler nem gravar a ficha de A. |

## Placar de batalhas

Aplique [a migração do placar](../supabase/battle-scores.sql) no ambiente de homologação antes de abrir o placar na prévia. Ela depende das tabelas existentes de batalhas e sessões. O histórico continua protegido pela RLS de sessões. A função retorna somente os agregados dos participantes autorizados, e compartilhar o placar é uma escolha revogável para cada batalha. Alterar participantes, modalidade ou período invalida o compartilhamento anterior.

Valide com duas contas: uma compartilha, a outra passa a ver seu placar, e a revogação o oculta. A caixa de registros distingue uma pontuação zero de uma pontuação ainda indisponível. Antes da publicação da versão, coordene a implantação aditiva da função com a implantação web em uma janela aprovada.

## Recuperação com código no app

Substitua o template **Reset Password** do Supabase de homologação pelo [modelo de código](../supabase/templates/recovery.html) e mantenha o código de e-mail com seis dígitos. Em seguida gere o build com `VITE_PUMPI_RECOVERY_CODE=true`. Ative o template e a configuração do aplicativo em conjunto antes de disponibilizar esse fluxo aos usuários. A tela ainda aceita retornos de links antigos emitidos antes da troca.

Teste com um endereço autorizado, abra o e-mail em outro aparelho e digite somente o código no Pumpi. Confirme que o código inválido não abre a redefinição e que a nova senha permite entrar. Pedidos de reenvio continuam sujeitos à cota de e-mail do Supabase. Para testes frequentes e entrega a usuários reais, configure SMTP conforme a política do projeto.

## Site integrado

Em pumpi-two.vercel.app a aplicação usa a configuração pública original do Pumpi. Prévia Vercel sem URL configurada também acessa o projeto original. Para testes isolados, defina URL e chave de teste na prévia. O projeto original usa sincronização de fichas por padrão e requer as tabelas e funções já instaladas. O modo de recuperação padrão usa links.

## Login com Google e Apple no site

No Supabase original, em Authentication → URL Configuration, mantenha o endereço oficial e as URLs de recuperação. Inclua os retornos exatos abaixo na lista permitida.

- https://pumpi-two.vercel.app/?oauth=google
- https://pumpi-two.vercel.app/?oauth=apple

Em ambos os provedores, registre o retorno do Supabase como https://nibdvppatasucybzfzet.supabase.co/auth/v1/callback e confirme o valor no painel de Authentication antes de habilitar o provedor.

1. Google Cloud → Google Auth Platform. Configure o público e consentimento, crie um cliente OAuth de aplicativo web com origem https://pumpi-two.vercel.app e o retorno acima. Use os escopos de identidade, e-mail e perfil. Cadastre o ID e o segredo em Supabase → Authentication → Providers → Google. Libere o público correto após testar.
2. Apple Developer → Certificates, Identifiers & Profiles. Associe um Services ID ao App ID com Sign in with Apple, cadastre o domínio nibdvppatasucybzfzet.supabase.co e o retorno acima. Use uma chave Sign in with Apple para assinar o segredo JWT com Team ID, Key ID e Services ID. Configure o Services ID e JWT no provedor Apple do Supabase. Programe a renovação antes do vencimento, em no máximo seis meses. Mantenha a chave privada fora do repositório, navegador do app e Vercel.
3. Habilite cada provedor separadamente. Na tela de entrada, confirme retorno no mesmo navegador, cancelamento, reentrada e preservação do histórico com uma conta de teste. Confira o perfil social de usuários novos e a criação de perfil se o projeto exigir username. A Apple pode fornecer um endereço privado e gerar uma conta distinta. Não mova dados por coincidência de e-mail.
4. Para suspender um provedor, desative-o no Supabase e reabra o login. Garanta antes um método alternativo aos usuários que dependem dele. Os testes locais simulam os serviços externos.
