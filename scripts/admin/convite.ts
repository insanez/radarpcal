/**
 * Gera um link de primeiro acesso (ou redefinição) do login administrativo próprio.
 * O administrador precisa já existir e estar ativo na tabela "administradores".
 *
 *   pnpm admin:convite email@exemplo.com                    # banco local (http://localhost:8787)
 *   pnpm admin:convite email@exemplo.com --producao         # D1 de produção (https://app.radarpolicial.workers.dev)
 *   pnpm admin:convite email@exemplo.com --producao --url https://meu-dominio
 *
 * O link vale 48 horas e funciona uma única vez. No banco fica só o SHA-256 do token.
 */
import { execFileSync } from "node:child_process"
import { createHash, randomBytes } from "node:crypto"
import { join } from "node:path"

const args = process.argv.slice(2)
const email = args.find((a) => !a.startsWith("--"))?.trim().toLowerCase()
const producao = args.includes("--producao")
const urlArg = args.indexOf("--url")
const base = (urlArg >= 0 ? args[urlArg + 1] : producao ? "https://app.radarpolicial.workers.dev" : "http://localhost:8787")!.replace(/\/$/, "")

if (!email || !/^[^\s@'"]+@[^\s@'"]+\.[^\s@'"]+$/.test(email)) {
  console.error("Uso: pnpm admin:convite <email> [--producao] [--url https://...]")
  process.exit(1)
}

const token = randomBytes(32).toString("base64url")
const hash = createHash("sha256").update(token).digest("hex")
const expira = new Date(Date.now() + 48 * 3600_000).toISOString()
const sql = `UPDATE administradores SET convite_hash = '${hash}', convite_expira_em = '${expira}', convite_totp = NULL WHERE email = '${email}' AND ativo = 1 RETURNING id`

const destino = producao ? ["--remote", "--env", "production"] : ["--local"]
// Chama o wrangler direto pelo Node (sem shell), para o SQL chegar intacto também no Windows.
const wrangler = join(process.cwd(), "node_modules", "wrangler", "bin", "wrangler.js")
const saida = execFileSync(process.execPath, [wrangler, "d1", "execute", "DB", ...destino, "--json", "--command", sql], { encoding: "utf8" })
const linhas = (JSON.parse(saida.slice(saida.indexOf("["))) as { results: unknown[] }[])[0]?.results ?? []
if (linhas.length === 0) {
  console.error(`Nenhum administrador ativo com o e-mail ${email}. Cadastre-o antes em "administradores".`)
  process.exit(1)
}
console.log(`\nLink de acesso para ${email} (vale 48 h, uso único):\n\n${base}/admin/configurar?token=${token}\n`)
