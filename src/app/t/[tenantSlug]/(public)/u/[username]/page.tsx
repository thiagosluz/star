import Link from 'next/link';
import { notFound } from 'next/navigation';
import {
  Award,
  Eye,
  EyeOff,
  ExternalLink,
  Flag,
  Flame,
  GraduationCap,
  Handshake,
  Hourglass,
  Lock,
  Mail,
  Sparkles,
  Trophy,
} from 'lucide-react';

import { getRequestContext } from '@/lib/auth/session';
import { tenantPath } from '@/domain/tenancy/resolution';
import { RARITY_LABELS } from '@/domain/gamification/card-rules';
import { lattesUrl, orcidUrl } from '@/domain/profile/public-profile-rules';
import {
  hasPublicContacts,
  PUBLIC_CONTACT_LABELS,
  PUBLIC_CONTACT_NETWORKS,
} from '@/domain/profile/public-contacts';
import { type CardRarity } from '@/domain/gamification/types';
import { getPublicProfile } from '@/lib/profile/public-profile-service';
import { Avatar, Badge, Card, CardContent, PageHeader, SectionHeading } from '@/components/ui';
import { ProfileReportForm } from '@/components/profile/profile-report-form';
import { CardVisual } from '@/components/gamification/card-visual';
import { resolveArt, resolvePalette } from '@/domain/gamification/card-rules';
import { concordarPt } from '@/domain/shared/text-rules';

export const dynamic = 'force-dynamic';

/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  PERFIL PÚBLICO DO PARTICIPANTE (FASE 44)
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A PÁGINA NÃO DECIDE NADA
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Ela recebe o pacote que `getPublicProfile` montou campo a campo e RENDERIZA o que
 *  veio. Não há `if` de visibilidade aqui: se o campo não está no pacote, ele não é
 *  exibido — e um campo novo só aparece quando a decisão dele passar pelo domínio.
 *  Essa separação é o que impede a página de virar uma segunda régua de privacidade
 *  (e de divergir dela no primeiro ajuste).
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O 404 JÁ ACONTECEU ANTES DAQUI
 *  ─────────────────────────────────────────────────────────────────────────────
 *  Perfil privado ou inexistente chega como `NOT_FOUND` do serviço: a página nunca
 *  sabe a diferença, e por isso não vaza a existência de um handle que a pessoa
 *  decidiu não revelar.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O TOPO VEM DO `PageHeader` — E A INSTITUIÇÃO SAI DO `eyebrow` (FASE 78 · fatia 4)
 *  ─────────────────────────────────────────────────────────────────────────────
 *  O `<header>` escrito à mão (nome da instituição, foto, `<h1>` do nome, handle,
 *  título profissional, nível, links e contatos) virou o componente único:
 *
 *    • o `<h1>` é o NOME — e continua com `data-testid="profile-name"`, que é o
 *      que o E2E lê;
 *    • a FOTO vai no slot `icon`: ela é decorativa ao lado do nome (o nome está
 *      escrito ali), e o `alt` vazio é a consequência honesta disso — antes o
 *      `alt` repetia o nome para quem ouve a tela duas vezes;
 *    • handle e título profissional vão na `description`, que é a linha de
 *      identificação logo abaixo do nome (os dois `data-testid` preservados);
 *    • nível, XP, links e contatos descem para logo depois do cabeçalho: eles são
 *      DADO da pessoa, e não a hierarquia da tela.
 *
 *  O nome da instituição NÃO vira `eyebrow`: o `PublicHeader` da casca já o mostra,
 *  e a F78 decidiu que essa linha (quando existe) diz ONDE a pessoa está — num
 *  perfil público não há grupo de menu a anunciar. A instituição continua na tela
 *  onde ela é informação: a casca pública e o `generateMetadata` acima (título e
 *  `robots`). O `generateMetadata` NÃO depende da forma do JSX: ele lê o serviço.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ tenantSlug: string; username: string }>;
}) {
  const { tenantSlug, username } = await params;

  const context = await getRequestContext();
  const result = await getPublicProfile({
    tenantSlug,
    username,
    viewerUserId: context?.user?.id ?? null,
  });

  if (!result.ok) {
    return { title: 'Perfil não encontrado', robots: { index: false, follow: false } };
  }

  /**
   * O perfil oculto pela moderação não anuncia NOME nem título: a página de aviso não
   * pode continuar publicando a identidade que a decisão tirou do ar (nem para o robô
   * de busca, nem para a prévia do link).
   */
  if (result.page.hiddenReason) {
    return { title: 'Perfil oculto', robots: { index: false, follow: false } };
  }

  const name = result.page.profile.displayName ?? `@${result.page.username}`;

  return {
    title: `${name} · ${result.page.tenantName}`,
    description: result.page.profile.headline ?? undefined,
    /**
     * `noindex` é o PADRÃO, e ser encontrado no Google é uma escolha separada: ter
     * página é diferente de ser achável. Quem não autorizou não aparece em busca
     * nenhuma, nem por nome nem por handle.
     */
    robots: result.page.indexable ? undefined : { index: false, follow: false },
  };
}

