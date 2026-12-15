# Pumpi

Aplicativo de musculação offline-first com React, Vite e Supabase.

```sh
npm ci
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

O modo local funciona sem variáveis Supabase. Para o modo conta, use [.env.example](.env.example) e configure o ambiente de build. O teste de navegador usa um projeto fictício por configuração. Para testar manualmente o cache, abra o build de produção antes de desconectar o dispositivo.

- [Decisões para contribuidores](AGENTS.md)
- [Auditoria técnica](docs/auditoria.md)
- [Inventário funcional](docs/inventario.md)
- [Arquitetura](docs/arquitetura.md)
- [Migração e reversão](docs/migracao.md)
- [Configuração externa](docs/configuracao-externa.md)
- [Roadmap](docs/roadmap.md)
- [Resultados de testes](docs/testes.md)
