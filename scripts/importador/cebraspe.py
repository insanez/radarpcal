"""
Extração estruturada de editais de resultado do Cebraspe (PyMuPDF).

O Cebraspe publica os resultados em texto corrido, no formato:

    1.1 Resultado final ..., na seguinte ordem: cargo, número de inscrição, nome do candidato
        em ordem alfabética, nota final na prova objetiva (P1), ... e nota provisória na prova discursiva (P3).
    1.1.1 AGENTE DE POLÍCIA
    10025304, Fulano de Tal, 17.00, 27.00, 44.00, 23.91 / 10042670, Beltrano, 13.00, ...
    1.1.1.1 Resultado final dos candidatos que solicitaram concorrer como pessoas com deficiência ...

Este módulo identifica cada lista (seção), o cargo, o tipo de lista (notas, relação de aptos,
convocação, classificação, pendências), as sublistas (PcD, cotas raciais, sub judice, gestantes) e as colunas
descritas em "na seguinte ordem", e devolve registros estruturados.

Nada é presumido: candidatos que não aparecem em uma relação NÃO são marcados como eliminados aqui.
Essa decisão é do administrador, no painel, com base no edital.
"""
from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass, field, asdict
from typing import Any

import pymupdf

CARGOS = {
    "AGENTE": "agente",
    "ESCRIVAO": "escrivao",
    "DELEGADO": "delegado",
}


