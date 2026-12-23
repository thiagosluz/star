import type { Metadata } from 'next';
import { publicShowcaseDomain } from '@/domain/platform/public-domain-rules';
import { publicPageMetadata } from '@/domain/platform/public-metadata-rules';
import Link from 'next/link';
import {
  Building2,
  ShieldCheck,
  Award,
  Sparkles,
  QrCode,
  ArrowRight,
  CheckCircle2,
  Layers,
  Users,
  Compass,
  HardDrive,
  Presentation,
  Wallet,
  BookOpen,
  BarChart3,
} from 'lucide-react';

import { PublicLegalLinks } from '@/components/privacy/public-legal-links';
import { ThemeChoice } from '@/components/theme/theme-choice';
import { KovenoMark } from '@/components/ui/brand-mark';
import { InstitutionLeadForm } from '@/components/platform/lead-form';
import {
  INSTITUTION_DIFFERENTIALS,
  INSTITUTION_LIFECYCLE_STAGES,
  INSTITUTION_PLANS,
  type InstitutionDifferentialIconKey,
} from '@/domain/platform/public-showcase-content';

export const metadata: Metadata = publicPageMetadata({
  path: '/para-instituicoes',
  title: 'Para Instituições',
  description:
    'Plataforma completa de ponta a ponta para eventos acadêmicos, corporativos e comunitários: Mídia Kit de patrocínio, finanças e fomento, submissão e Anais, credenciamento offline, certificados e pesquisa NPS.',
});

/** FASE 182 (ADR-645): o domínio de desenvolvimento não aparece na vitrine. */
const SHOWCASE_DOMAIN = publicShowcaseDomain(process.env.ROOT_DOMAIN);

const DIFFERENTIAL_ICONS: Record<InstitutionDifferentialIconKey, typeof Building2> = {
  presentation: Presentation,
  wallet: Wallet,
  book: BookOpen,
  qr: QrCode,
  award: Award,
  chart: BarChart3,
  sparkles: Sparkles,
  building: Building2,
  shield: ShieldCheck,
};

