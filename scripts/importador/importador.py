#!/usr/bin/env python3
"""
Ferramenta auxiliar LOCAL de importação do Radar Policial.

Converte editais de resultado do Cebraspe (PDF) em arquivos JSON estruturados
("radar-importacao-v1"), prontos para envio no painel administrativo
(Importação de resultados → JSON). Também aceita CSV como entrada.

Exemplos:
  # 1. Ver quais listas o PDF contém
  python importador.py inspecionar ED_17_2023_PC_PE_RES_PROV_TAF.PDF

  # 2. Gerar o JSON do cargo de Agente (todas as listas do cargo, sublistas incluídas)
  python importador.py converter ED_17_2023_PC_PE_RES_PROV_TAF.PDF --cargo agente --saida taf_prov_agente.json

  # 3. Apenas algumas listas (pelo número do item no edital)
  python importador.py converter ED_23.PDF --cargo agente --listas 3.1.1,3.1.1.1,3.1.1.2 --saida final_agente.json

  # 4. Regra do edital: nota zero na digitação elimina
  python importador.py converter ED_9.PDF --cargo escrivao --listas 1.1,1.1.1 --nota-minima digitacao=0.01

Nenhum candidato ausente de uma lista é marcado como eliminado por esta ferramenta.
Essa decisão é tomada no painel, com base no edital, e fica registrada na auditoria.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import sys
from decimal import Decimal, InvalidOperation
from pathlib import Path

from cebraspe import Documento, Lista, processar_pdf

FORMATO = "radar-importacao-v1"


def dec(v: str | None) -> Decimal | None:
    if v is None or v == "":
        return None
    try:
        return Decimal(v.replace(",", "."))
    except InvalidOperation:
        return None


def registros_da_lista(lista: Lista, contagem_pcd: int, notas_minimas: dict[str, Decimal]) -> list[dict]:
    """Converte uma lista do edital em registros no formato da API."""
    regs = []
    for r in lista.registros:
        out: dict = {"inscricao": r["inscricao"], "nome": r["nome"]}
        mods = ["ampla"]
        if lista.sublista.get("negros"):
            mods.append("negros")
        if lista.sublista.get("pcd"):
            mods.append("pcd")
        out["modalidades"] = ";".join(mods)
        if lista.sublista.get("subJudice"):
            out["subJudice"] = True

        if lista.tipo == "notas":
            obj = dec(r.get("objetiva"))
            if obj is None and r.get("p1") is not None and r.get("p2") is not None:
                obj = dec(r["p1"]) + dec(r["p2"])  # type: ignore[operator]
            if obj is not None:
                out["notaObjetiva"] = f"{obj:.2f}"
            if r.get("discursiva") is not None:
                out["notaDiscursiva"] = r["discursiva"]
        elif lista.tipo in ("aptos", "convocacao"):
            out["situacao"] = "ativo"
        elif lista.tipo == "pendentes":
            out["situacao"] = "pendente"
        elif lista.tipo == "classificacao":
            pos = r.get("classificacao")
            p, s = lista.sublista.get("pcd"), lista.sublista.get("subJudice")
            # Listas de PcD têm numeração própria; listas sub judice usam a numeração geral.
            # Em listas "sub judice com deficiência" o Cebraspe usa uma ou outra: decide pelo tamanho da lista PcD.
            if p and (not s or (pos and int(pos) <= contagem_pcd)):
                out["classificacaoOficialPcd"] = pos
            elif lista.sublista.get("negros") and not s:
                # A lista da cota racial tem numeração própria, que não é a classificação geral.
                # A posição na cota é recalculada pela plataforma (posicao_negros).
                pass
            else:
                out["classificacaoOficial"] = pos
            out["situacao"] = "ativo"

        # Notas mínimas do edital aplicadas às colunas extraídas (ex.: digitação zerada).
        for col, minimo in notas_minimas.items():
            v = dec(r.get(col))
            if v is not None and v < minimo:
                out["situacao"] = "eliminado"
                out["motivo"] = f"{col} abaixo do mínimo do edital ({minimo})"
        regs.append(out)
    return regs


def mesclar(regs: list[dict]) -> list[dict]:
    """Une registros da mesma inscrição vindos de listas diferentes (geral + PcD + sub judice)."""
    por_insc: dict[str, dict] = {}
    for r in regs:
        atual = por_insc.get(r["inscricao"])
        if not atual:
            por_insc[r["inscricao"]] = dict(r)
            continue
        mods = set(atual.get("modalidades", "ampla").split(";")) | set(r.get("modalidades", "ampla").split(";"))
        atual["modalidades"] = ";".join(m for m in ("ampla", "negros", "pcd") if m in mods)
        for k, v in r.items():
            if k == "modalidades":
                continue
            if k == "situacao" and atual.get("situacao") == "eliminado":
                continue
            if v is not None and atual.get(k) in (None, ""):
                atual[k] = v
            elif k == "subJudice" and v:
                atual[k] = True
    return list(por_insc.values())


def filtrar(doc: Documento, cargo: str, listas: list[str] | None, tipos: list[str] | None) -> list[Lista]:
    sel = [lista for lista in doc.listas if lista.cargo == cargo]
    if listas:
        sel = [lista for lista in sel if lista.numero in listas]
    if tipos:
        sel = [lista for lista in sel if lista.tipo in tipos]
    return sel


def cmd_inspecionar(a: argparse.Namespace) -> int:
    doc = processar_pdf(a.arquivo)
    print(f"Edital nº {doc.edital or '?'} ({doc.orgao or '?'}) — {doc.data or 'data não identificada'}")
    for aviso in doc.avisos:
        print(f"  ! {aviso}")
    print(f"{'item':10} {'cargo':9} {'tipo':13} {'etapa':26} {'resultado':11} {'sublista':10} {'registros':>9}  colunas")
    for lista in doc.listas:
        sub = ",".join(k for k, v in lista.sublista.items() if v) or "-"
        print(
            f"{lista.numero:10} {str(lista.cargo):9} {lista.tipo:13} {str(lista.etapa):26} {str(lista.resultado):11} {sub:10} "
            f"{len(lista.registros):>9}  {','.join(lista.colunas)}"
        )
        for aviso in lista.avisos[:5]:
            print(f"    ! {aviso}")
    return 0


def cmd_converter(a: argparse.Namespace) -> int:
    caminho = Path(a.arquivo)
    notas_minimas = {}
    for nm in a.nota_minima or []:
        col, _, val = nm.partition("=")
        notas_minimas[col] = Decimal(val.replace(",", "."))

    if caminho.suffix.lower() == ".csv":
        with caminho.open(encoding=a.encoding) as f:
            regs = list(csv.DictReader(f, delimiter=a.delimitador))
        meta = {"edital": None, "data": None, "listas": []}
        avisos: list[str] = []
    else:
        doc = processar_pdf(str(caminho))
        sel = filtrar(doc, a.cargo, a.listas.split(",") if a.listas else None, a.tipos.split(",") if a.tipos else None)
        if not sel:
            print("Nenhuma lista encontrada para os filtros informados. Use 'inspecionar' para ver as listas.", file=sys.stderr)
            return 2
        contagem_pcd = sum(len(lista.registros) for lista in sel if lista.sublista.get("pcd") and not lista.sublista.get("subJudice"))
        regs = mesclar([r for lista in sel for r in registros_da_lista(lista, contagem_pcd, notas_minimas)])
        meta = {
            "edital": doc.edital,
            "data": doc.data,
            "listas": [
                {"numero": lista.numero, "tipo": lista.tipo, "etapa": lista.etapa, "resultado": lista.resultado, "sublista": lista.sublista, "registros": len(lista.registros)}
                for lista in sel
            ],
        }
        avisos = doc.avisos + [f"{lista.numero}: {x}" for lista in sel for x in lista.avisos]
        tipos = {lista.tipo for lista in sel}
        etapas = {lista.etapa for lista in sel}
        resultados = {lista.resultado for lista in sel}
        if len(tipos) > 1:
            avisos.append(f"Listas de tipos diferentes foram combinadas: {sorted(tipos)}")
        a.etapa = a.etapa or (etapas.pop() if len(etapas) == 1 else None)
        a.tipo_resultado = a.tipo_resultado or (resultados.pop() if len(resultados) == 1 else None)
        a.tipo_lista = a.tipo_lista or (tipos.pop() if len(tipos) == 1 else None)

    saida = {
        "formato": FORMATO,
        "origem": {
            "arquivo": caminho.name,
            "sha256": hashlib.sha256(caminho.read_bytes()).hexdigest(),
            **meta,
        },
        "cargo": a.cargo,
        "etapa": a.etapa,
        "tipoResultado": a.tipo_resultado,
        "tipoLista": a.tipo_lista,
        "avisos": avisos,
        "registros": regs,
    }
    texto = json.dumps(saida, ensure_ascii=False, indent=1 if a.legivel else None)
    if a.saida:
        Path(a.saida).write_text(texto, encoding="utf-8")
        print(f"{len(regs)} registros gravados em {a.saida}" + (f" ({len(avisos)} avisos)" if avisos else ""))
        for x in avisos[:10]:
            print(f"  ! {x}")
    else:
        print(texto)
    return 0 if not avisos or not a.estrito else 1


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Ferramenta auxiliar de importação do Radar Policial (PDF/CSV → JSON).")
    sub = p.add_subparsers(dest="comando", required=True)

    pi = sub.add_parser("inspecionar", help="Lista as seções/listas reconhecidas em um PDF do Cebraspe")
    pi.add_argument("arquivo")
    pi.set_defaults(func=cmd_inspecionar)

    pc = sub.add_parser("converter", help="Gera o JSON de importação (radar-importacao-v1)")
    pc.add_argument("arquivo", help="PDF do Cebraspe ou CSV")
    pc.add_argument("--cargo", required=True, choices=["agente", "escrivao"])
    pc.add_argument("--listas", help="Itens do edital a incluir, separados por vírgula (ex.: 1.1.1,1.1.1.1)")
    pc.add_argument("--tipos", help="Tipos de lista a incluir: notas,aptos,convocacao,classificacao,pendentes")
    pc.add_argument("--etapa", help="Etapa (objetiva, discursiva, taf, medico, ...). Detectada automaticamente quando possível")
    pc.add_argument("--tipo-resultado", choices=["provisorio", "definitivo"])
    pc.add_argument("--tipo-lista", choices=["notas", "aptos", "convocacao", "classificacao", "pendentes"])
    pc.add_argument("--nota-minima", action="append", help="Regra do edital: COLUNA=VALOR (ex.: digitacao=0.01)")
    pc.add_argument("--saida", "-o")
    pc.add_argument("--legivel", action="store_true", help="JSON indentado")
    pc.add_argument("--estrito", action="store_true", help="Retorna erro se houver avisos")
    pc.add_argument("--encoding", default="utf-8")
    pc.add_argument("--delimitador", default=",")
    pc.set_defaults(func=cmd_converter)

    a = p.parse_args(argv)
    return a.func(a)


if __name__ == "__main__":
    sys.exit(main())
