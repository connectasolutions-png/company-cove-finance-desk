# Etapa 25 — Validação técnica e testes automatizados

## 1. Diagnóstico do ambiente

| Item | Situação encontrada |
| --- | --- |
| Framework | React 19 + TypeScript 5.8 + Vite 8 + TanStack Start/Router + Supabase |
| Gerenciador | Bun (`bun.lock` presente) |
| Scripts (`package.json`) | `dev`, `build`, `build:dev`, `preview`, `lint`, `format`, `test`, `test:watch` |
| Script de TypeScript | **não existia** — adicionado `typecheck: tsc --noEmit` |
| Vitest | `vitest.config.ts` com `environment: jsdom`, `globals: true`, `setupFiles: ./src/test/setup.ts`, `include: src/**/*.{test,spec}.{ts,tsx}` |
| TypeScript | `strict: true`, `noEmit: true`, `noUncheckedIndexedAccess: false`, `noPropertyAccessFromIndexSignature: false` |
| ESLint | `eslint.config.js` (flat config) com `typescript-eslint`, `react-hooks`, `react-refresh` e `prettier/recommended` |
| Build | `vite build` via `@lovable.dev/vite-tanstack-config` |
| CI | **não existia** — criado `.github/workflows/ci.yml` |
| AGENTS.md | não encontrado no repositório |

## 2. Inventário real de testes

Contagem feita por inspeção dos arquivos `*.test.ts` / `*.test.tsx` (chamadas `it(` / `test(`):

| Arquivo | Casos |
| --- | --- |
| `src/test/app-routing.test.tsx` | 1 |
| `src/test/campaign-processing.test.ts` | 19 |
| `src/test/commercial-funnel.test.ts` | 18 |
| `src/test/evolution-stage1.test.ts` | 12 |
| `src/test/final-validation.test.ts` | 17 |
| `src/test/finance-completeness.test.ts` | 16 |
| `src/test/intelligence-phase6-flows.test.ts` | 8 |
| `src/test/intelligence-phase6.test.ts` | 7 |
| `src/test/ops-phase11.test.ts` | 5 |
| `src/test/partner-commerce.test.ts` | 22 |
| `src/test/phase0.test.ts` | 14 |
| `src/test/portal-phase21.test.ts` | 5 |
| `src/test/private-media.test.ts` | 3 |
| `src/test/security.test.ts` | 6 |
| `src/utils/antiban.test.ts` | 6 |
| `src/utils/finance.test.ts` | 3 |
| `src/utils/validators.test.ts` | 8 |
| **Total** | **170 casos em 17 arquivos** |

A auditoria anterior registrava 170 casos em 17 arquivos — o número se confirma.

## 3. Verificação estática de imports

Todos os símbolos importados pelos 17 arquivos de teste foram conferidos contra os `export`
reais da implementação (rotas, serviços, utilitários e tipos). Nenhum import aponta para
símbolo inexistente.

## 4. Comandos de validação

```bash
bun install --frozen-lockfile
bun run typecheck   # tsc --noEmit
bun run lint        # eslint .
bun run test        # vitest run
bun run build       # vite build
```

## 5. Integração contínua

Workflow criado em `.github/workflows/ci.yml`:

- Dispara em `pull_request` e em `push` para `main`.
- Executa, nesta ordem: `typecheck`, `lint`, `test`, `build`.
- Usa apenas variáveis públicas (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`,
  `VITE_SITE_URL`) lidas de `vars` do repositório — nenhum segredo é versionado.
- `concurrency` cancela execuções antigas do mesmo branch/PR.

## 6. Pendência de execução

O ambiente desta sessão não disponibiliza terminal (Bash). Por isso **nenhum dos comandos
acima foi executado aqui** e nenhum resultado de runner pode ser declarado. A execução
efetiva ocorre:

- localmente, pelo titular, com os comandos da seção 4; ou
- automaticamente no GitHub Actions após o push/PR que contenha o workflow.

## 7. Achados para etapas seguintes (não alterados nesta etapa)

- `src/lib/cobra/evolution-webhook-setup.server.ts` usa uma origem fixa
  (`https://project--4c418358-5c00-42fc-8911-45a03fd11d02.lovable.app`) para montar a URL de
  callback do webhook da Evolution. Em produção com domínio próprio, o callback deve usar a
  origem pública configurada (`VITE_SITE_URL`). Tratado na Etapa 26/29 para não alterar a
  integração Evolution nesta etapa.
