// Teste de carga (k6): simula candidatos consultando painel e ranking no pico de uma publicação.
// Uso:
//   k6 run -e BASE=https://seu-dominio -e CARGO=agente -e INSCRICOES=10104172,10108264 tests/carga/k6.js
// Rode contra um ambiente de homologação. O limite de acessos por minuto (RL_ACESSO) vale por IP,
// então cada usuário virtual entra uma vez e reaproveita o cookie de sessão.
import http from "k6/http"
import { check, sleep } from "k6"

const BASE = __ENV.BASE || "http://localhost:8787"
const CARGO = __ENV.CARGO || "agente"
const INSCRICOES = (__ENV.INSCRICOES || "").split(",").filter(Boolean)
const H = { "Content-Type": "application/json", "X-Radar-Request": "1" }

export const options = {
  scenarios: {
    pico: {
      executor: "ramping-vus",
      stages: [
        { duration: "1m", target: 200 },
        { duration: "3m", target: 200 },
        { duration: "1m", target: 0 },
      ],
    },
  },
  thresholds: {
    http_req_failed: ["rate<0.01"],
    "http_req_duration{rota:painel}": ["p(95)<400"],
    "http_req_duration{rota:ranking}": ["p(95)<500"],
  },
}

export default function () {
  if (__ITER === 0) {
    if (!INSCRICOES.length) throw new Error("Informe INSCRICOES")
    const inscricao = INSCRICOES[(__VU - 1) % INSCRICOES.length]
    const r = http.post(`${BASE}/api/acesso`, JSON.stringify({ cargo: CARGO, inscricao }), { headers: H, tags: { rota: "acesso" } })
    check(r, { "acesso 200": (x) => x.status === 200 })
  }
  check(http.get(`${BASE}/api/painel`, { tags: { rota: "painel" } }), { "painel 200": (x) => x.status === 200 })
  const pagina = 1 + Math.floor(Math.random() * 10)
  check(http.get(`${BASE}/api/ranking?pagina=${pagina}`, { tags: { rota: "ranking" } }), { "ranking 200": (x) => x.status === 200 })
  check(http.get(`${BASE}/api/estatisticas`, { tags: { rota: "estatisticas" } }), { "estatísticas 200": (x) => x.status === 200 })
  sleep(1 + Math.random() * 4)
}
