/**
 * Esquema do banco (Cloudflare D1 / SQLite) com Drizzle ORM.
 *
 * - Notas: INTEGER em centésimos (decimal exato).
 * - Identificadores internos próprios (texto); a inscrição é única por concurso + cargo.
 * - O estado atual de cada candidato fica em `candidatos`; todo o histórico fica em
 *   `versoes_ranking` + `snapshots_classificacao` + `snapshots_estatisticas`.
 * - Estruturado para suportar outros concursos (tudo referencia `concursos`).
 */
import { sql } from "drizzle-orm"
import { check, index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"

const SIT = "('ativo','eliminado','desistente','ausente','aguardando','reintegrado','pendente')"

const agora = sql`(strftime('%Y-%m-%dT%H:%M:%fZ','now'))`
const criadoEm = () => text("criado_em").notNull().default(agora)

export const concursos = sqliteTable("concursos", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  nome: text("nome").notNull(),
  orgao: text("orgao").notNull(),
  banca: text("banca").notNull(),
  /**
   * "oficial": o concurso acompanhado (PCAL 2026).
   * "referencia": concurso anterior real (ex.: PCPE 2023) usado para validar o fluxo com documentos reais.
   * "demonstracao": dados fictícios. Os ambientes nunca se misturam: cada concurso tem seus próprios registros.
   */
  ambiente: text("ambiente", { enum: ["demonstracao", "referencia", "oficial"] }).notNull(),
  ativo: integer("ativo", { mode: "boolean" }).notNull().default(false),
  /**
   * Dados gerais extraídos dos documentos oficiais (vagas, inscritos, provas, cronograma do edital),
   * exibidos na página pública do concurso mesmo antes de existir resultado. JSON de `InfoConcurso`
   * (packages/shared/src/concurso.ts). Cada informação cita a publicação de origem.
   */
  info: text("info", { mode: "json" }),
  /**
   * Permite entrar no concurso sem número de inscrição (modo visitante: ranking, estatísticas,
   * cronograma e publicações, sem painel pessoal). Concursos sem nenhum candidato importado
   * também aceitam visitantes, para mostrar os dados do edital antes dos resultados.
   */
  acessoLivre: integer("acesso_livre", { mode: "boolean" }).notNull().default(false),
  criadoEm: criadoEm(),
})

export const cargos = sqliteTable(
  "cargos",
  {
    id: text("id").primaryKey(),
    concursoId: text("concurso_id").notNull().references(() => concursos.id, { onDelete: "restrict" }),
    slug: text("slug", { enum: ["agente", "escrivao"] }).notNull(),
    nome: text("nome").notNull(),
    notaObjetivaMax: integer("nota_objetiva_max").notNull(),
    notaDiscursivaMax: integer("nota_discursiva_max").notNull(),
    ordem: integer("ordem").notNull().default(0),
  },
  (t) => [uniqueIndex("cargos_concurso_slug_uq").on(t.concursoId, t.slug), index("cargos_concurso_idx").on(t.concursoId)],
)

export const regrasClassificacao = sqliteTable(
  "regras_classificacao",
  {
    id: text("id").primaryKey(),
    cargoId: text("cargo_id").notNull().references(() => cargos.id, { onDelete: "cascade" }),
    /** JSON de RegrasClassificacao (packages/shared/src/ranking.ts). */
    regras: text("regras", { mode: "json" }).notNull(),
    fonte: text("fonte"),
    criadoPor: text("criado_por"),
    criadoEm: criadoEm(),
  },
  (t) => [index("regras_cargo_idx").on(t.cargoId, t.criadoEm)],
)

export const publicacoes = sqliteTable(
  "publicacoes",
  {
    id: text("id").primaryKey(),
    concursoId: text("concurso_id").notNull().references(() => concursos.id, { onDelete: "restrict" }),
    titulo: text("titulo").notNull(),
    numero: text("numero"),
    data: text("data").notNull(), // AAAA-MM-DD
    categoria: text("categoria").notNull(),
    etapaId: text("etapa_id"),
    cargos: text("cargos").notNull().default("agente;escrivao"),
    descricao: text("descricao"),
    url: text("url"),
    arquivoKey: text("arquivo_key"), // R2
    criadoEm: criadoEm(),
  },
  (t) => [
    index("publicacoes_concurso_data_idx").on(t.concursoId, t.data),
    index("publicacoes_etapa_idx").on(t.etapaId),
    index("publicacoes_categoria_idx").on(t.categoria),
    check(
      "publicacoes_categoria_ck",
      sql`categoria IN ('edital','retificacao','convocacao','resultado_provisorio','resultado_definitivo','comunicado','homologacao','nomeacao')`,
    ),
  ],
)

