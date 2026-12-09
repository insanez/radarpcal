/**
 * Senhas administrativas: PBKDF2-SHA256 (WebCrypto) com sal aleatório.
 * Formato guardado: "pbkdf2-sha256$<iterações>$<sal base64>$<hash base64>".
 * 100.000 iterações é o máximo aceito pelo PBKDF2 do runtime do Cloudflare Workers.
 */
const enc = new TextEncoder()
export const PBKDF2_ITERACOES = 100_000
export const SENHA_MIN = 12
export const SENHA_MAX = 200

const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b))
const deB64 = (s: string) => Uint8Array.from(atob(s), (ch) => ch.charCodeAt(0))

async function derivar(senha: string, sal: Uint8Array, iteracoes: number): Promise<Uint8Array> {
  const chave = await crypto.subtle.importKey("raw", enc.encode(senha), "PBKDF2", false, ["deriveBits"])
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: sal, iterations: iteracoes }, chave, 256)
  return new Uint8Array(bits)
}

export async function gerarHashSenha(senha: string, iteracoes = PBKDF2_ITERACOES): Promise<string> {
  const sal = crypto.getRandomValues(new Uint8Array(16))
  return `pbkdf2-sha256$${iteracoes}$${b64(sal)}$${b64(await derivar(senha, sal, iteracoes))}`
}

/** Comparação em tempo constante do hash derivado. */
export async function conferirSenha(senha: string, guardado: string): Promise<boolean> {
  const [alg, it, sal, hash] = guardado.split("$")
  const iteracoes = Number(it)
  if (alg !== "pbkdf2-sha256" || !Number.isInteger(iteracoes) || iteracoes < 1 || !sal || !hash) return false
  const esperado = deB64(hash)
  const obtido = await derivar(senha, deB64(sal), iteracoes)
  if (obtido.length !== esperado.length) return false
  let dif = 0
  for (let i = 0; i < obtido.length; i++) dif |= obtido[i]! ^ esperado[i]!
  return dif === 0
}

/** Regras mínimas: comprimento e alguma variedade de caracteres. Retorna a mensagem do problema ou null. */
export function problemaSenha(senha: string, email: string): string | null {
  if (senha.length < SENHA_MIN) return `A senha precisa ter pelo menos ${SENHA_MIN} caracteres.`
  if (senha.length > SENHA_MAX) return `A senha pode ter no máximo ${SENHA_MAX} caracteres.`
  const tipos = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(senha)).length
  if (tipos < 3) return "Use pelo menos três destes: letra minúscula, letra maiúscula, número e símbolo."
  const usuario = email.split("@")[0]?.toLowerCase() ?? ""
  if (usuario.length >= 4 && senha.toLowerCase().includes(usuario)) return "A senha não pode conter o seu e-mail."
  return null
}