export default async function PublicProfilePage({
  params,
}: {
  params: Promise<{ tenantSlug: string; username: string }>;
}) {
  const { tenantSlug, username } = await params;

  const context = await getRequestContext();
  const loggedHere =
    context && context.activeTenant?.tenantSlug === tenantSlug ? (context.user ?? null) : null;

  const result = await getPublicProfile({
    tenantSlug,
    username,
    viewerUserId: loggedHere?.id ?? context?.user?.id ?? null,
  });

  if (!result.ok) notFound();

  const { page } = result;
  const profile = page.profile;

  /**
   * ─── O PERFIL OCULTO NÃO RENDERIZA CONTEÚDO (FASE 56 · E62) ─────────────────
   *
   *  A decisão da moderação tirou a vitrine do ar, e o pacote que o serviço devolve
   *  veio vazio de propósito (só o `@handle`, que é o endereço). A página, fiel à sua
   *  regra de não decidir nada, para AQUI: nenhuma seção é montada, nenhum dado é
   *  desenhado. O aviso diz o fato e o motivo — e o motivo é o que a pessoa precisa
   *  ler para entender o que aconteceu com o perfil dela.
   *
   *  O 404 continua sendo a resposta do handle INEXISTENTE (e do perfil privado que
   *  não existe para este visitante): oculto é um estado da página, não um atalho
   *  para existir sem respeitar a visibilidade.
   */
  if (page.hiddenReason) {
    return (
      <main className="mx-auto max-w-3xl space-y-6 px-4 py-10" data-testid="public-profile">
        <div
          className="space-y-3 rounded-xl border border-border bg-card p-6"
          data-testid="profile-hidden"
          data-reason={page.hiddenReason}
        >
          <PageHeader
            title="Este perfil está oculto por decisão da moderação"
            icon={<EyeOff className="size-6 text-muted-foreground" aria-hidden />}
            description={
              <span data-testid="profile-hidden-reason">
                Motivo registrado: {page.hiddenReason}
              </span>
            }
          />

          <p className="text-sm text-muted-foreground">
            O conteúdo deste perfil deixou de aparecer publicamente em todas as instituições. A conta e o
            @{page.username} continuam existindo — ocultar não apaga nada.
          </p>

          {page.isOwner ? (
            <p className="text-sm" data-testid="profile-hidden-owner">
              Você está vendo o seu próprio perfil. A decisão fica registrada na trilha de auditoria da
              plataforma; se você acredita que houve engano, procure o suporte.
            </p>
          ) : null}
        </div>
      </main>
    );
  }

  const orcid = orcidUrl(profile.orcidId);
  const lattes = lattesUrl(profile.lattesId);

  /** Denunciar exige SESSÃO (a denúncia é um ato atribuível); o dono não denuncia a si. */
  const canReport = Boolean(context?.user) && !page.isOwner;

  return (
    <main className="mx-auto max-w-3xl space-y-8 px-4 py-10" data-testid="public-profile">
      {page.isOwner ? (
        <p
          className="flex items-center gap-2 rounded-lg border border-border bg-surface-low p-3 text-xs text-muted-foreground"
          data-testid="profile-owner-preview"
        >
          <Eye className="size-3.5 shrink-0" aria-hidden />
          Você está vendo o seu próprio perfil. É exatamente isto que as pessoas veem — para mudar o
          que aparece,{' '}
          <Link
            href={tenantPath(tenantSlug, '/meu-perfil-publico')}
            className="underline underline-offset-4"
          >
            edite o seu perfil público
          </Link>
          .
        </p>
      ) : null}

      <div className="space-y-4">
        <PageHeader
          title={profile.displayName ?? `@${page.username}`}
          titleTestId="profile-name"
          icon={
            profile.avatarUrl ? (
              /**
               * A foto vem do acervo (bucket público) e é a MESMA do perfil na
               * plataforma. O `Avatar` de iniciais fica para quem não subiu foto.
               *
               * `alt=""` porque o slot `icon` é decorativo por contrato: o nome
               * está no `<h1>` ao lado, e repeti-lo no `alt` faria quem ouve a
               * tela ouvir a mesma pessoa duas vezes.
               */
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={profile.avatarUrl}
                alt=""
                className="size-20 rounded-full border border-border object-cover"
                data-testid="profile-avatar"
              />
            ) : (
              <Avatar name={profile.displayName ?? page.username} size="lg" />
            )
          }
          description={
            <>
              <span className="code-data" data-testid="profile-handle">
                @{page.username}
              </span>
              {profile.headline ? (
                <>
                  {' · '}
                  <span data-testid="profile-headline">{profile.headline}</span>
                </>
              ) : null}
            </>
          }
        />

        {profile.level !== undefined ? (
          <div className="flex flex-wrap items-center gap-2" data-testid="profile-level">
            <Badge tone="primary">
              <Trophy className="mr-1 size-3" aria-hidden />
              Nível {profile.level}
            </Badge>
            {profile.levelTitle ? <Badge tone="neutral">{profile.levelTitle}</Badge> : null}
            {profile.prestige ? (
              <Badge tone="warning">
                <Sparkles className="mr-1 size-3" aria-hidden />
                Prestígio {profile.prestige}
              </Badge>
            ) : null}
            {profile.streak !== undefined && profile.streak > 1 ? (
              <Badge tone="danger">
                <Flame className="mr-1 size-3" aria-hidden />
                {profile.streak} dias seguidos
              </Badge>
            ) : null}
            {profile.xp !== undefined ? (
              <span className="text-xs text-muted-foreground">{profile.xp} XP</span>
            ) : null}
            {profile.standing ? (
              <span className="text-xs text-muted-foreground" data-testid="profile-standing">
                top {profile.standing.topPercent}% de {profile.standing.sampleSize} pessoas com XP
              </span>
            ) : null}
          </div>
        ) : null}

        {orcid || lattes || profile.siteUrl ? (
          <div className="flex flex-wrap items-center gap-3 text-xs" data-testid="profile-links">
            {orcid ? (
              <a
                href={orcid}
                target="_blank"
                rel="noopener noreferrer nofollow me"
                className="inline-flex items-center gap-1 underline underline-offset-4"
              >
                ORCID <ExternalLink className="size-3" aria-hidden />
              </a>
            ) : null}
            {lattes ? (
              <a
                href={lattes}
                target="_blank"
                rel="noopener noreferrer nofollow me"
                className="inline-flex items-center gap-1 underline underline-offset-4"
              >
                Lattes <ExternalLink className="size-3" aria-hidden />
              </a>
            ) : null}
            {profile.siteUrl ? (
              <a
                href={profile.siteUrl}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="inline-flex items-center gap-1 underline underline-offset-4"
              >
                site pessoal <ExternalLink className="size-3" aria-hidden />
              </a>
            ) : null}
          </div>
        ) : null}

        {/**
         * Contato (FASE 45): e-mail e redes sociais saem JUNTOS, e só quando a pessoa
         * autoriza o campo "E-mail e redes sociais" — que nasce desligado. O cartão da
         * equipe do evento lê a MESMA autorização (`buildPublicTeam`), então ligar aqui
         * liga lá também: é uma decisão, não duas.
         */}
        {profile.email || hasPublicContacts(profile.socialLinks) ? (
          <div className="flex flex-wrap items-center gap-3 text-sm" data-testid="profile-contacts">
            {profile.email ? (
              <a
                href={`mailto:${profile.email}`}
                className="inline-flex items-center gap-1.5 underline underline-offset-4"
              >
                <Mail className="size-3.5" aria-hidden />
                {profile.email}
              </a>
            ) : null}
            {PUBLIC_CONTACT_NETWORKS.map((network) => {
              const url = profile.socialLinks?.[network];
              if (!url) return null;

              return (
                <a
                  key={network}
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="inline-flex items-center gap-1.5 underline underline-offset-4"
                >
                  {PUBLIC_CONTACT_LABELS[network]} <ExternalLink className="size-3" aria-hidden />
                </a>
              );
            })}
          </div>
        ) : null}
      </div>

      {profile.bio ? (
        <section className="space-y-2" data-testid="profile-bio">
          <SectionHeading title="Sobre" />
          <p className="text-sm">{profile.bio}</p>
        </section>
      ) : null}

      {profile.interests && profile.interests.length > 0 ? (
        <section className="space-y-2" data-testid="profile-interests">
          <SectionHeading title="Interesses" description="Declarados por esta pessoa." />
          <ul className="flex flex-wrap gap-2">
            {profile.interests.map((interest) => (
              <li key={interest}>
                <Badge tone="neutral">{interest}</Badge>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {profile.pinnedCards && profile.pinnedCards.length > 0 ? (
        <section className="space-y-3" data-testid="profile-cards">
          <SectionHeading
            title="Cartas em destaque"
            description="Escolhidas pela própria pessoa. O álbum completo é privado."
          />
          <ul className="flex flex-wrap gap-4">
            {profile.pinnedCards.map((card) => (
              <li key={`${card.name}-${card.isFoil ? 'foil' : 'plain'}`}>
                {/* Grandes, como no álbum: a vitrine da pessoa (Cartas · Fase 4). */}
                <CardVisual
                  name={card.name}
                  rarity={card.rarity}
                  palette={card.palette ?? resolvePalette(null, card.rarity)}
                  imageUrl={card.imageUrl ?? resolveArt(null).imageUrl}
                  isFoil={card.isFoil}
                  level={card.level ?? null}
                  quantity={card.quantity ?? 0}
                  collectorNumber={card.collectorNumber ?? null}
                  collectionTotal={card.collectionTotal ?? null}
                  size="md"
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  {RARITY_LABELS[card.rarity as CardRarity]}
                  {card.isFoil ? ' · foil' : ''}
                </p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {profile.collection ? (
        <section className="space-y-2" data-testid="profile-collection">
          <SectionHeading title="Coleção" />
          <p className="text-sm text-muted-foreground">
            {/* A mesma conta do álbum: "3 de 8 cartas". */}
            {profile.collection.owned} de {concordarPt(`${profile.collection.total} carta(s)`)}
            {profile.collection.foils > 0 ? ` · ${profile.collection.foils} foil` : ''}
            {Object.entries(profile.collection.byRarity).length > 0
              ? ` · ${Object.entries(profile.collection.byRarity)
                  .map(([rarity, count]) => `${count} ${RARITY_LABELS[rarity as CardRarity] ?? rarity}`)
                  .join(', ')}`
              : ''}
          </p>
        </section>
      ) : null}

      {profile.eventCount !== undefined || (profile.events && profile.events.length > 0) ? (
        <section className="space-y-3" data-testid="profile-events">
          <SectionHeading
            title="Participação"
            description="Eventos que esta pessoa escolheu mostrar."
          />
          {profile.eventCount !== undefined ? (
            <p className="text-sm text-muted-foreground">
              {concordarPt(`${profile.eventCount} evento(s) nesta instituição.`)}
            </p>
          ) : null}
          {profile.events && profile.events.length > 0 ? (
            <ul className="space-y-1 text-sm">
              {profile.events.map((event) => (
                <li key={`${event.title}-${event.year}`} className="flex items-center gap-2">
                  <GraduationCap className="size-3.5 text-muted-foreground" aria-hidden />
                  {event.title}
                  <span className="text-xs text-muted-foreground">{event.year}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}

      {profile.certificates && profile.certificates.length > 0 ? (
        <section className="space-y-3" data-testid="profile-certificates">
          <SectionHeading
            title="Certificados"
            description="Cada um pode ser conferido no endereço público de validação."
          />
          <ul className="space-y-2">
            {profile.certificates.map((certificate) => (
              <li key={certificate.validationUrl}>
                <Card>
                  <CardContent className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <span className="flex items-center gap-2 text-sm">
                      <Award className="size-4 text-primary" aria-hidden />
                      <span>
                        {certificate.title}
                        {certificate.workloadLabel ? (
                          <span className="text-xs text-muted-foreground">
                            {' '}
                            · {certificate.workloadLabel}
                          </span>
                        ) : null}
                      </span>
                    </span>
                    <a
                      href={certificate.validationUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs underline underline-offset-4"
                    >
                      conferir <ExternalLink className="size-3" aria-hidden />
                    </a>
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {page.moreForAttendees ? (
        <section
          className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card p-4"
          data-testid="profile-more"
        >
          <Lock className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <p className="min-w-0 flex-1 text-sm">
            Esta pessoa compartilha mais informações com quem participa da instituição.
          </p>
          <Link
            href={`/login?redirectTo=${encodeURIComponent(tenantPath(tenantSlug, `/u/${page.username}`))}`}
            className="inline-flex items-center gap-2 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground transition hover:opacity-90"
            data-testid="profile-login"
          >
            Entrar para ver
          </Link>
        </section>
      ) : null}

      {/**
       * ─── DENÚNCIA (FASE 56 · E62) ──────────────────────────────────────────────
       *
       *  Visível só para quem está AUTENTICADO e não é o dono do perfil: denunciar é
       *  um ato atribuível, e a pessoa não denuncia a si mesma (o serviço recusa de
       *  qualquer forma — a tela não oferece o que seria negado).
       *
       *  Quem já tem denúncia ABERTA contra este perfil vê o estado, e não o botão:
       *  `page.alreadyReported` vem do serviço, que é quem conhece o histórico.
       */}
      {page.alreadyReported ? (
        <p
          className="flex items-start gap-2 rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground"
          data-testid="profile-report-pending"
        >
          <Hourglass className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          Você denunciou este perfil e a análise está em andamento pela moderação da plataforma.
        </p>
      ) : canReport ? (
        <ProfileReportForm
          tenantSlug={tenantSlug}
          username={page.username}
          displayName={profile.displayName ?? `@${page.username}`}
        />
      ) : context?.user ? null : (
        <p
          className="flex items-start gap-2 rounded-lg border border-dashed border-border-strong/60 bg-surface-low/60 p-4 text-xs text-muted-foreground"
          data-testid="profile-report-anonymous"
        >
          <Flag className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          <span>
            Viu algo errado neste perfil?{' '}
            <Link
              href={`/login?redirectTo=${encodeURIComponent(tenantPath(tenantSlug, `/u/${page.username}`))}`}
              className="underline underline-offset-4"
            >
              Entre na sua conta
            </Link>{' '}
            para denunciar — a moderação da plataforma analisa o relato.
          </span>
        </p>
      )}

      <footer className="flex items-start gap-2 border-t border-border pt-4 text-xs text-muted-foreground">
        <Handshake className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        <p>
          Este perfil é da pessoa, e cada informação aqui foi autorizada por ela — o que não aparece
          não foi liberado, nem para esta instituição.
        </p>
      </footer>
    </main>
  );
}
