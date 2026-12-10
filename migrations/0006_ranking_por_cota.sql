-- Ranking filtrado por cota (PPP/PPIQ e PcD): as variações de posição (lista anterior, redação,
-- etapa anterior e primeira etapa) passam a ser guardadas também DENTRO de cada lista reservada,
-- comparando a posição na cota com a posição na cota da versão de referência.
-- Calculadas na publicação de cada versão (montarPublicacao); aqui preenchemos as já publicadas.
ALTER TABLE `snapshots_classificacao` ADD `posicao_anterior_negros` integer;--> statement-breakpoint
ALTER TABLE `snapshots_classificacao` ADD `posicao_objetiva_negros` integer;--> statement-breakpoint
ALTER TABLE `snapshots_classificacao` ADD `posicao_etapa_anterior_negros` integer;--> statement-breakpoint
ALTER TABLE `snapshots_classificacao` ADD `posicao_primeira_etapa_negros` integer;--> statement-breakpoint
ALTER TABLE `snapshots_classificacao` ADD `posicao_anterior_pcd` integer;--> statement-breakpoint
ALTER TABLE `snapshots_classificacao` ADD `posicao_objetiva_pcd` integer;--> statement-breakpoint
ALTER TABLE `snapshots_classificacao` ADD `posicao_etapa_anterior_pcd` integer;--> statement-breakpoint
ALTER TABLE `snapshots_classificacao` ADD `posicao_primeira_etapa_pcd` integer;--> statement-breakpoint
CREATE INDEX `snap_versao_negros_idx` ON `snapshots_classificacao` (`versao_id`, `posicao_negros`);--> statement-breakpoint
CREATE INDEX `snap_versao_pcd_idx` ON `snapshots_classificacao` (`versao_id`, `posicao_pcd`);--> statement-breakpoint
-- Redação dentro da cota: mesma regra da 0004 (notas objetivas iguais dividem a menor posição),
-- restrita aos classificados da cota nas versões que já têm a comparação geral.
UPDATE `snapshots_classificacao` SET `posicao_objetiva_negros` = r.p
  FROM (SELECT versao_id, candidato_id, RANK() OVER (PARTITION BY versao_id ORDER BY nota_objetiva DESC) AS p
          FROM `snapshots_classificacao` WHERE posicao_objetiva IS NOT NULL AND posicao_negros IS NOT NULL) AS r
 WHERE `snapshots_classificacao`.versao_id = r.versao_id AND `snapshots_classificacao`.candidato_id = r.candidato_id;--> statement-breakpoint
UPDATE `snapshots_classificacao` SET `posicao_objetiva_pcd` = r.p
  FROM (SELECT versao_id, candidato_id, RANK() OVER (PARTITION BY versao_id ORDER BY nota_objetiva DESC) AS p
          FROM `snapshots_classificacao` WHERE posicao_objetiva IS NOT NULL AND posicao_pcd IS NOT NULL) AS r
 WHERE `snapshots_classificacao`.versao_id = r.versao_id AND `snapshots_classificacao`.candidato_id = r.candidato_id;--> statement-breakpoint
-- Lista anterior: a versão de número imediatamente menor do mesmo cargo.
-- Etapa anterior e primeira etapa: mesmas versões de referência da 0005.
UPDATE `snapshots_classificacao` SET
    `posicao_anterior_negros` = CASE WHEN `posicao_negros` IS NULL THEN NULL ELSE (SELECT x.posicao_negros FROM `snapshots_classificacao` x
                                 WHERE x.versao_id = r.ref_anterior AND x.candidato_id = `snapshots_classificacao`.candidato_id) END,
    `posicao_anterior_pcd` = CASE WHEN `posicao_pcd` IS NULL THEN NULL ELSE (SELECT x.posicao_pcd FROM `snapshots_classificacao` x
                                 WHERE x.versao_id = r.ref_anterior AND x.candidato_id = `snapshots_classificacao`.candidato_id) END,
    `posicao_etapa_anterior_negros` = CASE WHEN `posicao_negros` IS NULL THEN NULL ELSE (SELECT x.posicao_negros FROM `snapshots_classificacao` x
                                 WHERE x.versao_id = r.ref_etapa AND x.candidato_id = `snapshots_classificacao`.candidato_id) END,
    `posicao_etapa_anterior_pcd` = CASE WHEN `posicao_pcd` IS NULL THEN NULL ELSE (SELECT x.posicao_pcd FROM `snapshots_classificacao` x
                                 WHERE x.versao_id = r.ref_etapa AND x.candidato_id = `snapshots_classificacao`.candidato_id) END,
    `posicao_primeira_etapa_negros` = CASE WHEN `posicao_negros` IS NULL THEN NULL ELSE (SELECT x.posicao_negros FROM `snapshots_classificacao` x
                                 WHERE x.versao_id = r.ref_primeira AND x.candidato_id = `snapshots_classificacao`.candidato_id) END,
    `posicao_primeira_etapa_pcd` = CASE WHEN `posicao_pcd` IS NULL THEN NULL ELSE (SELECT x.posicao_pcd FROM `snapshots_classificacao` x
                                 WHERE x.versao_id = r.ref_primeira AND x.candidato_id = `snapshots_classificacao`.candidato_id) END
  FROM (
    SELECT v.id,
           (SELECT w.id FROM `versoes_ranking` w
             WHERE w.cargo_id = v.cargo_id AND w.numero < v.numero ORDER BY w.numero DESC LIMIT 1) AS ref_anterior,
           (SELECT w.id FROM `versoes_ranking` w
             WHERE w.cargo_id = v.cargo_id AND w.numero < v.numero AND w.etapa_id IS NOT NULL AND w.etapa_id <> v.etapa_id
             ORDER BY w.numero DESC LIMIT 1) AS ref_etapa,
           (SELECT w.id FROM `versoes_ranking` w
             WHERE w.cargo_id = v.cargo_id AND w.numero < v.numero AND w.etapa_id = p.etapa_id AND p.etapa_id <> v.etapa_id
             ORDER BY w.numero DESC LIMIT 1) AS ref_primeira
      FROM `versoes_ranking` v
      LEFT JOIN (SELECT cargo_id, etapa_id FROM (
                   SELECT cargo_id, etapa_id, ROW_NUMBER() OVER (PARTITION BY cargo_id ORDER BY numero) AS rn
                     FROM `versoes_ranking` WHERE etapa_id IS NOT NULL) WHERE rn = 1) p ON p.cargo_id = v.cargo_id
  ) AS r
 WHERE `snapshots_classificacao`.versao_id = r.id
   AND (`snapshots_classificacao`.posicao_negros IS NOT NULL OR `snapshots_classificacao`.posicao_pcd IS NOT NULL);
