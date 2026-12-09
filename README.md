# Radar PCAL 2026

Plataforma independente de acompanhamento da classificação do concurso da Polícia Civil de Alagoas (cargos de Agente e Escrivão), com dados provenientes exclusivamente de publicações oficiais.

> **Projeto em desenvolvimento por fases.** Este README será completado ao longo das fases (instalação, banco de dados, importação, deploy, backup).

## Estrutura

```
apps/web          Frontend (React + Vite + TanStack + shadcn/ui), PWA
apps/api          API (Hono + Drizzle + Cloudflare Workers/D1/R2)
packages/shared   Domínio compartilhado: classificação, simulador, estatísticas, pipeline de importação, dados fictícios
scripts/demo      Gerador de dados fictícios
scripts/importador Ferramenta Python auxiliar (PyMuPDF) para extrair resultados de PDFs
migrations        Migrations versionadas do D1
tests             Testes (Vitest, Playwright, k6)
docs              Documentação complementar
```

## Desenvolvimento rápido

```bash
pnpm install
pnpm test            # testes unitários
pnpm demo:generate   # gera dados fictícios e relatório das versões
pnpm dev             # frontend em http://localhost:5173
```
