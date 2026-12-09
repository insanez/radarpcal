CREATE TABLE `administradores` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`nome` text NOT NULL,
	`papel` text DEFAULT 'editor' NOT NULL,
	`ativo` integer DEFAULT true NOT NULL,
	`criado_em` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`ultimo_acesso_em` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `administradores_email_unique` ON `administradores` (`email`);--> statement-breakpoint
CREATE TABLE `candidatos` (
	`id` text PRIMARY KEY NOT NULL,
	`concurso_id` text NOT NULL,
	`cargo_id` text NOT NULL,
	`inscricao` text NOT NULL,
	`nome` text NOT NULL,
	`nome_normalizado` text NOT NULL,
	`modalidades` text DEFAULT 'ampla' NOT NULL,
	`situacao` text DEFAULT 'ativo' NOT NULL,
	`nota_objetiva` integer,
	`nota_discursiva` integer,
	`classificacao_oficial` integer,
	`classificacao_oficial_pcd` integer,
	`sub_judice` integer DEFAULT false NOT NULL,
	`anonimizado` integer DEFAULT false NOT NULL,
	`criado_em` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`atualizado_em` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`concurso_id`) REFERENCES `concursos`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`cargo_id`) REFERENCES `cargos`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "candidatos_situacao_ck" CHECK(situacao IN ('ativo','eliminado','desistente','ausente','aguardando','reintegrado','pendente')),
	CONSTRAINT "candidatos_notas_ck" CHECK((nota_objetiva IS NULL OR nota_objetiva >= 0) AND (nota_discursiva IS NULL OR nota_discursiva >= 0))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `candidatos_inscricao_uq` ON `candidatos` (`concurso_id`,`cargo_id`,`inscricao`);--> statement-breakpoint