export const etapas = sqliteTable(
  "etapas",
  {
    id: text("id").primaryKey(),
    concursoId: text("concurso_id").notNull().references(() => concursos.id, { onDelete: "restrict" }),
    tipo: text("tipo").notNull(),
    nome: text("nome").notNull(),
    descricao: text("descricao"),
    ordem: integer("ordem").notNull(),
    cargos: text("cargos").notNull().default("agente;escrivao"),
    dataInicio: text("data_inicio"),
    dataFim: text("data_fim"),
    dataResultadoPrevista: text("data_resultado_prevista"),
    status: text("status").notNull().default("aguardando"),
    publicacaoId: text("publicacao_id").references(() => publicacoes.id, { onDelete: "set null" }),
    atualizadoEm: text("atualizado_em").notNull().default(agora),
  },
  (t) => [index("etapas_concurso_ordem_idx").on(t.concursoId, t.ordem), index("etapas_status_idx").on(t.status),
    check("etapas_status_ck", sql`status IN ('concluida','em_andamento','aguardando','reagendada','suspensa')`),
  ],
)

export const candidatos = sqliteTable(
  "candidatos",
  {
    id: text("id").primaryKey(),
    concursoId: text("concurso_id").notNull().references(() => concursos.id, { onDelete: "restrict" }),
    cargoId: text("cargo_id").notNull().references(() => cargos.id, { onDelete: "restrict" }),
    inscricao: text("inscricao").notNull(),
    nome: text("nome").notNull(),
    nomeNormalizado: text("nome_normalizado").notNull(),
    modalidades: text("modalidades").notNull().default("ampla"), // "ampla;negros"
    situacao: text("situacao").notNull().default("ativo"),
    notaObjetiva: integer("nota_objetiva"),
    notaDiscursiva: integer("nota_discursiva"),
    classificacaoOficial: integer("classificacao_oficial"),
    classificacaoOficialPcd: integer("classificacao_oficial_pcd"),
    subJudice: integer("sub_judice", { mode: "boolean" }).notNull().default(false),
    anonimizado: integer("anonimizado", { mode: "boolean" }).notNull().default(false),
    criadoEm: criadoEm(),
    atualizadoEm: text("atualizado_em").notNull().default(agora),
  },
  (t) => [
    uniqueIndex("candidatos_inscricao_uq").on(t.concursoId, t.cargoId, t.inscricao),
    index("candidatos_cargo_idx").on(t.cargoId),
    index("candidatos_nome_idx").on(t.cargoId, t.nomeNormalizado),
    index("candidatos_situacao_idx").on(t.cargoId, t.situacao),
    check("candidatos_situacao_ck", sql.raw(`situacao IN ${SIT}`)),
    check("candidatos_notas_ck", sql`(nota_objetiva IS NULL OR nota_objetiva >= 0) AND (nota_discursiva IS NULL OR nota_discursiva >= 0)`),
  ],
)

export const importacoes = sqliteTable(
  "importacoes",
  {
    id: text("id").primaryKey(),
    concursoId: text("concurso_id").notNull().references(() => concursos.id),
    cargoId: text("cargo_id").notNull().references(() => cargos.id),
    etapaId: text("etapa_id").notNull().references(() => etapas.id),
    publicacaoId: text("publicacao_id").notNull().references(() => publicacoes.id),
    tipoResultado: text("tipo_resultado", { enum: ["provisorio", "definitivo"] }).notNull(),
    formato: text("formato", { enum: ["pdf", "csv", "json"] }).notNull(),
    arquivoNome: text("arquivo_nome").notNull(),
    arquivoHash: text("arquivo_hash").notNull(),
    arquivoKey: text("arquivo_key"),
    status: text("status", { enum: ["rascunho", "publicada", "descartada", "revertida", "requer_ferramenta"] }).notNull(),
    previa: text("previa", { mode: "json" }),
    totalRegistros: integer("total_registros").notNull().default(0),
    criadoPor: text("criado_por").notNull(),
    criadoEm: criadoEm(),
    publicadaEm: text("publicada_em"),
    versaoId: text("versao_id"),
  },
  (t) => [
    index("importacoes_cargo_idx").on(t.cargoId, t.criadoEm),
    index("importacoes_status_idx").on(t.status),
    index("importacoes_hash_idx").on(t.cargoId, t.publicacaoId, t.arquivoHash),
  ],
)

export const registrosImportados = sqliteTable(
  "registros_importados",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    importacaoId: text("importacao_id").notNull().references(() => importacoes.id, { onDelete: "cascade" }),
    linha: integer("linha").notNull(),
    inscricao: text("inscricao").notNull(),
    dados: text("dados", { mode: "json" }).notNull(),
    status: text("status", { enum: ["valido", "duplicado", "inconsistente", "corrigido", "ignorado"] }).notNull(),
    motivo: text("motivo"),
  },
  (t) => [index("registros_importacao_idx").on(t.importacaoId, t.linha), index("registros_inscricao_idx").on(t.inscricao)],
)

