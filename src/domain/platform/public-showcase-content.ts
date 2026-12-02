/**
 * Catálogo declarativo de conteúdo das vitrines públicas (`/` e `/para-instituicoes`).
 *
 * Centralizar as seções em domínio puro permite validar cobertura de módulos,
 * simetria de grades e ausência de jargão técnico excessivo por testes unitários,
 * mantendo as páginas Server Components enxutas (FASE 155 · ADR-561).
 */

export type HomeJourneyIconKey = 'calendar' | 'qr' | 'sparkles' | 'award';

export interface HomeJourneyPillar {
  id: string;
  icon: HomeJourneyIconKey;
  title: string;
  description: string;
}

export type InstitutionDifferentialIconKey =
  | 'presentation'
  | 'wallet'
  | 'book'
  | 'qr'
  | 'award'
  | 'chart'
  | 'sparkles'
  | 'building'
  | 'shield';

export interface InstitutionDifferential {
  id: string;
  icon: InstitutionDifferentialIconKey;
  badge: string;
  title: string;
  description: string;
}

export interface LifecycleStage {
  id: 'antes' | 'durante' | 'depois';
  step: string;
  label: string;
  title: string;
  items: readonly string[];
}

export interface InstitutionPlan {
  id: string;
  name: string;
  description: string;
  events: string;
  members: string;
  storage: string;
  features: readonly string[];
  highlight: boolean;
}

export const HOME_JOURNEY_HEADING =
  'Toda a jornada do evento: da inscrição ao pós-evento';

export const HOME_JOURNEY_SUBTITLE =
  'Acompanhe sua trajetória acadêmica e profissional em uma plataforma desenhada para valorizar cada participação, trabalho e conquista.';

export const HOME_JOURNEY_PILLARS: readonly HomeJourneyPillar[] = [
  {
    id: 'inscricoes-programacao',
    icon: 'calendar',
    title: 'Inscrições & Agenda Pessoal',
    description:
      'Inscreva-se com um perfil único, monte sua programação com alerta de conflito de horário, exporte para o calendário (.ics) e acompanhe a lista de espera em tempo real.',
  },
  {
    id: 'credenciamento-inteligente',
    icon: 'qr',
    title: 'Credenciamento Inteligente',
    description:
      'Crachá digital no celular com QR Code, balcão preparado para operar mesmo sem internet e autocredenciamento antifraude por atividade e minicurso.',
  },
  {
    id: 'trabalhos-anais-gamificacao',
    icon: 'sparkles',
    title: 'Trabalhos, Anais & Gamificação',
    description:
      'Submeta artigos com avaliação por pares, publique nos Anais com citação ABNT e BibTeX, ganhe XP, cumpra missões e desbloqueie cartas colecionáveis.',
  },
  {
    id: 'certificados-pos-evento',
    icon: 'award',
    title: 'Certificados & Pós-Evento',
    description:
      'Receba certificados com carga horária real, QR Code permanente de validação e avalie o evento na pesquisa de satisfação com NPS para evoluir as próximas edições.',
  },
] as const;

export const HOME_INSTITUTION_HIGHLIGHTS: readonly string[] = [
  'Dados 100% isolados por instituição e prontos para LGPD',
  'Mídia Kit ao vivo, cotas de patrocínio e captação de leads no estande',
  'Finanças, editais de fomento e prestação de contas sem glosa',
  'Submissão duplamente cega, Anais científicos e indexação acadêmica',
  'Credenciamento offline, crachás térmicos e Estúdio de Certificados',
  'Pesquisa pós-evento com NPS, gráficos e Relatório Executivo em PDF',
] as const;

export const INSTITUTION_DIFFERENTIALS: readonly InstitutionDifferential[] = [
  {
    id: 'midiakit-patrocinio',
    icon: 'presentation',
    badge: 'Captação',
    title: 'Mídia Kit & Captação de Patrocínio',
    description:
      'Monte o Mídia Kit do evento com prévia ao vivo em 3 templates, link público com contador de visitas, exportação em PDF (A4 e 16:9), caixa de propostas com conversão em 1 clique e QR de estande para leads LGPD.',
  },
  {
    id: 'financas-fomento',
    icon: 'wallet',
    badge: 'Financeiro',
    title: 'Finanças, Fomento & Prestação de Contas',
    description:
      'Controle orçamento por evento, rubricas de editais (CNPq, CAPES, FAPs e fundações), alertas preventivos contra glosa, livro-razão de receitas e despesas e exportação auditável em CSV.',
  },
  {
    id: 'submissoes-anais',
    icon: 'book',
    badge: 'Acadêmico',
    title: 'Submissões, Revisão por Pares & Anais',
    description:
      'Chamadas com avaliação duplamente cega, rubricas ponderadas, detecção de conflito de interesse e publicação de Anais com citações ABNT, APA, BibTeX, RIS, Google Scholar e OAI-PMH 2.0.',
  },
  {
    id: 'credenciamento-offline',
    icon: 'qr',
    badge: 'Operação',
    title: 'Credenciamento Offline, Crachás & QR',
    description:
      'Balcão offline-first que sincroniza ao voltar a conexão, autocredenciamento por QR dinâmico antifraude, folha A4, impressoras térmicas ZPL e registro preciso de presença por atividade.',
  },
  {
    id: 'certificacao-estudio',
    icon: 'award',
    badge: 'Certificação',
    title: 'Estúdio de Certificados & QR Code',
    description:
      'Personalize o layout visual com prévia ao vivo, emita em lote para participantes, palestrantes, autores e equipe com carga horária real e página pública permanente de validação criptográfica.',
  },
  {
    id: 'pesquisa-nps',
    icon: 'chart',
    badge: 'Pós-Evento',
    title: 'Pesquisa Pós-Evento, NPS & Relatórios',
    description:
      'Colete feedback estruturado com cálculo automático de NPS, médias por critério, temas mais citados, incentivo opcional por XP ou na retirada do certificado e Relatório Executivo em PDF.',
  },
  {
    id: 'gamificacao-engajamento',
    icon: 'sparkles',
    badge: 'Engajamento',
    title: 'Gamificação, Missões & Cartas',
    description:
      'Estimule presença e networking com pontos de experiência (XP), missões por evento, ranking opcional e cartas digitais colecionáveis concedidas automaticamente por conquistas.',
  },
  {
    id: 'vitrine-subdominio',
    icon: 'building',
    badge: 'Identidade',
    title: 'Vitrine Pública & Subdomínio Próprio',
    description:
      'Publique a página oficial da instituição e de cada evento sob subdomínio próprio, com identidade visual personalizada, editor de blocos, portal do palestrante e agenda pública interativa.',
  },
  {
    id: 'governanca-lgpd',
    icon: 'shield',
    badge: 'Governança',
    title: 'Isolamento LGPD, Kanban & API',
    description:
      'Dados estritamente isolados por instituição, papéis granulares, gestão de demandas em Kanban e cronograma Gantt, trilha de auditoria legível por humanos e API v1 com webhooks assinados.',
  },
] as const;

