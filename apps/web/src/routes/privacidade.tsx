import { Link, createFileRoute } from "@tanstack/react-router"
import { ArrowLeftIcon } from "lucide-react"
import { Logo } from "@/components/logo"
import { Button } from "@/components/ui/button"

export const Route = createFileRoute("/privacidade")({
  component: PrivacyPage,
})

function PrivacyPage() {
  return (
    <div className="mx-auto max-w-2xl px-4 py-8 md:py-12">
      <div className="mb-8 flex items-center justify-between">
        <Logo />
        <Button asChild variant="ghost" size="sm">
          <Link to="/">
            <ArrowLeftIcon /> Voltar
          </Link>
        </Button>
      </div>
      <article className="prose-sm text-foreground/90 space-y-5 text-sm leading-relaxed [&_h2]:text-foreground [&_h2]:mt-6 [&_h2]:text-base [&_h2]:font-semibold [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5">
        <h1 className="text-foreground text-xl font-semibold tracking-tight">Política de privacidade</h1>
        <p className="text-muted-foreground">
          O Radar Policial é uma plataforma <strong>independente</strong>, sem vínculo com as polícias, os governos estaduais ou as bancas
          organizadoras dos concursos que acompanha (como a Polícia Civil de Alagoas, o Governo do Estado de Alagoas e o Cebraspe, no PCAL 2026). Os documentos oficiais sempre prevalecem em caso de divergência.
        </p>

        <h2>Quais dados utilizamos</h2>
        <ul>
          <li>Nome, número de inscrição, cargo, modalidade de concorrência, notas e situação, conforme constam em publicações oficiais (editais e resultados).</li>
          <li>Não armazenamos nem publicamos CPF, endereço, telefone, e-mail, dados médicos, informações psicológicas ou outras informações sensíveis.</li>
          <li>Resultados de etapas sensíveis (exames médicos, avaliação psicológica e investigação social) aparecem apenas de forma agregada, sem motivo individual.</li>
        </ul>

        <h2>Acesso por número de inscrição</h2>
        <ul>
          <li>O número de inscrição é apenas um filtro de acesso, não uma comprovação de identidade. Por isso, a plataforma não exibe nenhuma informação privada.</li>
          <li>A sessão fica ativa por até 30 dias em um cookie seguro (HttpOnly). Você pode sair ou trocar de inscrição a qualquer momento.</li>
          <li>Números de inscrição de outros candidatos nunca são exibidos por completo.</li>
        </ul>

        <h2>Métricas</h2>
        <p>
          Registramos apenas contagens agregadas de acesso (quantidade de acessos por dia e de inscrições distintas utilizadas). Não registramos endereço IP em claro
          nem utilizamos cookies de publicidade ou rastreamento.
        </p>

        <h2>Correção, anonimização e retirada de dados</h2>
        <p>
          Se identificar uma informação incorreta ou desejar solicitar a anonimização ou retirada dos seus dados, entre em contato pelo canal de correção informado pelo
          administrador da plataforma, indicando o cargo, a publicação oficial de referência e a correção pretendida. As solicitações são analisadas e registradas em
          histórico de auditoria.
        </p>

        <h2>Base legal</h2>
        <p>
          O tratamento se limita a dados tornados públicos em publicações oficiais, com finalidade de acompanhamento do concurso. A exibição nominal de dados reais
          permanece desabilitada até a revisão da base legal, da necessidade e da proporcionalidade do tratamento.
        </p>
      </article>
    </div>
  )
}