export const versoesRanking = sqliteTable(
  "versoes_ranking",
  {
    id: text("id").primaryKey(),
    cargoId: text("cargo_id").notNull().references(() => cargos.id),
    numero: integer("numero").notNull(),
    importacaoId: text("importacao_id"),
    publicacaoId: text("publicacao_id").references(() => publicacoes.id),
    etapaId: text("etapa_id").references(() => etapas.id),
    tipoResultado: text("tipo_resultado"),
    descricao: text("descricao").notNull(),
    publicadaEm: text("publicada_em").notNull(),
    ativa: integer("ativa", { mode: "boolean" }).notNull().default(false),
    restauradaDe: text("restaurada_de"),
    criadoPor: text("criado_por").notNull(),
  },
  (t) => [
    uniqueIndex("versoes_cargo_numero_uq").on(t.cargoId, t.numero),
    index("versoes_cargo_ativa_idx").on(t.cargoId, t.ativa),
  ],
)

export const snapshotsClassificacao = sqliteTable(
  "snapshots_classificacao",
  {
    versaoId: text("versao_id").notNull().references(() => versoesRanking.id, { onDelete: "cascade" }),
    candidatoId: text("candidato_id").notNull().references(() => candidatos.id, { onDelete: "cascade" }),
    posicao: integer("posicao"),
    posicaoAnterior: integer("posicao_anterior"),
    /** Posição considerando só a prova objetiva (mesmo grupo de classificados); null sem discursiva. */
    posicaoObjetiva: integer("posicao_objetiva"),
    /** Posição na última lista da etapa anterior (ver versoesDeReferencia). */
    posicaoEtapaAnterior: integer("posicao_etapa_anterior"),
    /** Posição na última lista da primeira etapa do concurso. */
    posicaoPrimeiraEtapa: integer("posicao_primeira_etapa"),
    // Os mesmos campos dentro de cada lista reservada (posições na cota), para o ranking filtrado por cota.
    posicaoAnteriorNegros: integer("posicao_anterior_negros"),
    posicaoObjetivaNegros: integer("posicao_objetiva_negros"),
    posicaoEtapaAnteriorNegros: integer("posicao_etapa_anterior_negros"),
    posicaoPrimeiraEtapaNegros: integer("posicao_primeira_etapa_negros"),
    posicaoAnteriorPcd: integer("posicao_anterior_pcd"),
    posicaoObjetivaPcd: integer("posicao_objetiva_pcd"),
    posicaoEtapaAnteriorPcd: integer("posicao_etapa_anterior_pcd"),
    posicaoPrimeiraEtapaPcd: integer("posicao_primeira_etapa_pcd"),
    posicaoOficial: integer("posicao_oficial"),
    posicaoOficialPcd: integer("posicao_oficial_pcd"),
    posicaoNegros: integer("posicao_negros"),
    posicaoPcd: integer("posicao_pcd"),
    notaObjetiva: integer("nota_objetiva"),
    notaDiscursiva: integer("nota_discursiva"),
    notaTotal: integer("nota_total"),
    situacao: text("situacao").notNull(),
    zona: text("zona").notNull(),
    zonaModalidade: text("zona_modalidade"),
    empatePendente: integer("empate_pendente", { mode: "boolean" }).notNull().default(false),
    distanciaImediatas: integer("distancia_imediatas"),
    distanciaReserva: integer("distancia_reserva"),
  },
  (t) => [
    primaryKey({ columns: [t.versaoId, t.candidatoId] }),
    index("snap_versao_posicao_idx").on(t.versaoId, t.posicao),
    index("snap_versao_negros_idx").on(t.versaoId, t.posicaoNegros),
    index("snap_versao_pcd_idx").on(t.versaoId, t.posicaoPcd),
    index("snap_versao_total_idx").on(t.versaoId, t.notaTotal),
    index("snap_versao_situacao_idx").on(t.versaoId, t.situacao),
    index("snap_candidato_idx").on(t.candidatoId),
    check("snap_situacao_ck", sql.raw(`situacao IN ${SIT}`)),
    check("snap_zona_ck", sql`zona IN ('imediatas','reserva','demais','fora')`),
  ],
)

export const snapshotsEstatisticas = sqliteTable("snapshots_estatisticas", {
  versaoId: text("versao_id").primaryKey().references(() => versoesRanking.id, { onDelete: "cascade" }),
  dados: text("dados", { mode: "json" }).notNull(),
})

