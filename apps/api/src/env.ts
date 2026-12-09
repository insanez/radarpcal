export interface Env {
  DB: D1Database
  ARQUIVOS: R2Bucket
  ASSETS: Fetcher
  RL_ACESSO?: RateLimit
  RL_API?: RateLimit
  ENVIRONMENT: "development" | "production" | "test"
  SESSION_SECRET?: string
  TURNSTILE_SITE_KEY?: string
  TURNSTILE_SECRET_KEY?: string
  ACCESS_TEAM_DOMAIN?: string
  ACCESS_AUD?: string
  ADMIN_DEV_EMAIL?: string
}

export interface AdminCtx {
  id: string
  email: string
  nome: string
  papel: "admin" | "editor"
}

export interface SessaoCtx {
  id: string
  /** null = visitante (entrou sem inscrição). */
  candidatoId: string | null
  cargoId: string
  /** Concurso escolhido no acesso; todas as consultas ficam restritas a ele. */
  concursoId: string
  expiraEm: string
}

export type AppEnv = {
  Bindings: Env
  Variables: {
    sessao: SessaoCtx
    admin: AdminCtx
  }
}