export default function ParaInstituicoesPage() {
  const differentials = INSTITUTION_DIFFERENTIALS;
  const lifecycleStages = INSTITUTION_LIFECYCLE_STAGES;
  const plans = INSTITUTION_PLANS;

  return (
    <main className="min-h-screen bg-background text-foreground" data-testid="para-instituicoes-page">
      {/* ─── NAVEGAÇÃO SUPERIOR ─────────────────────────────────────────────── */}
      <header className="border-b border-border bg-card/70 backdrop-blur-md sticky top-0 z-30">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-6">
            <Link href="/" className="flex items-center gap-2.5 font-bold tracking-tight text-lg text-foreground hover:opacity-90">
              <span className="flex size-8 items-center justify-center rounded-lg koveno-tile shadow-xs">
                <KovenoMark className="size-5" />
              </span>
              <span>Koveno</span>
            </Link>

            <nav className="hidden md:flex items-center gap-4 text-sm font-medium">
              <Link
                href="/eventos"
                className="text-muted-foreground transition hover:text-foreground inline-flex min-h-6 items-center gap-1.5"
              >
                <Compass className="size-4" aria-hidden />
                Explorar Eventos
              </Link>
              <Link
                href="/para-instituicoes"
                className="text-foreground transition font-semibold inline-flex min-h-6 items-center gap-1.5"
              >
                <Building2 className="size-4" aria-hidden />
                Para Instituições
              </Link>
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            <Link
              href="/login"
              className="rounded-md px-3.5 py-1.5 text-xs sm:text-sm font-medium text-muted-foreground transition hover:text-foreground hover:bg-muted"
            >
              Entrar
            </Link>
            <Link
              href="#contato"
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-1.5 text-xs sm:text-sm font-medium text-primary-foreground shadow-xs transition hover:opacity-90"
            >
              Falar com especialista
              <ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </div>
        </div>
      </header>

      {/* ─── HERO INSTITUCIONAL ──────────────────────────────────────────────── */}
      <section className="relative overflow-hidden border-b border-border py-16 sm:py-24 bg-radial from-primary/5 via-background to-background">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 text-center space-y-6">
          <div className="inline-flex items-center gap-2 rounded-full border border-border bg-muted/60 px-3.5 py-1 text-xs font-medium text-muted-foreground">
            <Building2 className="size-3.5 text-primary" aria-hidden />
            Solução SaaS para Universidades, Congressos e Empresas
          </div>

          <h1 className="text-balance text-4xl font-extrabold tracking-tight sm:text-5xl lg:text-6xl text-foreground">
            A infraestrutura definitiva para os eventos da sua organização
          </h1>

          <p className="mx-auto max-w-2xl text-pretty text-base sm:text-lg text-muted-foreground">
            Da captação de patrocínio com Mídia Kit à prestação de contas sem glosa: centralize
            inscrições, submissões e Anais, credenciamento offline, certificados e pesquisa NPS com
            dados isolados por instituição.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <a
              href="#contato"
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground shadow-xs transition hover:opacity-90"
            >
              Solicitar demonstração institucional
              <ArrowRight className="size-4" aria-hidden />
            </a>
            <a
              href="#diferenciais"
              className="inline-flex items-center gap-2 rounded-lg border border-border px-6 py-3 text-sm font-semibold text-foreground transition hover:bg-muted"
            >
              Conhecer diferenciais
            </a>
          </div>
        </div>
      </section>

      {/* ─── 9 DIFERENCIAIS DE PONTA A PONTA ─────────────────────────────────── */}
      <section id="diferenciais" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 space-y-12" data-testid="differentials-section">
        <div className="text-center space-y-3 max-w-2xl mx-auto">
          <span className="text-xs font-semibold uppercase tracking-wider text-primary">
            Plataforma Completa de Ponta a Ponta
          </span>
          <h2 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
            Da captação de patrocínio à prestação de contas — sem planilhas paralelas
          </h2>
          <p className="text-sm sm:text-base text-muted-foreground">
            Substitua ferramentas soltas por uma operação unificada que combina rigor acadêmico,
            controle financeiro e experiência moderna para participantes e patrocinadores.
          </p>
        </div>

        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {differentials.map(({ id, icon, badge, title, description }) => {
            const Icon = DIFFERENTIAL_ICONS[icon];
            return (
              <article
                key={id}
                data-testid={`differential-card-${id}`}
                className="rounded-xl border border-border bg-card p-6 space-y-3 transition hover:border-primary/50"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <span className="rounded-full border border-border bg-muted/60 px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                    {badge}
                  </span>
                </div>
                <h3 className="text-base font-semibold text-foreground">{title}</h3>
                <p className="text-xs text-muted-foreground leading-relaxed">{description}</p>
              </article>
            );
          })}
        </div>
      </section>

      {/* ─── JORNADA COMPLETA: ANTES · DURANTE · DEPOIS ─────────────────────── */}
      <section className="border-t border-border bg-card/40 py-16 sm:py-20" data-testid="lifecycle-section">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 space-y-12">
          <div className="text-center space-y-3 max-w-2xl mx-auto">
            <span className="text-xs font-semibold uppercase tracking-wider text-primary">
              Ciclo Completo do Evento
            </span>
            <h2 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
              Uma plataforma para o antes, o durante e o depois
            </h2>
            <p className="text-sm sm:text-base text-muted-foreground">
              Todos os módulos conversam entre si: a presença alimenta o certificado, os aceitos
              viram Anais e as respostas pós-evento geram o relatório da edição.
            </p>
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            {lifecycleStages.map((stage) => (
              <article
                key={stage.id}
                data-testid={`lifecycle-stage-${stage.id}`}
                className="flex flex-col justify-between rounded-xl border border-border bg-card p-6 space-y-5"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wider text-primary">
                      {stage.label}
                    </span>
                    <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-bold text-muted-foreground">
                      {stage.step}
                    </span>
                  </div>
                  <h3 className="text-lg font-bold text-foreground">{stage.title}</h3>
                </div>

                <ul className="space-y-2.5 text-xs text-muted-foreground">
                  {stage.items.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <CheckCircle2 className="size-3.5 text-primary shrink-0 mt-0.5" aria-hidden />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ─── APRESENTAÇÃO DE PLANOS & QUOTAS ─────────────────────────────────── */}
      <section className="border-t border-border bg-muted/40 py-16 sm:py-20" data-testid="plans-section">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 space-y-12">
          <div className="text-center space-y-3 max-w-2xl mx-auto">
            <span className="text-xs font-semibold uppercase tracking-wider text-primary">
              Planos & Capacidade
            </span>
            <h2 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
              Cresça conforme as demandas da sua instituição
            </h2>
            <p className="text-sm sm:text-base text-muted-foreground">
              Quotas claras de eventos simultâneos, membros de equipe e armazenamento para PDFs e submissões.
            </p>
          </div>

          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {plans.map((plan) => (
              <article
                key={plan.name}
                className={`flex flex-col justify-between rounded-xl border p-6 bg-card transition ${
                  plan.highlight
                    ? 'border-primary ring-2 ring-primary/20 shadow-md relative'
                    : 'border-border'
                }`}
              >
                <div className="space-y-4">
                  {plan.highlight ? (
                    <span className="inline-flex rounded-full bg-primary px-2.5 py-0.5 text-xs font-semibold text-primary-foreground">
                      Mais Popular
                    </span>
                  ) : null}

                  <div>
                    <h3 className="text-lg font-bold text-foreground">{plan.name}</h3>
                    <p className="text-xs text-muted-foreground mt-1">{plan.description}</p>
                  </div>

                  <div className="space-y-1.5 py-2 border-y border-border/70 text-xs">
                    <div className="flex items-center gap-1.5 font-medium text-foreground">
                      <Layers className="size-3.5 text-primary shrink-0" />
                      <span>{plan.events}</span>
                    </div>
                    <div className="flex items-center gap-1.5 font-medium text-foreground">
                      <Users className="size-3.5 text-primary shrink-0" />
                      <span>{plan.members}</span>
                    </div>
                    <div className="flex items-center gap-1.5 font-medium text-foreground">
                      <HardDrive className="size-3.5 text-primary shrink-0" />
                      <span>{plan.storage}</span>
                    </div>
                  </div>

                  <ul className="space-y-2 text-xs text-muted-foreground">
                    {plan.features.map((feature) => (
                      <li key={feature} className="flex items-start gap-2">
                        <CheckCircle2 className="size-3.5 text-success shrink-0 mt-0.5" />
                        <span>{feature}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-6 pt-4 border-t border-border">
                  <a
                    href="#contato"
                    className={`inline-flex w-full items-center justify-center rounded-lg py-2 text-xs font-semibold transition ${
                      plan.highlight
                        ? 'bg-primary text-primary-foreground hover:opacity-90'
                        : 'border border-border hover:bg-muted text-foreground'
                    }`}
                  >
                    Contratar plano
                  </a>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* ─── FORMULÁRIO DE CONTATO (LEAD) ────────────────────────────────────── */}
      <section id="contato" className="mx-auto max-w-4xl px-4 py-16 sm:py-24 sm:px-6" data-testid="lead-capture-section">
        <InstitutionLeadForm />
      </section>

      {/* ─── RODAPÉ DA PLATAFORMA ────────────────────────────────────────────── */}
      <footer className="border-t border-border bg-card py-12 text-xs text-muted-foreground">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 space-y-8">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-6 text-center sm:text-left">
            <div className="space-y-1">
              <div className="flex items-center justify-center sm:justify-start gap-2 font-bold text-sm text-foreground">
                <span className="flex size-6 items-center justify-center rounded-md koveno-tile">
                  <KovenoMark className="size-4" />
                </span>
                <span>Koveno</span>
              </div>
              <p className="max-w-md text-xs text-muted-foreground">
                Plataforma de governança, submissão e certificação digital para organizações de todo o Brasil.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-6 text-xs">
              <Link href="/eventos" className="inline-flex min-h-6 items-center hover:text-foreground transition">
                Explorar Eventos
              </Link>
              <Link href="/eventos?aba=instituicoes" className="inline-flex min-h-6 items-center hover:text-foreground transition">
                Diretório de Instituições
              </Link>
              <Link href="/para-instituicoes" className="inline-flex min-h-6 items-center hover:text-foreground transition font-semibold text-foreground">
                Para Instituições
              </Link>
              <Link href="/login" className="inline-flex min-h-6 items-center hover:text-foreground transition">
                Área do Participante
              </Link>
            </div>
          </div>

          <div className="pt-6 border-t border-border flex flex-col sm:flex-row items-center justify-between gap-4 text-center sm:text-left">
            <div className="space-y-2">
              <p>
                Ambiente em nuvem com conformidade, auditoria e isolamento por instituição
                {SHOWCASE_DOMAIN ? (
                  <>
                    {' '}(<span className="code-data">instituicao.{SHOWCASE_DOMAIN}</span>)
                  </>
                ) : null}
                .
              </p>
              <PublicLegalLinks />
            </div>

            <ThemeChoice variant="public" />
          </div>
        </div>
      </footer>
    </main>
  );
}
