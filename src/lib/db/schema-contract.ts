/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  Contrato de isolamento multi-tenant com o banco.
 *
 *  Este arquivo é a ÚNICA fonte de verdade sobre "quais tabelas são de tenant".
 *  Ele é consumido por:
 *
 *    • prisma/scripts/assert-schema-contract.mjs  — falha o CI/migração se uma
 *      tabela nova com `tenantId` ficar sem RLS.
 *    • prisma/scripts/assert-tenant-isolation.mjs — o teste de integração que
 *      prova, contra um banco real, que um tenant não enxerga o outro.
 *
 *  Se você criar uma tabela com `tenantId` no schema.prisma e esquecer de
 *  adicioná-la aqui, o contrato acusa. Esse é o ponto: tornar o esquecimento
 *  impossível de passar silenciosamente.
 * ═══════════════════════════════════════════════════════════════════════════════
 */

/** Nome da role de runtime (sujeita a RLS). */
export const APP_ROLE = 'eventflow_app';

/** Nome da role administrativa (dona do schema, usada só por CLI/seed). */
export const ADMIN_ROLE = 'eventflow_admin';

/**
 * Tabelas cuja coluna `tenantId` é a fronteira de isolamento.
 * Todas precisam de RLS habilitada, FORCE e a policy `tenant_isolation`.
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  PARTIÇÕES NÃO ENTRAM NESTA LISTA (FASE 13)
 * ─────────────────────────────────────────────────────────────────────────────
 *  `audit_logs` é particionada por mês, e cada partição (`audit_logs_2026_09`, …)
 *  é uma tabela real com `tenantId`. Elas não podem ser listadas aqui: o nome
 *  depende da data corrente, e uma lista que muda todo mês é uma lista que
 *  alguém esquece de atualizar — exatamente o defeito que motivou a descoberta
 *  por introspecção na FASE 8.
 *
 *  A proteção das partições é verificada ESTRUTURALMENTE em
 *  `assert-schema-contract.mjs` (seção 3b): toda tabela com `relispartition`
 *  precisa de RLS + FORCE + policy, e o script de manutenção
 *  (`prisma/scripts/ensure-audit-partitions.mjs`) aplica as três ao criar cada
 *  partição nova.
 */