def sem_acento(s: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", s) if unicodedata.category(c) != "Mn")


@dataclass
class Lista:
    numero: str
    titulo: str
    cargo: str | None
    tipo: str  # notas | aptos | convocacao | classificacao | pendentes | outro
    etapa: str | None
    resultado: str | None  # provisorio | definitivo | None
    sublista: dict[str, bool]
    colunas: list[str]
    registros: list[dict[str, Any]] = field(default_factory=list)
    avisos: list[str] = field(default_factory=list)


@dataclass
class Documento:
    arquivo: str
    edital: str | None
    data: str | None
    orgao: str | None
    listas: list[Lista]
    avisos: list[str]

    def to_dict(self) -> dict[str, Any]:
        return {**asdict(self), "listas": [asdict(lista) for lista in self.listas]}


MESES = {m: i + 1 for i, m in enumerate(
    ["janeiro", "fevereiro", "marco", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"]
)}


def extrair_texto(caminho: str) -> str:
    """Extrai o texto removendo o número de página que o Cebraspe imprime no topo/rodapé."""
    partes = []
    with pymupdf.open(caminho) as doc:
        for pagina in doc:
            linhas = pagina.get_text().splitlines()
            linhas = [linha for linha in linhas if not re.fullmatch(r"\s*\d{1,3}\s*", linha)]
            partes.append("\n".join(linhas))
    texto = "\n".join(partes)
    return re.sub(r"\s+", " ", texto).strip()


CABECALHO = re.compile(
    r"(?:(?<=\s)|^)(\d{1,2}(?:\.\d{1,2}){0,4})\s+"
    r"(?=(?:DO |DA |DOS |DAS |CARGO \d|AGENTE|ESCRIV|DELEGADO|Resultado|Relação|Relacao|Convocação|Convocacao|Classificação))"
)
REGISTRO = re.compile(r"^(\d{6,10}),\s*(.+?)((?:,\s*-?\d+(?:[.,]\d+)?)*)\s*(\*{0,2})\s*\.?$")


def detectar_cargo(texto: str) -> str | None:
    t = sem_acento(texto).upper()
    m = re.search(r"SOMENTE PARA O CARGO DE (AGENTE|ESCRIVAO|DELEGADO)", t)
    if m:
        return CARGOS[m.group(1)]
    m = re.match(r"(?:CARGO \d+:\s*)?(AGENTE|ESCRIVAO|DELEGADO) DE POLICIA", t)
    if m:
        return CARGOS[m.group(1)]
    return None


def detectar_etapa(t: str) -> str | None:
    t = sem_acento(t).lower()
    regras = [
        ("biopsicossocial", "biopsicossocial"),
        ("exames medicos", "medico"),
        ("capacidade fisica", "taf"),
        ("aptidao fisica", "taf"),
        ("avaliacao psicologica", "psicologico"),
        ("investigacao social", "investigacao_social"),
        ("pratica de digitacao", "digitacao"),
        ("primeira etapa", "resultado_primeira_etapa"),
        ("curso de formacao", "curso_formacao"),
        ("no concurso publico", "resultado_final"),
        ("prova oral", "oral"),
        ("discursiva", "discursiva"),
        ("objetiva", "objetiva"),
    ]
    for chave, etapa in regras:
        if chave in t:
            return etapa
    return None


# Cotas raciais: "negros" (PCPE), "pessoas pretas, pardas, indígenas e quilombolas" (PPIQ, PCAL 2026)…
_COTA_RACIAL = re.compile(r"\bnegr[oa]s?\b|\bpret[oa]s?\b|\bpard[oa]s?\b|\bindigenas?\b|\bquilombolas?\b|\bppiq\b|\bppp\b")
# Listas de quem PERDEU a condição (não enquadrados na heteroidentificação etc.) não marcam a cota.
_FORA_DA_COTA = re.compile(r"\bnao (foram )?(enquadrad|considerad|confirmad|homologad)|\binaptos\b|\bindeferid|\beliminad|\bnao compareceram")


def eh_cota_racial(descricao: str) -> bool:
    """Sublista das vagas reservadas a candidatos negros/PPIQ (ex.: "1.1.2 ... que se autodeclararam negros")."""
    s = sem_acento(descricao).lower()
    return bool(_COTA_RACIAL.search(s)) and not _FORA_DA_COTA.search(s)


def detectar_tipo(t: str) -> str:
    s = sem_acento(t).lower()
    if "gestante" in s and "pendente" in s:
        return "pendentes"
    if "ordem de classificacao" in s:
        return "classificacao"
    if s.startswith("convocacao") or ("convocados" in s and "aptos" not in s):
        return "convocacao"
    if "aptos" in s or "recomendados" in s or "considerados pessoas com deficiencia" in s:
        return "aptos"
    if "nota" in s:
        return "notas"
    return "outro"


def detectar_resultado(t: str) -> str | None:
    s = sem_acento(t).lower()
    if "provisori" in s:
        return "provisorio"
    if "final" in s or "definitiv" in s:
        return "definitivo"
    return None


def colunas_de(descricao: str) -> list[str]:
    """Mapeia a descrição "na seguinte ordem: ..." para nomes de colunas estáveis."""
    m = re.search(r"na seguinte ordem:\s*(.+?)\.?$", descricao)
    if not m:
        return ["inscricao", "nome"]
    brutas = re.split(r",\s*|\s+e\s+(?=nota|classifica|pontua|nome)", m.group(1))
    # Junta fragmentos que não iniciam uma nova coluna (ex.: "consoante item 19 do Edital nº 1, de ...").
    inicios = ("cargo", "numero", "nome", "nota", "classifica", "pontua", "situa")
    partes: list[str] = []
    for b in brutas:
        b = re.sub(r"^e\s+", "", b.strip())
        if partes and not sem_acento(b).lower().strip().startswith(inicios):
            partes[-1] += ", " + b
        else:
            partes.append(b)
    cols: list[str] = []
    for p in partes:
        s = sem_acento(p).lower().strip()
        if s.startswith("cargo"):
            continue
        if "inscricao" in s:
            cols.append("inscricao")
        elif s.startswith("nome"):
            cols.append("nome")
        elif "(p1)" in s:
            cols.append("p1")
        elif "conhecimentos especificos" in s or "(p2)" in s and "objetiva" in s:
            cols.append("p2")
        elif "nas provas objetivas" in s:
            cols.append("objetiva")
        elif "discursiva" in s and "questao" not in s and "peca" not in s:
            cols.append("discursiva")
        elif "digitacao" in s:
            cols.append("digitacao")
        elif s.startswith("classificacao"):
            cols.append("classificacao")
        elif s.startswith("nota final"):
            cols.append("nota_final")
        else:
            cols.append(re.sub(r"\W+", "_", s)[:40])
    if "inscricao" in cols and "nome" not in cols:
        cols.insert(cols.index("inscricao") + 1, "nome")
    return cols


def parse_registros(trecho: str, colunas: list[str], avisos: list[str]) -> list[dict[str, Any]]:
    regs: list[dict[str, Any]] = []
    numericas = [c for c in colunas if c not in ("inscricao", "nome")]
    for bruto in re.split(r"\s+/\s+", trecho.strip()):
        bruto = bruto.strip()
        if not bruto:
            continue
        m = REGISTRO.match(bruto)
        if not m:
            avisos.append(f"Trecho não reconhecido: {bruto[:80]}")
            continue
        inscricao, nome, numeros, marca = m.groups()
        valores = [v.strip() for v in numeros.split(",") if v.strip()]
        reg: dict[str, Any] = {"inscricao": inscricao, "nome": nome.strip()}
        if len(valores) != len(numericas):
            avisos.append(f"Inscrição {inscricao}: {len(valores)} valores, esperado {len(numericas)}")
        for col, val in zip(numericas, valores):
            reg[col] = val
        if marca:
            reg["marcador"] = marca
        regs.append(reg)
    return regs


def processar_pdf(caminho: str) -> Documento:
    texto = extrair_texto(caminho)
    avisos: list[str] = []
    edital = re.search(r"EDITAL N[ºO°]\s*(\d+)\s*[–-]\s*([A-Z/]+)", sem_acento(texto[:2000]).upper())
    data = None
    m = re.search(r"DE (\d{1,2})º? DE ([A-ZÇ]+) DE (\d{4})", sem_acento(texto[:2000]).upper())
    if m and sem_acento(m.group(2)).lower() in MESES:
        data = f"{m.group(3)}-{MESES[sem_acento(m.group(2)).lower()]:02d}-{int(m.group(1)):02d}"

    cabecalhos = list(CABECALHO.finditer(texto))
    cargo_por_numero: dict[str, str] = {}
    contexto_por_numero: dict[str, str] = {}
    listas: list[Lista] = []

    for i, cab in enumerate(cabecalhos):
        numero = cab.group(1)
        fim = cabecalhos[i + 1].start() if i + 1 < len(cabecalhos) else len(texto)
        corpo = texto[cab.end():fim].strip()

        # Título = até "na seguinte ordem: ..." (inclusive) ou até o primeiro registro.
        m_ordem = re.match(r"(.+?na seguinte ordem:.+?\.)\s+(?=\d{6,10},)", corpo)
        m_reg = re.search(r"\d{6,10},\s", corpo)
        if m_ordem:
            titulo, resto = m_ordem.group(1), corpo[m_ordem.end():]
        elif m_reg:
            titulo, resto = corpo[: m_reg.start()].strip(), corpo[m_reg.start():]
        else:
            titulo, resto = corpo, ""

        pai = numero.rsplit(".", 1)[0] if "." in numero else None
        cargo = detectar_cargo(titulo)
        if cargo:
            cargo_por_numero[numero] = cargo
        if "na seguinte ordem" in titulo or re.match(r"(Resultado|Relação|Relacao|Convocação|Convocacao)", titulo):
            contexto_por_numero[numero] = titulo
        # Herda o cargo do cabeçalho mais próximo na hierarquia.
        n = numero
        while not cargo and n:
            if n in cargo_por_numero:
                cargo = cargo_por_numero[n]
            n = n.rsplit(".", 1)[0] if "." in n else ""

        if not resto or not re.match(r"\d{6,10},", resto):
            continue

        # Lista sob um cabeçalho de cargo: a descrição vem do item-pai (ex.: 1.1 → 1.1.1 AGENTE).
        descricao = titulo
        if "na seguinte ordem" not in descricao:
            n = pai
            while n and n not in contexto_por_numero:
                n = n.rsplit(".", 1)[0] if "." in n else None
            descricao = contexto_por_numero.get(n or "", titulo)

        # Seção de nível 1 (ex.: "2 DO RESULTADO ... SOMENTE PARA O CARGO DE DELEGADO").
        topo = numero.split(".")[0]
        topo_titulo = next((c for c in cabecalhos if c.group(1) == topo), None)
        topo_texto = texto[topo_titulo.end(): topo_titulo.end() + 400] if topo_titulo else ""
        if not cargo:
            cargo = detectar_cargo(topo_texto.split(" 1.", 1)[0]) or detectar_cargo(descricao)

        # Ex.: "1 DO RESULTADO FINAL NA AVALIAÇÃO PSICOLÓGICA" — mais confiável que a descrição da sublista.
        topo_cabecalho = re.split(r"\s\d+\.\d", topo_texto, maxsplit=1)[0] if topo_texto.startswith(("DO ", "DA ", "DOS ", "DAS ")) else ""
        if detectar_tipo(descricao) == "convocacao" or "convoca" in sem_acento(descricao).lower()[:40]:
            topo_cabecalho = ""
        lista_avisos: list[str] = []
        colunas = colunas_de(descricao)
        s = sem_acento(descricao).lower()
        lista = Lista(
            numero=numero,
            titulo=descricao[:400],
            cargo=cargo,
            tipo=detectar_tipo(descricao),
            etapa=detectar_etapa(topo_cabecalho) or detectar_etapa(descricao),
            resultado=detectar_resultado(topo_cabecalho) or detectar_resultado(descricao),
            sublista={
                "pcd": "deficiencia" in s,
                "negros": eh_cota_racial(descricao),
                "subJudice": "sub judice" in s,
                "gestante": "gestante" in s,
            },
            colunas=colunas,
            avisos=lista_avisos,
        )
        # Remove notas de rodapé após a lista (ex.: "(*) Candidatas gestantes ...").
        resto = re.split(r"\s\(\*+\)\s", resto)[0]
        lista.registros = parse_registros(resto, colunas, lista_avisos)
        if not cargo:
            avisos.append(f"Lista {numero} ignorada: cargo não identificado")
            continue
        listas.append(lista)

    if not listas:
        avisos.append("Nenhuma lista de candidatos reconhecida. Verifique se o PDF é um edital de resultado do Cebraspe.")
    return Documento(
        arquivo=caminho.rsplit("/", 1)[-1],
        edital=edital.group(1) if edital else None,
        data=data,
        orgao=edital.group(2) if edital else None,
        listas=listas,
        avisos=avisos,
    )
