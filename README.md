# Radar Policial

Plataforma independente para acompanhar a classificação em concursos policiais. O primeiro concurso acompanhado é o **PCAL 2026**, da Polícia Civil de Alagoas (cargos de **Agente** e **Escrivão**). O PCPE 2023 fica só como referência interna da administração e não aparece no site. Os dados vêm exclusivamente de publicações oficiais das bancas e dos Diários Oficiais.

> **Aviso.** A plataforma não pertence a nenhuma polícia, governo ou banca (como a Polícia Civil de Alagoas ou o Cebraspe) e não usa símbolos oficiais. Em caso de divergência, prevalecem os documentos oficiais.

## Sumário

1. [Como funciona](#como-funciona)
2. [Estrutura do repositório](#estrutura-do-repositório)
3. [Requisitos](#requisitos)
4. [Rodando localmente](#rodando-localmente)
5. [Ambientes de dados: referência, demonstração e oficial](#ambientes-de-dados)
6. [Importando resultados](#importando-resultados)
7. [Área administrativa](#área-administrativa)
8. [Métricas de acesso](#métricas-de-acesso)
9. [Testes](#testes)
10. [Deploy na Cloudflare](#deploy-na-cloudflare)
11. [Backup e restauração](#backup-e-restauração)
12. [Segurança e privacidade](#segurança-e-privacidade)
13. [Limitações conhecidas](#limitações-conhecidas)

## Como funciona

- **Candidato:** escolhe o **concurso** e o cargo e informa o número de inscrição. O acesso fica restrito ao concurso escolhido. Não há senha, CPF nem e-mail.
  - **Sem inscrição (visitante):** permitido em concursos com acesso livre e em concursos que ainda não têm resultado publicado (hoje a PCAL 2026). O visitante vê "Sobre o concurso", ranking, estatísticas, simulador, cronograma e publicações, sem painel pessoal nem evolução. Quando sai o primeiro resultado de um concurso sem acesso livre, as sessões de visitante dele deixam de valer e passa a ser exigida a inscrição. A sessão dura 30 dias em um cookie `HttpOnly`, `Secure` e `SameSite=Lax`.
  - Telas: Meu painel, Ranking, Estatísticas, Evolução, Simulador, Cronograma e Publicações.
  - O candidato **só visualiza**. As únicas ações que chegam ao servidor são entrar, sair e o registro anônimo de visita para as métricas. O simulador roda inteiramente no navegador e não grava nada.
- **Administração:** fica em `/admin`, protegida por login próprio (e-mail, senha e código de aplicativo autenticador) ou, se configurado, pelo Cloudflare Access (SSO + MFA), sempre com uma lista de administradores no banco.
  - Telas: Dashboard, Importação, Candidatos, Etapas, Publicações, Histórico, Métricas e Configurações.
- **Classificação:** é recalculada pela plataforma a cada publicação importada e gera uma **versão** do ranking.
  - Toda versão fica guardada, com snapshot de posições e estatísticas, e pode ser restaurada.
  - Notas são armazenadas como inteiros em centésimos, para evitar erro de arredondamento.
  - Quando a lista importada traz a nota da discursiva (redação), cada classificado ganha também a posição que teria **só pela objetiva**, no mesmo grupo de classificados. O ranking mostra a diferença na coluna **Redação** (↑ posições ganhas, ↓ perdidas). Notas objetivas iguais dividem a mesma posição.
  - A cada lista importada, o ranking também mostra quantas posições cada candidato ganhou ou perdeu **desde a etapa anterior** (coluna **Etapa**, comparada com a última lista da etapa anterior, então provisório → definitivo da mesma etapa não zera o ganho) e **desde a primeira etapa** (coluna **Início**). Versões desfeitas por uma restauração não entram na comparação.
  - O ranking pode ser filtrado por lista: **Todos**, **PPP** (cota racial; PPIQ no edital da PCAL 2026) ou **PcD**. Na lista de uma cota, a posição é a posição dentro da cota, a coluna **Geral** mostra a posição na classificação geral e as colunas **Var.**, **Etapa**, **Início** e **Redação** comparam posições dentro da própria cota. A marcação de cota vem das sublistas dos editais do Cebraspe (PcD e cota racial) ou da coluna `modalidades` no CSV (`ampla;negros`, `ampla;pcd`, aceitando também `ppp` e `ppiq`).

### Arquitetura

Um único Cloudflare Worker serve o frontend estático (`apps/web/dist`) e a API (`/api/*`). Não há microsserviços, Firebase, Redis nem WebSockets.

| Camada | Tecnologias |
|---|---|
| Frontend | React 19, TypeScript estrito, Vite, Tailwind CSS 4, shadcn/ui, TanStack Router/Query/Table/Virtual, Recharts, Zod, React Hook Form, Sonner |
| API | Hono, Drizzle ORM, Cloudflare Workers, D1 (SQLite), R2 (PDFs), Turnstile, Rate Limiting |
| Importador | Python 3 + PyMuPDF (PDF do Cebraspe → JSON) |
| Testes | Vitest (domínio), Playwright (E2E), k6 (carga), Lighthouse |

## Estrutura do repositório

```
apps/web              Frontend (React + Vite)
apps/api              API (Hono + Drizzle) e Worker
packages/shared       Domínio compartilhado: classificação, desempate, simulador, estatísticas, pipeline de importação
migrations            Migrations versionadas do D1 (geradas pelo drizzle-kit)
scripts/importador    Ferramenta Python: extrai listas de PDFs do Cebraspe e converte CSV
scripts/referencia    Dados reais do concurso PCPE 2023 (Cebraspe), usados como referência
scripts/demo          Gerador de dados fictícios (usado nos testes E2E)
tests/unit            Testes unitários (Vitest)
tests/e2e             Testes de ponta a ponta (Playwright)
tests/carga           Teste de carga (k6)
.github/workflows     CI (tipos, testes, build e E2E)
```

## Requisitos

- Node.js 22+ e pnpm 10 (`corepack enable`)
- Python 3.10+ com `pip install pymupdf`. Só é necessário para importar PDFs e para gerar os dados de referência.
- Conta Cloudflare, apenas para o deploy. Localmente, o `wrangler` simula D1, R2 e o Worker.

## Rodando localmente

```bash
pnpm install
cp .dev.vars.example .dev.vars        # gere um SESSION_SECRET aleatório
pnpm referencia:preparar              # baixa os editais do PCPE 2023 (uma vez, ~70 PDFs)
pnpm db:reset:local                   # cria o banco local e carrega os dados de referência
pnpm build                            # o Worker serve o build do frontend
pnpm dev:api                          # API + frontend em http://localhost:8787
pnpm dev                              # opcional: Vite com recarga rápida em http://localhost:5173
```

- Para entrar como candidato, use uma inscrição listada em `scripts/referencia/pcpe2023/out/inscricoes-teste.md`. Por exemplo, Agente `10015304`, aprovado no resultado final.
- A área administrativa fica em `/admin`. Em desenvolvimento, o e-mail de `ADMIN_DEV_EMAIL` (`.dev.vars`) é tratado como administrador sem o Cloudflare Access. Isso só vale com `ENVIRONMENT=development`.
- Sem acesso à internet para baixar os editais, use os dados fictícios: `pnpm db:migrate:local && pnpm db:seed:demo`.

### Scripts úteis

| Comando | O que faz |
|---|---|
| `pnpm test` | Testes unitários |
| `pnpm typecheck` | Checagem de tipos em todos os pacotes |
| `pnpm e2e` | Build + banco E2E isolado + Playwright |
| `pnpm db:reset:local` | Apaga e recria o banco local com os dados de referência |
| `pnpm db:seed:demo` | Carrega o concurso fictício de demonstração |
| `pnpm referencia:preparar` | Baixa os editais do PCPE 2023 e extrai as listas |
| `pnpm deploy` | Build e deploy em produção |

## Ambientes de dados

Cada concurso no banco tem um **ambiente**, exibido em um aviso no site sempre que não for o oficial.

| Ambiente | Uso |
|---|---|
| `referencia` | Dados **reais** do concurso PCPE 2023 (Polícia Civil de Pernambuco, Cebraspe). Esse concurso tem cargos e etapas equivalentes aos da PCAL. A plataforma funciona com eles enquanto a PCAL não publica resultados. |
| `demonstracao` | Dados fictícios gerados por `scripts/demo`, usados nos testes E2E. |
| `oficial` | O concurso da PCAL 2026, cadastrado com os dados já publicados pelo Cebraspe (`scripts/oficial/pcal2026`). |

O concurso exibido no site é escolhido em **Admin → Configurações → Concurso exibido no site**. Trocar de concurso encerra todas as sessões de candidatos.

### Como os dados de referência são montados

1. `scripts/referencia/pcpe2023/manifesto.json` descreve o concurso:
   - cargos, vagas e regras;
   - as 10 etapas;
   - os 19 **passos**: cada passo é um edital, as listas que ele contém e a ação para quem não aparece nelas.
2. `pnpm referencia:preparar` (`preparar_pcpe.py`) baixa os PDFs para `pcpe2023/cache/`, que não é versionado. Em seguida, extrai cada lista com o importador Python e grava `out/passo-NN-<cargo>.json` e `out/publicacoes.json`.
3. `pnpm referencia:seed` (`seed.ts`) passa cada arquivo pelo **mesmo pipeline** da importação administrativa e gera `out/seed.sql`. São versões 1 a 16 (Agente) e 1 a 19 (Escrivão).

## Importando resultados

O fluxo é sempre: **PDF oficial → JSON/CSV → prévia → confirmação → nova versão**.

### 1. Converter o PDF

```bash
# Ver quais listas o PDF contém (itens do edital, cargos, colunas)
python3 scripts/importador/importador.py inspecionar edital.pdf

# Converter as listas de um cargo
python3 scripts/importador/importador.py converter edital.pdf \
  --cargo agente --listas 1.1.1,1.1.1.1 --tipo-resultado definitivo -o agente.json
```

- `--nota-minima COLUNA=VALOR` aplica uma regra do edital. Por exemplo, `digitacao=0.01` elimina quem tirou zero.
- `--estrito` faz o comando falhar se houver qualquer aviso de leitura.
- CSV também é aceito, com cabeçalho e separador `;` ou `,`. As colunas reconhecidas são `inscricao`, `nome`, `modalidades`, `notaObjetiva`, `notaDiscursiva`, `situacao`, `classificacaoOficial` e `subJudice`.

### 2. Importar no painel

Em **Admin → Importação de resultados**:

1. Envie o arquivo `.json` ou `.csv`.
2. Escolha o cargo, a etapa e a publicação oficial de origem. Se a publicação ainda não existir, cadastre-a antes em **Publicações**.
3. Escolha o que acontece com os candidatos que **não aparecem** no arquivo:
   - **manter**: o padrão;
   - **marcar como pendente**: para resultados provisórios;
   - **eliminar**: só quando o edital determinar, por exemplo numa relação final de aptos ou numa convocação com cláusula de barreira.
4. **Gere a prévia.** Ela compara o arquivo com o estado atual e mostra novos candidatos, notas alteradas, mudanças de situação, inscrições não encontradas, erros e o impacto nos cortes. **Nada fica público nesse passo:** a importação fica salva como rascunho.
5. **Publique** com uma descrição e uma justificativa. A publicação recalcula a prévia sobre o estado atual. Ela é recusada se outra versão tiver sido publicada desde a prévia. Depois grava tudo em um único lote atômico do D1 e registra a auditoria.

## Área administrativa

| Tela | Para quê |
|---|---|
| Dashboard | Resumo por cargo (versão ativa, concorrendo, pendentes), online agora, últimas importações e atividade recente |
| Importação | Fluxo descrito acima, com lista de rascunhos e importações publicadas |
| Candidatos | Busca por nome ou inscrição. Permite corrigir o nome exibido e anonimizar a pedido do titular. Notas e situações só mudam por importação. |
| Etapas | Cadastro das etapas do concurso, por cargo |
| Publicações | Editais oficiais, com link e PDF anexado (guardado no R2) |
| Histórico | Versões do ranking, com **restauração** (cria uma nova versão a partir do snapshot), e registro de auditoria |
| Métricas | Acessos em tempo real e histórico (veja abaixo) |
| Configurações | Exibir nomes, exigir Turnstile, concurso ativo, regras de classificação (vagas, pesos, desempate) e administradores |

Papéis: **admin** pode tudo. **Editor** importa e edita cadastros, mas não restaura versões, não altera configurações nem regras, não troca o concurso ativo e não gerencia administradores.

## Métricas de acesso

As métricas são anônimas e ficam no próprio banco, sem serviço externo de analytics.

- **Online agora:** visitantes vistos nos últimos 5 minutos, por cargo e por página. A tela se atualiza sozinha a cada 15 segundos, por *polling*.
- **Histórico:** visualizações e visitantes únicos por hora (24 h) ou por dia (7, 30 e 90 dias), separados por cargo, além das páginas mais vistas. Os dias seguem o horário de Alagoas (UTC−3).
- **Privacidade:**
  - o visitante é um identificador `HMAC(segredo, sessão + dia)`, que muda todo dia;
  - não se grava IP nem inscrição, e nenhum acesso fica ligado a um candidato;
  - a presença é apagada após 1 dia, e as métricas após 400 dias, pelo cron diário.

## Testes

```bash
pnpm test        # unitários: classificação, desempate, simulador, pipeline de importação
pnpm e2e         # Playwright contra o Worker real, com banco isolado (.wrangler/e2e) e dados fictícios
```

- Os testes E2E cobrem:
  - acesso do candidato e cookie de sessão;
  - todas as telas do candidato e do admin;
  - proteção anti-CSRF e contra outras origens;
  - cabeçalhos de segurança;
  - métricas;
  - o ciclo prévia → publicação → restauração.
- **Carga (k6):** rode contra homologação, nunca contra produção sem aviso.

  ```bash
  k6 run -e BASE=https://homologacao.exemplo -e CARGO=agente -e INSCRICOES=10015304,10034227 tests/carga/k6.js
  ```

  O cenário sobe a 200 usuários simultâneos. Os limites são p95 do painel abaixo de 400 ms, do ranking abaixo de 500 ms e menos de 1% de erros.
- **Lighthouse:** `npx lighthouse http://localhost:8787/ --only-categories=performance,accessibility,best-practices,seo`.
  - Acessibilidade fica em 100.
  - SEO fica baixo de propósito: `robots.txt` e `X-Robots-Tag` impedem a indexação, para que nomes de candidatos não apareçam em buscadores.
- **CI:** `.github/workflows/ci.yml` roda tipos, testes unitários, build, a ferramenta Python e os testes E2E em cada pull request.

## Deploy na Cloudflare

### 1. Recursos

```bash
pnpm exec wrangler login
pnpm exec wrangler d1 create radar-pcal          # copie o database_id para wrangler.jsonc (env.production)
pnpm exec wrangler r2 bucket create radar-pcal-arquivos
```

Em `wrangler.jsonc`, ajuste também os `namespace_id` dos rate limiters, se necessário.

### 2. Segredos e variáveis

```bash
pnpm exec wrangler secret put SESSION_SECRET --env production        # 32+ caracteres aleatórios (openssl rand -base64 48)
pnpm exec wrangler secret put TURNSTILE_SECRET_KEY --env production  # opcional, para exigir Turnstile no acesso
```

Em `wrangler.jsonc` → `env.production.vars`, preencha:

- `ACCESS_TEAM_DOMAIN`: por exemplo `suaequipe.cloudflareaccess.com`;
- `ACCESS_AUD`: a tag *Application Audience* da aplicação do Access;
- `TURNSTILE_SITE_KEY`: se usar Turnstile.

**Nunca** defina `ADMIN_DEV_EMAIL` em produção. Ele também é ignorado fora de `ENVIRONMENT=development`.

### 3. Login da área administrativa

Há duas formas de proteger o `/admin`. A API escolhe sozinha: se `ACCESS_TEAM_DOMAIN` e `ACCESS_AUD` estiverem preenchidos, vale o Cloudflare Access; senão, vale o login próprio.

#### Login próprio (padrão)

Cada administrador entra em `/admin/entrar` com **e-mail, senha e o código de 6 dígitos de um aplicativo autenticador** (TOTP: Google Authenticator, Microsoft Authenticator, 1Password etc.).

- Senha com no mínimo 12 caracteres, guardada com PBKDF2-SHA256 (100.000 iterações, sal aleatório).
- Sessão própria em cookie `__Host-radar_admin` (`HttpOnly`, `Secure`, `SameSite=Strict`), válida por 12 horas, com só o hash do token no banco (`sessoes_admin`). Sair revoga a sessão.
- Rate limiting por IP e bloqueio da conta por 15 minutos após 5 tentativas erradas seguidas. Códigos TOTP não podem ser reutilizados.
- Login, falhas, bloqueios e definição de senha ficam em `logs_auditoria`.
- **Primeiro acesso e redefinição** por link de convite de uso único, válido por 48 horas: o administrador abre o link, cria a senha e lê o QR code no app.

Para gerar o primeiro link (o e-mail precisa já estar em `administradores`, veja o passo 4):

```bash
pnpm admin:convite seu-email@exemplo.com --producao
```

Depois disso, os próximos links podem ser gerados no próprio painel, em **Configurações → Administradores → Gerar link de acesso** (ou **Redefinir acesso**).

#### Cloudflare Access (opcional)

1. Em **Zero Trust → Access → Applications**, crie uma aplicação *Self-hosted* com **dois caminhos** no domínio do site:
   - `/admin`, que cobre as telas;
   - `/api/admin`, que cobre a API.
2. Crie uma política *Allow* para os e-mails dos administradores, com **MFA obrigatório** (por exemplo, *Require → Authentication method → mfa*).
3. Copie a *Application Audience (AUD) Tag* para `ACCESS_AUD`.

A API valida o JWT do Access em toda requisição, conferindo assinatura, audiência e expiração. Depois exige que o e-mail esteja ativo na tabela `administradores`. Sem `ACCESS_TEAM_DOMAIN` e `ACCESS_AUD`, vale o login próprio descrito acima.

### 4. Banco e primeiro administrador

```bash
pnpm exec wrangler d1 migrations apply DB --remote --env production

pnpm exec wrangler d1 execute DB --remote --env production --command \
  "INSERT INTO administradores (id, email, nome, papel) VALUES ('adm_1', 'seu-email@exemplo.com', 'Seu nome', 'admin')"

# Dados de referência (PCPE 2023) enquanto a PCAL não publica resultados:
pnpm referencia:preparar && pnpm referencia:seed
pnpm exec wrangler d1 execute DB --remote --env production --file scripts/referencia/pcpe2023/out/seed.sql
```

### 5. Publicar

```bash
pnpm deploy
```

O Worker se chama `app` e é publicado em **https://app.radarpolicial.workers.dev** (o subdomínio `radarpolicial.workers.dev` é o da conta Cloudflare). O banco D1 e o bucket R2 mantêm o nome técnico `radar-pcal`.

Associe um domínio próprio ao Worker em **Workers → app → Settings → Domains & Routes**. Antes de divulgar, confira se `/admin` pede o login do Access.

## Backup e restauração

- **D1 Time Travel:** a Cloudflare mantém pontos de restauração do banco por 30 dias.

  ```bash
  pnpm exec wrangler d1 time-travel info DB --env production
  pnpm exec wrangler d1 time-travel restore DB --env production --timestamp <ISO-8601>
  ```

- **Exportação periódica**, por exemplo antes de cada importação grande:

  ```bash
  pnpm exec wrangler d1 export DB --remote --env production --output backup-$(date +%F).sql
  ```

- **Versões do ranking:** para desfazer uma importação, use **Admin → Histórico → Restaurar**. Isso não apaga nada: cria uma nova versão igual à escolhida e registra a ação na auditoria.
- **PDFs:** ficam no R2 e também podem ser baixados de novo das fontes oficiais.

## Segurança e privacidade

- **Dados mínimos.** Não se armazena nem publica CPF, endereço, telefone, dados médicos, informações psicológicas ou motivo individual de eliminação em avaliações sensíveis.
- **Inscrições.**
  - Nunca vão na URL.
  - Aparecem **mascaradas** (`•••••171`) para candidatos; só o administrador vê o número completo.
  - Não são gravadas em logs nem nas métricas.
- **Nomes.** São exibidos porque as listas do Cebraspe são públicas e nominais. Há uma opção para ocultá-los e anonimização individual a pedido do titular.
- **Sessões.** O token aleatório fica num cookie `HttpOnly` e `Secure`, e no banco só o hash SHA-256. Sair revoga a sessão no servidor.
- **API.**
  - Todas as respostas levam `Cache-Control: private, no-store`, sem cache público de dados personalizados.
  - As consultas pesadas (ranking e estatísticas) usam o cache interno do Worker, com chave por versão de dados, e só para conteúdo igual para todos.
  - Há rate limiting no acesso (10 por minuto) e na API (120 por minuto).
  - Requisições que alteram estado exigem o cabeçalho `X-Radar-Request` e origem igual ao site (anti-CSRF).
  - Os corpos são validados com Zod e têm limite de tamanho.
- **Páginas.** O arquivo `apps/web/public/_headers` aplica Content-Security-Policy restritiva (só `'self'` e Turnstile), `frame-ancestors 'none'`, `X-Frame-Options`, `Permissions-Policy` e `nosniff`.
- **Sem cache offline.** A plataforma não é PWA e não usa service worker.
- **Importações.** Nada importado fica público antes da confirmação do administrador. Toda ação administrativa vai para `logs_auditoria`.

## Limitações conhecidas

- **Desempate por idade:** o critério "maior idade" depende de um dado que não é publicado. Empates que dependem dele ficam marcados como **pendentes** e mostram a posição oficial ao lado.
- **Classificação oficial antiga:** quando um candidato some de uma lista posterior, a classificação oficial de uma lista anterior continua exibida até a próxima publicação que o inclua.
- **Concurso da PCAL 2026:** cadastrado pela migration `0002_pcal2026_dados.sql`, gerada a partir de `scripts/oficial/pcal2026/manifesto.json` (edital, vagas, inscritos, provas, regras, cronograma do Anexo I e os 15 documentos publicados até 09/12/2026). Para atualizar com novos documentos, edite o manifesto e rode `pnpm oficial:pcal2026 000N_pcal2026_atualizacao` para gerar uma nova migration. Para importar resultados da PCAL pelo painel, ative-a em **Admin → Configurações → Concurso exibido no site** (a área administrativa trabalha sobre o concurso ativo).