export const INSTITUTION_LIFECYCLE_STAGES: readonly LifecycleStage[] = [
  {
    id: 'antes',
    step: '01',
    label: 'Antes do evento',
    title: 'Planeje, capte patrocínio e abra chamadas',
    items: [
      'Mídia Kit interativo com PDF e caixa de propostas',
      'Página pública personalizada com subdomínio próprio',
      'Inscrições, formulários sob medida e lista de espera',
      'Chamadas de trabalhos, revisão por pares e Kanban da equipe',
    ],
  },
  {
    id: 'durante',
    step: '02',
    label: 'Durante o evento',
    title: 'Opere a portaria e engaje o público sem travar',
    items: [
      'Credenciamento offline-first e crachás A4 ou térmicos ZPL',
      'Autocredenciamento por QR dinâmico nas salas e minicursos',
      'Agenda pessoal do participante com alerta de conflito',
      'Gamificação com XP, missões e captação de leads nos estandes',
    ],
  },
  {
    id: 'depois',
    step: '03',
    label: 'Depois do evento',
    title: 'Certifique, publique Anais e preste contas',
    items: [
      'Emissão em lote no Estúdio de Certificados com QR permanente',
      'Publicação de Anais com ABNT, BibTeX, Google Scholar e OAI-PMH',
      'Pesquisa de satisfação com NPS, gráficos e Relatório Executivo PDF',
      'Fechamento financeiro e prestação de contas para editais de fomento',
    ],
  },
] as const;

export const INSTITUTION_PLANS: readonly InstitutionPlan[] = [
  {
    id: 'free',
    name: 'Gratuito (Free)',
    description: 'Ideal para comunidades abertas e projetos acadêmicos iniciais.',
    events: '1 evento ativo',
    members: 'Até 3 membros na equipe',
    storage: '500 MB de armazenamento',
    features: [
      'Inscrições públicas e agenda interativa',
      'Crachá digital e validação por QR Code',
      'Mídia Kit público com link compartilhável',
      'Pesquisa de satisfação pós-evento',
    ],
    highlight: false,
  },
  {
    id: 'starter',
    name: 'Starter',
    description: 'Para departamentos universitários e simpósios regionais.',
    events: 'Até 5 eventos ativos',
    members: 'Até 10 membros na equipe',
    storage: '5 GB de armazenamento',
    features: [
      'Tudo do plano Gratuito',
      'Submissão por pares com pareceristas e Anais',
      'Credenciamento offline e crachás térmicos ZPL',
      'Estúdio de Certificados e gamificação com cartas',
    ],
    highlight: false,
  },
  {
    id: 'pro',
    name: 'Profissional',
    description: 'Para congressos anuais, faculdades e grandes conferências.',
    events: 'Até 20 eventos ativos',
    members: 'Até 30 membros na equipe',
    storage: '25 GB de armazenamento',
    features: [
      'Tudo do plano Starter',
      'Finanças, editais de fomento e prestação de contas',
      'Relatório Executivo NPS em PDF e exportação CSV',
      'Comunicados em massa, Kanban e Portal do Palestrante',
    ],
    highlight: true,
  },
  {
    id: 'enterprise',
    name: 'Enterprise / Redes',
    description: 'Para reitorias, federações e grandes corporações.',
    events: 'Eventos ilimitados',
    members: 'Equipe ilimitada',
    storage: 'Armazenamento sob demanda',
    features: [
      'Tudo do plano Profissional',
      'API v1, webhooks assinados e OAI-PMH 2.0',
      'Auditoria estendida, 2FA e compliance LGPD',
      'Suporte dedicado com SLA institucional',
    ],
    highlight: false,
  },
] as const;
