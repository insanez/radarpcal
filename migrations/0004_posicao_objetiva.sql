-- Posição que o candidato teria só com a nota da prova objetiva, para mostrar quantas
-- posições ganhou ou perdeu com a prova discursiva (redação). Calculada na publicação de cada versão.
ALTER TABLE `snapshots_classificacao` ADD `posicao_objetiva` integer;--> statement-breakpoint
-- Preenche as versões já publicadas que têm notas da discursiva entre os classificados
-- (mesma regra de calcularPosicoesSoObjetiva: notas objetivas iguais dividem a menor posição).
UPDATE `snapshots_classificacao` SET `posicao_objetiva` = r.p
  FROM (
    SELECT s.versao_id, s.candidato_id, RANK() OVER (PARTITION BY s.versao_id ORDER BY s.nota_objetiva DESC) AS p
      FROM `snapshots_classificacao` s
      JOIN `versoes_ranking` v ON v.id = s.versao_id
     WHERE s.posicao IS NOT NULL AND s.nota_objetiva IS NOT NULL
       AND COALESCE((SELECT json_extract(rg.regras, '$.pesos.discursiva') FROM `regras_classificacao` rg
                      WHERE rg.cargo_id = v.cargo_id ORDER BY rg.criado_em DESC, rg.rowid DESC LIMIT 1), 0) > 0
       AND EXISTS (SELECT 1 FROM `snapshots_classificacao` x
                    WHERE x.versao_id = s.versao_id AND x.posicao IS NOT NULL AND x.nota_discursiva IS NOT NULL)
  ) AS r
 WHERE `snapshots_classificacao`.versao_id = r.versao_id AND `snapshots_classificacao`.candidato_id = r.candidato_id;