export const TENANT_SCOPED_TABLES = [
  'user_tenant_profiles',
  'role_assignments',
  'events',
  'rooms',
  'activities',
  'activity_speakers',
  'speaker_profiles',
  'speaker_materials',
  'event_pages',
  'event_page_versions',
  'page_blocks',
  'media_assets',
  'sponsor_tiers',
  'sponsors',
  'registrations',
  'attendances',
  'tracks',
  'submissions',
  'submission_authors',
  'submission_files',
  'review_assignments',
  'reviews',
  'review_conflicts',
  'profile_reports',
  'card_templates',
  'user_cards',
  'user_xp_profiles',
  'xp_transactions',
  'task_definitions',
  'user_task_progress',
  'certificates',
  'audit_logs',
  'reviewer_expertise',
  'reviewer_conflict_declarations',
  'raffles',
  'raffle_winners',
  /**
   * FASE 30 — rodadas de apuração. Cada momento do sorteio é uma linha aqui, com o
   * próprio compromisso, lista e resultado; a tabela nasce sob RLS como as demais.
   */
  'raffle_rounds',
  /**
   * FASE 31 — crachá do participante no evento. Um código opaco por par
   * (evento, pessoa): a presença continua sendo por (pessoa × atividade), em
   * `attendances`, e é o CONTEXTO da leitura que decide onde registrá-la.
   */
  'event_credentials',
  /**
   * FASE 32 — recado da instituição para um participante. Guarda o que ele vê na
   * caixa de entrada e o que saiu por e-mail (o vínculo com o outbox é a
   * `dedupeKey`, não uma coluna de referência). A `userId` é do DESTINATÁRIO: a
   * policy por instituição continua sendo o que impede uma instituição de ler o
   * recado da outra.
   */
  'participant_messages',
  /**
   * FASE 33 — chamada de propostas do evento. Cada chamada tem o próprio TIPO e a
   * própria JANELA (o minicurso fecha antes do artigo), e a proposta continua sendo
   * uma linha de `submissions` — que já está aqui. A `trackId` é opcional:
   * palestrante e minicurso não têm eixo temático.
   */
  'call_for_proposals',
  /**
   * FASE 15 — comunicação. As duas tabelas entram aqui mesmo com semânticas
   * diferentes: `email_messages` tem `tenantId` NULO nas mensagens de PLATAFORMA
   * (verificação de e-mail, redefinição de senha), e a policy faz exatamente o que
   * se espera — nenhuma instituição enxerga mensagem sem instituição. Quem as
   * escreve nesse caso é a conexão administrativa (BYPASSRLS), nunca o runtime.
   */
  'email_messages',
  'tenant_invitations',
  /**
   * FASE 37 — exigências de confirmação POR INSCRIÇÃO. O snapshot do que a pessoa foi
   * cobrada no dia da inscrição (com o veredito de cada item) é dado da instituição como
   * qualquer outro: a fila da equipe lê o que falta e a confirmação automática da vaga
   * depende de o checklist de uma instituição não aparecer na outra.
   */
  'registration_confirmation_items',
  /**
   * FASE 38 — quadro de demandas internas do evento. As nove tabelas entram
   * juntas porque nascem do mesmo ato: o quadro, suas colunas, as demandas, quem
   * está com elas, o que foi conversado, quem foi mencionado, a linha do tempo do
   * cartão e as equipes do evento (com seus membros). Todas têm `tenantId` — a
   * demanda de uma instituição não pode aparecer no quadro de outra, e é a RLS que
   * garante isso mesmo se uma consulta esquecer o filtro.
   */
  'demand_boards',
  'demand_columns',
  'demands',
  'demand_assignees',
  'demand_comments',
  'demand_mentions',
  'demand_events',
  'event_teams',
  'event_team_members',
  /**
   * FASE 40 — modelo visual do certificado (arte de fundo e layout). A identidade
   * visual é da INSTITUIÇÃO: o modelo de uma não pode ser aplicado nem lido pelo
   * certificado de outra, e a RLS é o que garante isso mesmo numa consulta que
   * esqueça o filtro. O layout mora em `JSON` e o snapshot da emissão fica em
   * `certificates`, que já está sob RLS.
   */
  'certificate_templates',
  /**
   * FASE 42 — experiência do patrocinador (vínculo, QR e leitura).
   *
   * As três carregam dado de TERCEIRO: o vínculo diz quem entra na área do
   * patrocinador, o QR diz o que a organização cadastrou para ele e a LEITURA
   * guarda o contato autorizado pelo participante. Vazamento aqui não é só
   * desconforto: é dado pessoal chegando a um patrocinador que não é o dono dele.
   */
  'sponsor_users',
  'sponsor_qr_codes',
  'sponsor_scans',
  /**
   * FASE 48 — link público de UMA carta, criado por quem a conquistou. A
   * instituição vem do slug da URL, então a RLS isola de verdade: token de outra
   * instituição não é encontrado, sem consulta privilegiada.
   */
  'card_share_links',
  /**
   * FASE 49 — exportação de dados pessoais com prazo. A linha guarda o ATO (quem
   * pediu, o que, com que filtros e até quando vale), e não o arquivo: o CSV é
   * regerado no download, então não há cópia de dado pessoal parada esperando
   * alguém apagar.
   */
  'data_exports',
  /**
   * FASE 64 — a página pública da instituição. É a vitrine da casa, com o
   * rascunho e a versão publicada na MESMA linha. Entra aqui como qualquer outra
   * tabela de tenant: a página de uma instituição não pode ser lida — nem
   * publicada — a partir do contexto de outra, e é a RLS que garante isso mesmo se
   * uma consulta esquecer o filtro (o slug da URL é entrada de visitante anônimo).
   */
  'tenant_public_pages',
  /**
   * FASE 65 — favorito do participante (pessoa × atividade). É preferência
   * PESSOAL, mas continua sendo dado da instituição: a agenda de quem participa
   * de um evento não pode ser lida a partir do contexto de outra casa, e a RLS é
   * o que garante isso mesmo numa consulta que esqueça o filtro. Não há FK para
   * `registrations` — favoritar não reserva vaga (ver o modelo no schema).
   */
  'activity_favorites',
  /**
   * FASE 67 — comunicação segmentada. As duas são dado da instituição, e por
   * motivos diferentes:
   *
   *   • `communication_campaigns` guarda o ATO de enviar, com a definição do
   *     segmento (os fatos e os parâmetros). A campanha de uma casa não pode ser
   *     lida — nem disparada — a partir do contexto de outra;
   *   • `communication_unsubscribes` guarda a decisão de uma PESSOA sobre receber
   *     daquela instituição, com o hash do token que desfaz o descadastro. É dado
   *     pessoal: vazá-lo entre casas diria a um organizador quem saiu da lista do
   *     vizinho.
   *
   * Nenhuma das duas escreve no outbox por caminho próprio: o disparo usa o
   * `email_messages` da FASE 15, que já está aqui.
   */
  'communication_campaigns',
  'communication_unsubscribes',
  /**
   * FASE 111 — anais do evento e entradas curadas. Cada instituição governa a
   * publicação dos próprios anais (rascunho não pode vazar para outro tenant).
   */
  'proceedings_volumes',
  'proceedings_entries',
  /**
   * FASE 113 — pontos de autocredenciamento por QR Code (portaria e atividades).
   * Contém o segredo de TOTP e o PIN de sala, exigindo isolamento rigoroso por tenant.
   */
  'self_checkin_points',
  /**
   * FASE 122 — fontes de fomento/patrocínio e lançamentos financeiros do evento.
   * Guardam valores contratuais, processos SEI/editais, CPF/CNPJ de favorecidos e notas fiscais.
   */
  'event_funding_sources',
  'event_financial_entries',
  /**
   * FASE 151 — mídia kit de patrocínio do evento e propostas comerciais enviadas
   * pelo link público. Isolamento por instituição sob RLS + FORCE.
   */
  'event_media_kits',
  'media_kit_inquiries',
  /**
   * FASE 153 — pesquisa de satisfação pós-evento e respostas dos participantes.
   * Isolamento por instituição sob RLS + FORCE.
   */
  'event_surveys',
  'event_survey_responses',
];

