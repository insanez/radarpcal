-- Variação de posições por etapa: posição de cada candidato na última lista da etapa anterior
-- e na última lista da primeira etapa. Calculadas na publicação de cada versão
-- (versoesDeReferencia em packages/shared/src/pipeline.ts); aqui preenchemos as já publicadas.
ALTER TABLE `snapshots_classificacao` ADD `posicao_etapa_anterior` integer;--> statement-breakpoint
ALTER TABLE `snapshots_classificacao` ADD `posicao_primeira_etapa` integer;--> statement-breakpoint
UPDATE `snapshots_classificacao` SET
    `posicao_etapa_anterior` = (SELECT x.posicao FROM `snapshots_classificacao` x
                                 WHERE x.versao_id = r.ref_etapa AND x.candidato_id = `snapshots_classificacao`.candidato_id),
    `posicao_primeira_etapa` = (SELECT x.posicao FROM `snapshots_classificacao` x
                                 WHERE x.versao_id = r.ref_primeira AND x.candidato_id = `snapshots_classificacao`.candidato_id)
  FROM (
    SELECT v.id,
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
     WHERE v.etapa_id IS NOT NULL
  ) AS r
 WHERE `snapshots_classificacao`.versao_id = r.id AND (r.ref_etapa IS NOT NULL OR r.ref_primeira IS NOT NULL);
