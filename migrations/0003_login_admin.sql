-- Login administrativo próprio (e-mail + senha + código TOTP), alternativa ao Cloudflare Access.
ALTER TABLE `administradores` ADD `senha_hash` text;--> statement-breakpoint
ALTER TABLE `administradores` ADD `totp_segredo` text;--> statement-breakpoint
ALTER TABLE `administradores` ADD `totp_ultimo_passo` integer;--> statement-breakpoint
ALTER TABLE `administradores` ADD `falhas_login` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `administradores` ADD `bloqueado_ate` text;--> statement-breakpoint
ALTER TABLE `administradores` ADD `convite_hash` text;--> statement-breakpoint
ALTER TABLE `administradores` ADD `convite_expira_em` text;--> statement-breakpoint
ALTER TABLE `administradores` ADD `convite_totp` text;--> statement-breakpoint
CREATE UNIQUE INDEX `administradores_convite_hash_unique` ON `administradores` (`convite_hash`);--> statement-breakpoint
CREATE TABLE `sessoes_admin` (
	`id` text PRIMARY KEY NOT NULL,
	`admin_id` text NOT NULL,
	`criada_em` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')) NOT NULL,
	`expira_em` text NOT NULL,
	`revogada_em` text,
	FOREIGN KEY (`admin_id`) REFERENCES `administradores`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `sessoes_admin_admin_idx` ON `sessoes_admin` (`admin_id`);--> statement-breakpoint
CREATE INDEX `sessoes_admin_expira_idx` ON `sessoes_admin` (`expira_em`);