export const sessoes = sqliteTable(
  "sessoes",
  {
    /** SHA-256 do token; o token em si só existe no cookie do usuário. */
    id: text("id").primaryKey(),
    /** NULL = visitante (entrou sem inscrição num concurso que permite acesso livre). */
    candidatoId: text("candidato_id").references(() => candidatos.id, { onDelete: "cascade" }),
    /** O cargo define o concurso da sessão: o acesso fica restrito a ele. */
    cargoId: text("cargo_id").notNull().references(() => cargos.id),
    criadaEm: text("criada_em").notNull().default(agora),
    expiraEm: text("expira_em").notNull(),
    revogadaEm: text("revogada_em"),
    ultimoAcessoEm: text("ultimo_acesso_em"),
  },
  (t) => [index("sessoes_candidato_idx").on(t.candidatoId), index("sessoes_expira_idx").on(t.expiraEm)],
)

/**
 * Métricas de acesso ANÔNIMAS. Nenhuma tabela liga um acesso a um candidato ou inscrição:
 * o "visitante" é um HMAC da sessão com rotação diária (não reversível e não correlacionável
 * entre dias). Não armazenamos IP nem user agent.
 */
export const metricasVisitas = sqliteTable(
  "metricas_visitas",
  {
    hora: text("hora").notNull(), // AAAA-MM-DDTHH (UTC)
    cargoId: text("cargo_id").notNull(),
    pagina: text("pagina").notNull(),
    visualizacoes: integer("visualizacoes").notNull().default(1),
  },
  (t) => [primaryKey({ columns: [t.hora, t.cargoId, t.pagina] })],
)

export const metricasVisitantes = sqliteTable(
  "metricas_visitantes",
  {
    hora: text("hora").notNull(), // AAAA-MM-DDTHH (UTC)
    visitante: text("visitante").notNull(),
    cargoId: text("cargo_id").notNull(),
  },
  (t) => [primaryKey({ columns: [t.hora, t.visitante] }), index("metricas_visitantes_hora_idx").on(t.hora, t.cargoId)],
)

/** Presença para o indicador "online agora" (limpa diariamente pelo cron). */
export const presenca = sqliteTable(
  "presenca",
  {
    visitante: text("visitante").primaryKey(),
    cargoId: text("cargo_id").notNull(),
    pagina: text("pagina"),
    vistoEm: text("visto_em").notNull(),
  },
  (t) => [index("presenca_visto_idx").on(t.vistoEm)],
)

export const administradores = sqliteTable("administradores", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  nome: text("nome").notNull(),
  papel: text("papel", { enum: ["admin", "editor"] }).notNull().default("editor"),
  ativo: integer("ativo", { mode: "boolean" }).notNull().default(true),
  criadoEm: criadoEm(),
  ultimoAcessoEm: text("ultimo_acesso_em"),
  /** Login próprio (alternativa ao Cloudflare Access): PBKDF2-SHA256 da senha. */
  senhaHash: text("senha_hash"),
  /** Segredo TOTP (base32) do aplicativo autenticador. */
  totpSegredo: text("totp_segredo"),
  /** Último passo TOTP aceito, para impedir reutilização do mesmo código. */
  totpUltimoPasso: integer("totp_ultimo_passo"),
  falhasLogin: integer("falhas_login").notNull().default(0),
  bloqueadoAte: text("bloqueado_ate"),
  /** Convite de primeiro acesso / redefinição: SHA-256 do token, validade e segredo TOTP pendente. */
  conviteHash: text("convite_hash").unique(),
  conviteExpiraEm: text("convite_expira_em"),
  conviteTotp: text("convite_totp"),
})

export const sessoesAdmin = sqliteTable(
  "sessoes_admin",
  {
    id: text("id").primaryKey(),
    adminId: text("admin_id")
      .notNull()
      .references(() => administradores.id, { onDelete: "cascade" }),
    criadaEm: text("criada_em").notNull().default(agora),
    expiraEm: text("expira_em").notNull(),
    revogadaEm: text("revogada_em"),
  },
  (t) => [index("sessoes_admin_admin_idx").on(t.adminId), index("sessoes_admin_expira_idx").on(t.expiraEm)],
)

export const logsAuditoria = sqliteTable(
  "logs_auditoria",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    atorTipo: text("ator_tipo", { enum: ["admin", "sistema"] }).notNull(),
    atorId: text("ator_id"),
    acao: text("acao").notNull(),
    entidade: text("entidade").notNull(),
    entidadeId: text("entidade_id"),
    antes: text("antes", { mode: "json" }),
    depois: text("depois", { mode: "json" }),
    justificativa: text("justificativa"),
    criadoEm: criadoEm(),
  },
  (t) => [index("logs_entidade_idx").on(t.entidade, t.entidadeId), index("logs_criado_idx").on(t.criadoEm)],
)

export const configuracoes = sqliteTable("configuracoes", {
  chave: text("chave").primaryKey(),
  valor: text("valor", { mode: "json" }).notNull(),
  atualizadoEm: text("atualizado_em").notNull().default(agora),
})