/**
 * Tabelas globais de identidade. Não têm `tenantId` por decisão de arquitetura
 * (ADR-002) mas ainda assim recebem RLS com policies próprias.
 */
export const GLOBAL_TABLES_WITH_RLS = ['user', 'session', 'tenants'];

/**
 * Tabelas deliberadamente SEM RLS.
 *
 * `account` e `verification` pertencem ao fluxo de autenticação, que acontece
 * ANTES de existir tenant ativo. Aplicar RLS aqui quebraria o login sem ganho
 * de segurança: o acesso já é mediado por `identifier`/`userId`.
 *
 * `job_runs` (FASE 36) e `institution_leads` (FASE 71) entram aqui pela mesma razão de
 * fundo — não há `tenantId` por onde isolar, porque a passada de uma rotina atende
 * todas as instituições e um lead quer ser cliente da plataforma —, mas o que as
 * protege é a **revogação explícita de privilégios** da role de runtime.
 * Sem isso, o padrão do banco deixaria o runtime ler ou escrever dados de plataforma.
 * `PLATFORM_ONLY_TABLES` é o que a verificação de contrato usa para exigir a revogação.
 */
export const PLATFORM_ONLY_TABLES = ['job_runs', 'institution_leads', 'cookie_consents', 'help_feedback', 'mobile_devices', 'push_deliveries'];

