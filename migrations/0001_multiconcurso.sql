PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_sessoes` (
	`id` text PRIMARY KEY NOT NULL,
	`candidato_id` text,
	`cargo_id` text NOT NULL,
	`criada_em` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`expira_em` text NOT NULL,
	`revogada_em` text,
	`ultimo_acesso_em` text,
	FOREIGN KEY (`candidato_id`) REFERENCES `candidatos`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`cargo_id`) REFERENCES `cargos`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `__new_sessoes`("id", "candidato_id", "cargo_id", "criada_em", "expira_em", "revogada_em", "ultimo_acesso_em") SELECT "id", "candidato_id", "cargo_id", "criada_em", "expira_em", "revogada_em", "ultimo_acesso_em" FROM `sessoes`;--> statement-breakpoint
DROP TABLE `sessoes`;--> statement-breakpoint
ALTER TABLE `__new_sessoes` RENAME TO `sessoes`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE INDEX `sessoes_candidato_idx` ON `sessoes` (`candidato_id`);--> statement-breakpoint
CREATE INDEX `sessoes_expira_idx` ON `sessoes` (`expira_em`);--> statement-breakpoint
ALTER TABLE `concursos` ADD `info` text;--> statement-breakpoint
ALTER TABLE `concursos` ADD `acesso_livre` integer DEFAULT false NOT NULL;--> statement-breakpoint
-- O concurso de referência (PCPE 2023) já terminou: acesso sem inscrição.
UPDATE `concursos` SET `acesso_livre` = 1 WHERE `ambiente` = 'referencia';