CREATE INDEX `candidatos_cargo_idx` ON `candidatos` (`cargo_id`);--> statement-breakpoint
CREATE INDEX `candidatos_nome_idx` ON `candidatos` (`cargo_id`,`nome_normalizado`);--> statement-breakpoint
CREATE INDEX `candidatos_situacao_idx` ON `candidatos` (`cargo_id`,`situacao`);--> statement-breakpoint
CREATE TABLE `cargos` (
	`id` text PRIMARY KEY NOT NULL,
	`concurso_id` text NOT NULL,
	`slug` text NOT NULL,
	`nome` text NOT NULL,
	`nota_objetiva_max` integer NOT NULL,
	`nota_discursiva_max` integer NOT NULL,
	`ordem` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`concurso_id`) REFERENCES `concursos`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cargos_concurso_slug_uq` ON `cargos` (`concurso_id`,`slug`);--> statement-breakpoint
CREATE INDEX `cargos_concurso_idx` ON `cargos` (`concurso_id`);--> statement-breakpoint
CREATE TABLE `concursos` (
	`id` text PRIMARY KEY NOT NULL,
	`slug` text NOT NULL,
	`nome` text NOT NULL,
	`orgao` text NOT NULL,
	`banca` text NOT NULL,
	`ambiente` text NOT NULL,
	`ativo` integer DEFAULT false NOT NULL,
	`criado_em` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `concursos_slug_unique` ON `concursos` (`slug`);--> statement-breakpoint
CREATE TABLE `configuracoes` (
	`chave` text PRIMARY KEY NOT NULL,
	`valor` text NOT NULL,
	`atualizado_em` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `etapas` (
	`id` text PRIMARY KEY NOT NULL,
	`concurso_id` text NOT NULL,
	`tipo` text NOT NULL,
	`nome` text NOT NULL,
	`descricao` text,
	`ordem` integer NOT NULL,
	`cargos` text DEFAULT 'agente;escrivao' NOT NULL,
	`data_inicio` text,
	`data_fim` text,
	`data_resultado_prevista` text,
	`status` text DEFAULT 'aguardando' NOT NULL,
	`publicacao_id` text,
	`atualizado_em` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`concurso_id`) REFERENCES `concursos`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`publicacao_id`) REFERENCES `publicacoes`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "etapas_status_ck" CHECK(status IN ('concluida','em_andamento','aguardando','reagendada','suspensa'))
);
--> statement-breakpoint
CREATE INDEX `etapas_concurso_ordem_idx` ON `etapas` (`concurso_id`,`ordem`);--> statement-breakpoint
CREATE INDEX `etapas_status_idx` ON `etapas` (`status`);--> statement-breakpoint
CREATE TABLE `importacoes` (
	`id` text PRIMARY KEY NOT NULL,
	`concurso_id` text NOT NULL,
	`cargo_id` text NOT NULL,
	`etapa_id` text NOT NULL,
	`publicacao_id` text NOT NULL,
	`tipo_resultado` text NOT NULL,
	`formato` text NOT NULL,
	`arquivo_nome` text NOT NULL,
	`arquivo_hash` text NOT NULL,
	`arquivo_key` text,
	`status` text NOT NULL,
	`previa` text,
	`total_registros` integer DEFAULT 0 NOT NULL,
	`criado_por` text NOT NULL,
	`criado_em` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`publicada_em` text,
	`versao_id` text,
	FOREIGN KEY (`concurso_id`) REFERENCES `concursos`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`cargo_id`) REFERENCES `cargos`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`etapa_id`) REFERENCES `etapas`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`publicacao_id`) REFERENCES `publicacoes`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `importacoes_cargo_idx` ON `importacoes` (`cargo_id`,`criado_em`);--> statement-breakpoint
CREATE INDEX `importacoes_status_idx` ON `importacoes` (`status`);--> statement-breakpoint
CREATE INDEX `importacoes_hash_idx` ON `importacoes` (`cargo_id`,`publicacao_id`,`arquivo_hash`);--> statement-breakpoint
CREATE TABLE `logs_auditoria` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`ator_tipo` text NOT NULL,
	`ator_id` text,
	`acao` text NOT NULL,
	`entidade` text NOT NULL,
	`entidade_id` text,
	`antes` text,
	`depois` text,
	`justificativa` text,
	`criado_em` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `logs_entidade_idx` ON `logs_auditoria` (`entidade`,`entidade_id`);--> statement-breakpoint
CREATE INDEX `logs_criado_idx` ON `logs_auditoria` (`criado_em`);--> statement-breakpoint
CREATE TABLE `metricas_visitantes` (
	`hora` text NOT NULL,
	`visitante` text NOT NULL,
	`cargo_id` text NOT NULL,
	PRIMARY KEY(`hora`, `visitante`)
);
--> statement-breakpoint
CREATE INDEX `metricas_visitantes_hora_idx` ON `metricas_visitantes` (`hora`,`cargo_id`);--> statement-breakpoint
CREATE TABLE `metricas_visitas` (
	`hora` text NOT NULL,
	`cargo_id` text NOT NULL,
	`pagina` text NOT NULL,
	`visualizacoes` integer DEFAULT 1 NOT NULL,
	PRIMARY KEY(`hora`, `cargo_id`, `pagina`)
);
--> statement-breakpoint
CREATE TABLE `presenca` (
	`visitante` text PRIMARY KEY NOT NULL,
	`cargo_id` text NOT NULL,
	`pagina` text,
	`visto_em` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `presenca_visto_idx` ON `presenca` (`visto_em`);--> statement-breakpoint
CREATE TABLE `publicacoes` (
	`id` text PRIMARY KEY NOT NULL,
	`concurso_id` text NOT NULL,
	`titulo` text NOT NULL,
	`numero` text,
	`data` text NOT NULL,
	`categoria` text NOT NULL,
	`etapa_id` text,
	`cargos` text DEFAULT 'agente;escrivao' NOT NULL,
	`descricao` text,
	`url` text,
	`arquivo_key` text,
	`criado_em` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`concurso_id`) REFERENCES `concursos`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "publicacoes_categoria_ck" CHECK(categoria IN ('edital','retificacao','convocacao','resultado_provisorio','resultado_definitivo','comunicado','homologacao','nomeacao'))
);
--> statement-breakpoint
CREATE INDEX `publicacoes_concurso_data_idx` ON `publicacoes` (`concurso_id`,`data`);--> statement-breakpoint
CREATE INDEX `publicacoes_etapa_idx` ON `publicacoes` (`etapa_id`);--> statement-breakpoint
CREATE INDEX `publicacoes_categoria_idx` ON `publicacoes` (`categoria`);--> statement-breakpoint
CREATE TABLE `registros_importados` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`importacao_id` text NOT NULL,
	`linha` integer NOT NULL,
	`inscricao` text NOT NULL,
	`dados` text NOT NULL,
	`status` text NOT NULL,
	`motivo` text,
	FOREIGN KEY (`importacao_id`) REFERENCES `importacoes`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `registros_importacao_idx` ON `registros_importados` (`importacao_id`,`linha`);--> statement-breakpoint
CREATE INDEX `registros_inscricao_idx` ON `registros_importados` (`inscricao`);--> statement-breakpoint
CREATE TABLE `regras_classificacao` (
	`id` text PRIMARY KEY NOT NULL,
	`cargo_id` text NOT NULL,
	`regras` text NOT NULL,
	`fonte` text,
	`criado_por` text,
	`criado_em` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	FOREIGN KEY (`cargo_id`) REFERENCES `cargos`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `regras_cargo_idx` ON `regras_classificacao` (`cargo_id`,`criado_em`);--> statement-breakpoint
CREATE TABLE `sessoes` (
	`id` text PRIMARY KEY NOT NULL,
	`candidato_id` text NOT NULL,
	`cargo_id` text NOT NULL,
	`criada_em` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`expira_em` text NOT NULL,
	`revogada_em` text,
	`ultimo_acesso_em` text,
	FOREIGN KEY (`candidato_id`) REFERENCES `candidatos`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`cargo_id`) REFERENCES `cargos`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `sessoes_candidato_idx` ON `sessoes` (`candidato_id`);--> statement-breakpoint
CREATE INDEX `sessoes_expira_idx` ON `sessoes` (`expira_em`);--> statement-breakpoint
CREATE TABLE `snapshots_classificacao` (
	`versao_id` text NOT NULL,
	`candidato_id` text NOT NULL,
	`posicao` integer,
	`posicao_anterior` integer,
	`posicao_oficial` integer,
	`posicao_oficial_pcd` integer,
	`posicao_negros` integer,
	`posicao_pcd` integer,
	`nota_objetiva` integer,
	`nota_discursiva` integer,
	`nota_total` integer,
	`situacao` text NOT NULL,
	`zona` text NOT NULL,
	`zona_modalidade` text,
	`empate_pendente` integer DEFAULT false NOT NULL,
	`distancia_imediatas` integer,
	`distancia_reserva` integer,
	PRIMARY KEY(`versao_id`, `candidato_id`),
	FOREIGN KEY (`versao_id`) REFERENCES `versoes_ranking`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`candidato_id`) REFERENCES `candidatos`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "snap_situacao_ck" CHECK(situacao IN ('ativo','eliminado','desistente','ausente','aguardando','reintegrado','pendente')),
	CONSTRAINT "snap_zona_ck" CHECK(zona IN ('imediatas','reserva','demais','fora'))
);
--> statement-breakpoint
CREATE INDEX `snap_versao_posicao_idx` ON `snapshots_classificacao` (`versao_id`,`posicao`);--> statement-breakpoint
CREATE INDEX `snap_versao_total_idx` ON `snapshots_classificacao` (`versao_id`,`nota_total`);--> statement-breakpoint
CREATE INDEX `snap_versao_situacao_idx` ON `snapshots_classificacao` (`versao_id`,`situacao`);--> statement-breakpoint
CREATE INDEX `snap_candidato_idx` ON `snapshots_classificacao` (`candidato_id`);--> statement-breakpoint
CREATE TABLE `snapshots_estatisticas` (
	`versao_id` text PRIMARY KEY NOT NULL,
	`dados` text NOT NULL,
	FOREIGN KEY (`versao_id`) REFERENCES `versoes_ranking`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `versoes_ranking` (
	`id` text PRIMARY KEY NOT NULL,
	`cargo_id` text NOT NULL,
	`numero` integer NOT NULL,
	`importacao_id` text,
	`publicacao_id` text,
	`etapa_id` text,
	`tipo_resultado` text,
	`descricao` text NOT NULL,
	`publicada_em` text NOT NULL,
	`ativa` integer DEFAULT false NOT NULL,
	`restaurada_de` text,
	`criado_por` text NOT NULL,
	FOREIGN KEY (`cargo_id`) REFERENCES `cargos`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`publicacao_id`) REFERENCES `publicacoes`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`etapa_id`) REFERENCES `etapas`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `versoes_cargo_numero_uq` ON `versoes_ranking` (`cargo_id`,`numero`);--> statement-breakpoint
CREATE INDEX `versoes_cargo_ativa_idx` ON `versoes_ranking` (`cargo_id`,`ativa`);