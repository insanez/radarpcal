#!/usr/bin/env python3
"""
Prepara o ambiente de REFERÊNCIA com os documentos reais do concurso PCPE 2023 (Cebraspe).

1. Consulta a API pública do Cebraspe e baixa os editais em PDF usados no manifesto
   (cache local em scripts/referencia/pcpe2023/cache/, fora do Git).
2. Converte cada passo do manifesto com o importador (mesmo código usado no painel admin)
   e grava scripts/referencia/pcpe2023/out/passo-NN-<cargo>.json.
3. Gera out/publicacoes.json com todas as publicações relevantes para Agente e Escrivão.

Os PDFs e os JSONs gerados contêm nomes de candidatos (dados públicos) e não são versionados:
qualquer máquina reproduz o mesmo resultado rodando este script.

Uso:
  pip install pymupdf
  python3 scripts/referencia/preparar_pcpe.py
  pnpm referencia:seed
"""
from __future__ import annotations

import json
import re
import sys
import unicodedata
import urllib.parse
import urllib.request
from collections import Counter
from decimal import Decimal
from pathlib import Path

RAIZ = Path(__file__).resolve().parent
sys.path.insert(0, str(RAIZ.parent / "importador"))

from cebraspe import processar_pdf  # noqa: E402
from importador import mesclar, registros_da_lista  # noqa: E402

DIR = RAIZ / "pcpe2023"
CACHE = DIR / "cache"
OUT = DIR / "out"
UA = {"User-Agent": "radar-referencia/1.0"}


def baixar(url: str, destino: Path) -> Path:
    if destino.exists() and destino.stat().st_size > 0:
        return destino
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=60) as r:
        destino.write_bytes(r.read())
    print(f"  baixado {destino.name}")
    return destino


def sem_acento(s: str) -> str:
    return unicodedata.normalize("NFD", s).encode("ascii", "ignore").decode().lower()


def numero_edital(desc: str) -> int | None:
    m = re.match(r"\s*Edital\s+n\s*[º°o.]?\s*(\d+)", desc, re.I)
    return int(m.group(1)) if m else None


def categoria(desc: str) -> str:
    d = sem_acento(desc)
    if "abertura" in d:
        return "edital"
    if "resultado provisorio" in d:
        return "resultado_provisorio"
    if "resultado final" in d or "resultado de candidat" in d:
        return "resultado_definitivo"
    if "retifica" in d or "substitui" in d:
        return "retificacao"
    if "convoca" in d or "matricula" in d:
        return "convocacao"
    if "edital" in d and "cronograma" not in d and "informativo" not in d:
        return "edital"
    return "comunicado"


def data_iso(br: str) -> str:
    d, m, a = br.split(" ")[0].split("/")
    return f"{a}-{m}-{d}"


def main() -> int:
    manifesto = json.loads((DIR / "manifesto.json").read_text(encoding="utf-8"))
    conc = manifesto["concurso"]
    CACHE.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)

    print("Consultando a API do Cebraspe…")
    evento_path = CACHE / "evento.json"
    if not evento_path.exists():
        req = urllib.request.Request(conc["api"], headers=UA)
        with urllib.request.urlopen(req, timeout=60) as r:
            evento_path.write_bytes(r.read())
    evento = json.loads(evento_path.read_text(encoding="utf-8"))
    arquivos = [a for a in evento["arquivosEdital"] if a["nomeArquivo"].lower().endswith(".pdf")]

    def url_de(nome: str) -> str:
        return conc["cdn"] + urllib.parse.quote(nome)

    # Publicações: tudo que não seja exclusivo de Delegado. "Atualizado" do edital 1 é a versão consolidada.
    publicacoes = []
    for a in sorted(arquivos, key=lambda x: (data_iso(x["dataArquivo"]), x["dataArquivo"])):
        desc = a["descricaoArquivo"].strip().rstrip(".")
        dsa = sem_acento(desc)
        if "delegado" in dsa and ("somente" in dsa or "apenas" in dsa):
            continue
        num = numero_edital(desc)
        publicacoes.append(
            {
                "id": "pcpe-pub-" + re.sub(r"[^a-z0-9]+", "-", sem_acento(Path(a["nomeArquivo"]).stem))[:48].strip("-"),
                "numero": str(num) if num else None,
                "titulo": desc,
                "data": data_iso(a["dataArquivo"]),
                "categoria": categoria(desc),
                "url": url_de(a["nomeArquivo"]),
                "arquivo": a["nomeArquivo"],
            }
        )
    (OUT / "publicacoes.json").write_text(json.dumps(publicacoes, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{len(publicacoes)} publicações relevantes para Agente/Escrivão")

    def pdf_do_edital(n: int) -> dict:
        cands = [a for a in arquivos if numero_edital(a["descricaoArquivo"]) == n]
        cands.sort(key=lambda a: "atualizado" in sem_acento(a["descricaoArquivo"]))
        if not cands:
            raise SystemExit(f"Edital nº {n} não encontrado na API do Cebraspe")
        return cands[0]

    resumo = []
    for i, passo in enumerate(manifesto["passos"], start=1):
        arq = pdf_do_edital(passo["edital"])
        pdf = baixar(url_de(arq["nomeArquivo"]), CACHE / arq["nomeArquivo"])
        doc = processar_pdf(str(pdf))
        minimas = {k: Decimal(v) for k, v in passo.get("notaMinimaColuna", {}).items()}
        for cargo in passo["cargos"]:
            sel = [
                lista
                for lista in doc.listas
                if lista.cargo == cargo
                and lista.tipo in passo["tipos"]
                and (not passo.get("secao") or lista.numero.startswith(passo["secao"]))
            ]
            if not sel:
                raise SystemExit(f"Passo {i} (edital {passo['edital']}, {cargo}): nenhuma lista encontrada")
            contagem_pcd = sum(len(lista.registros) for lista in sel if lista.sublista.get("pcd") and not lista.sublista.get("subJudice"))
            regs = mesclar([r for lista in sel for r in registros_da_lista(lista, contagem_pcd, minimas)])
            campos = passo.get("campos")
            for r in regs:
                if campos:
                    for k in ("notaObjetiva", "notaDiscursiva"):
                        if k not in campos:
                            r.pop(k, None)
                sp = passo.get("situacaoPresentes")
                if sp == "ativo" and not r.get("situacao"):
                    r["situacao"] = "ativo"
                elif sp == "manter" and r.get("situacao") == "ativo":
                    # Lista de aptos de uma fase paralela: não reativa quem está pendente em outra.
                    r.pop("situacao")
                r.pop("motivo", None)  # motivo individual nunca é publicado
            saida = {
                "formato": "radar-importacao-v1",
                "passo": i,
                "origem": {
                    "arquivo": arq["nomeArquivo"],
                    "edital": passo["edital"],
                    "data": data_iso(arq["dataArquivo"]),
                    "url": url_de(arq["nomeArquivo"]),
                    "listas": [{"numero": lista.numero, "tipo": lista.tipo, "sublista": lista.sublista, "registros": len(lista.registros)} for lista in sel],
                },
                "cargo": cargo,
                "registros": regs,
            }
            (OUT / f"passo-{i:02d}-{cargo}.json").write_text(json.dumps(saida, ensure_ascii=False), encoding="utf-8")
            sit = Counter(r.get("situacao", "-") for r in regs)
            resumo.append(f"{i:02d} ed{passo['edital']:<3} {cargo:9} {len(regs):5}  {dict(sit)}  {passo['titulo']}")
    print("\n".join(resumo))
    print(f"\nArquivos gerados em {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