/**
 * Tabelas de IDENTIDADE que o runtime não pode alcançar (FASE 47 · ampliada na 49).
 *
 * `two_factor` guarda a semente TOTP e os códigos de recuperação. Diferente de
 * `account` — que tem um hash scrypt e por isso convive com o privilégio padrão —,
 * o que está aqui é a chave que GERA códigos válidos: quem lê, entra.
 *
 * `identity_audit_logs` (FASE 49) entra pela mesma razão de fundo: é a trilha de
 * segurança da CONTA — não tem `tenantId` por onde isolar, e quem pode apagá-la
 * pode apagar o rastro de uma invasão. Quem escreve e lê é a conexão de plataforma.
 *
 * A resposta não é inventar uma policy para uma tabela sem `tenantId`, e sim tirar o
 * privilégio: quem acessa é a biblioteca de autenticação (ou o serviço de trilha),
 * pela conexão de plataforma (`adminPrisma`, invariante nº 1). A verificação de
 * contrato exige a revogação (`prisma/migrations/20260927180000_two_factor` e
 * `20260929110000_identity_audit_logs`).
 *
 * `twoFactorEnabled` fica em `user`, que o runtime lê: a tela da conta precisa saber
 * se o segundo fator está ligado, e isso não é segredo.
 */
export const IDENTITY_ONLY_TABLES = ['two_factor', 'identity_audit_logs', 'account', 'verification', 'session'];

/** Role do contêiner de backup: lê tudo, não escreve nada (FASE 170 · ADR-595). */
export const BACKUP_ROLE = 'eventflow_backup';

/** Role da conexão de plataforma (`adminPrisma`) em produção. */
export const PLATFORM_ROLE = 'eventflow_platform';

/**
 * TUDO o que a conexão de plataforma pode fazer, tabela por tabela (FASE 169 · ADR-594).
 *
 * Ela atravessa a RLS por natureza (governança e login acontecem fora de uma
 * instituição), então o que a limita é esta lista. Tabela nova fica de fora até alguém
 * a escrever aqui E em `docker/postgres/init/03-platform-role.sql`; o `db:verify` exige
 * igualdade, nem mais nem menos.
 */
export const PLATFORM_ROLE_GRANTS: Readonly<Record<string, readonly string[]>> = {
  user: ['SELECT', 'INSERT', 'UPDATE'],
  session: ['SELECT', 'INSERT', 'UPDATE', 'DELETE'],
  account: ['SELECT', 'INSERT', 'UPDATE', 'DELETE'],
  verification: ['SELECT', 'INSERT', 'UPDATE', 'DELETE'],
  two_factor: ['SELECT', 'INSERT', 'UPDATE', 'DELETE'],
  tenants: ['SELECT', 'INSERT', 'UPDATE'],
  user_tenant_profiles: ['SELECT', 'INSERT', 'UPDATE'],
  role_assignments: ['SELECT', 'INSERT', 'UPDATE'],
  audit_logs: ['SELECT', 'INSERT'],
  identity_audit_logs: ['SELECT', 'INSERT'],
  job_runs: ['SELECT', 'INSERT', 'UPDATE'],
  email_messages: ['SELECT', 'INSERT', 'UPDATE'],
  cookie_consents: ['SELECT', 'INSERT'],
  /** F189: só contagem por artigo; o voto é `INSERT ... ON CONFLICT DO UPDATE`. */
  help_feedback: ['SELECT', 'INSERT', 'UPDATE'],
  mobile_devices: ['SELECT', 'INSERT', 'UPDATE', 'DELETE'],
  push_deliveries: ['SELECT', 'INSERT', 'DELETE'],
  institution_leads: ['SELECT', 'INSERT', 'UPDATE'],
  profile_reports: ['SELECT', 'UPDATE'],
  events: ['SELECT'],
  registrations: ['SELECT'],
  certificates: ['SELECT'],
  attendances: ['SELECT'],
  submissions: ['SELECT'],
  xp_transactions: ['SELECT'],
  submission_files: ['SELECT'],
  media_assets: ['SELECT'],
  speaker_materials: ['SELECT'],
  certificate_templates: ['SELECT'],
};

export const TABLES_WITHOUT_RLS = [
  'account',
  'verification',
  'two_factor',
  'identity_audit_logs',
  ...PLATFORM_ONLY_TABLES,
];

/** Todas as tabelas que devem ter `relrowsecurity = true`. */
export const EXPECTED_RLS_TABLES = [...TENANT_SCOPED_TABLES, ...GLOBAL_TABLES_WITH_RLS];
