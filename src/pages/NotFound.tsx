import { Link } from 'react-router-dom'
import { ArrowLeft, Compass, QrCode } from 'lucide-react'

export default function NotFound() {
  return (
    <div className="paper-grain flex min-h-svh flex-col items-center justify-center px-6 py-16 text-center">
      <span className="flex h-16 w-16 items-center justify-center rounded-full border border-gold/40 bg-white font-script text-4xl text-wine shadow-card">
        M&amp;J
      </span>
      <p className="label-caps mt-6 text-gold-dark">Erro 404</p>
      <h1 className="mt-2 font-display text-4xl font-semibold text-ink">Página não encontrada</h1>
      <p className="mt-3 max-w-md text-sm leading-relaxed text-ink-muted">
        O endereço que introduziu não existe ou foi movido. Pode voltar ao convite ou aceder à área de gestão.
      </p>
      <div className="mt-7 flex flex-wrap justify-center gap-3">
        <Link
          to="/"
          className="inline-flex h-11 items-center gap-2 rounded-xl bg-wine px-5 text-sm font-medium text-white transition hover:bg-wine-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Ir para o convite
        </Link>
        <Link
          to="/admin"
          className="inline-flex h-11 items-center gap-2 rounded-xl border border-line bg-white px-5 text-sm font-medium text-ink transition hover:border-gold hover:text-wine focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
        >
          <Compass className="h-4 w-4" aria-hidden="true" />
          Área de gestão
        </Link>
        <Link
          to="/validar"
          className="inline-flex h-11 items-center gap-2 rounded-xl border border-line bg-white px-5 text-sm font-medium text-ink transition hover:border-gold hover:text-wine focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2"
        >
          <QrCode className="h-4 w-4" aria-hidden="true" />
          Validar convites
        </Link>
      </div>
    </div>
  )
}
