/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — Especificação OpenAPI 3.1.0 da API Mobile v1 (FASE 167 · ADR-580)
 *
 *  Fonte única do contrato HTTP consumido pelo aplicativo Flutter (geração de
 *  clientes Dart e auditoria automatizada de rotas em disco vs especificação).
 *  Zero dependências de Next.js ou Prisma.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { MOBILE_API_VERSION } from '@/domain/mobile/mobile-api-rules';
import { MOBILE_SYNC_MAX_BATCH } from '@/domain/mobile/mobile-checkin-rules';

export interface MobileOpenApiParameter {
  name: string;
  in: 'path' | 'query';
  required: boolean;
  description: string;
  schema: Record<string, unknown>;
}

export interface MobileOpenApiOperation {
  operationId: string;
  tags: readonly string[];
  summary: string;
  description?: string;
  security: ReadonlyArray<Record<string, readonly string[]>>;
  parameters?: readonly MobileOpenApiParameter[];
  requestBody?: {
    required: boolean;
    content: {
      'application/json': {
        schema: Record<string, unknown>;
      };
    };
  };
  responses: Record<
    string,
    {
      description: string;
      content?: {
        'application/json': {
          schema: Record<string, unknown>;
        };
      };
    }
  >;
}

export type MobileHttpMethod = 'get' | 'post' | 'put' | 'patch' | 'delete';

export interface MobileOpenApiDocument {
  openapi: '3.1.0';
  info: {
    title: string;
    version: string;
    description: string;
  };
  servers: ReadonlyArray<{ url: string; description: string }>;
  tags: ReadonlyArray<{ name: string; description: string }>;
  components: {
    securitySchemes: {
      bearerAuth: {
        type: 'http';
        scheme: 'bearer';
        bearerFormat: string;
        description: string;
      };
    };
    schemas: Record<string, Record<string, unknown>>;
  };
  paths: Record<string, Partial<Record<MobileHttpMethod, MobileOpenApiOperation>>>;
}

const BEARER_SECURITY = [{ bearerAuth: [] }] as const;

function tenantSlugParam(): MobileOpenApiParameter {
  return {
    name: 'tenantSlug',
    in: 'path',
    required: true,
    description: 'Identificador público (slug) da instituição na URL `/t/{tenantSlug}`.',
    schema: { type: 'string', minLength: 1 },
  };
}

function eventQueryParam(required: boolean): MobileOpenApiParameter {
  return {
    name: 'evento',
    in: 'query',
    required,
    description: required
      ? 'UUID obrigatório do evento.'
      : 'UUID opcional para filtrar pelo evento.',
    schema: { type: 'string', format: 'uuid' },
  };
}

function pageQueryParam(): MobileOpenApiParameter {
  return {
    name: 'pagina',
    in: 'query',
    required: false,
    description: 'Número da página (>= 1).',
    schema: { type: 'integer', minimum: 1, default: 1 },
  };
}

function limitQueryParam(defaultLimit: number, maxLimit: number): MobileOpenApiParameter {
  return {
    name: 'limite',
    in: 'query',
    required: false,
    description: `Tamanho da página/lote (1 a ${maxLimit}).`,
    schema: { type: 'integer', minimum: 1, maximum: maxLimit, default: defaultLimit },
  };
}

function envelopeSuccessResponse(
  description: string,
  dataSchema: Record<string, unknown>,
): MobileOpenApiOperation['responses']['200'] {
  return {
    description,
    content: {
      'application/json': {
        schema: {
          type: 'object',
          required: ['ok', 'version', 'data'],
          properties: {
            ok: { type: 'boolean', enum: [true] },
            version: { type: 'string', enum: [MOBILE_API_VERSION] },
            data: dataSchema,
          },
        },
      },
    },
  };
}

function failureResponse(description: string): MobileOpenApiOperation['responses']['401'] {
  return {
    description,
    content: {
      'application/json': {
        schema: { $ref: '#/components/schemas/MobileApiFailureEnvelope' },
      },
    },
  };
}

function standardTenantErrors(options?: {
  withBadRequest?: boolean;
  withNotFound?: boolean;
  withConflict?: boolean;
}): MobileOpenApiOperation['responses'] {
  return {
    ...(options?.withBadRequest
      ? { '400': failureResponse('Parâmetro ou corpo da requisição inválido (`INVALID_INPUT`).') }
      : {}),
    '401': failureResponse('Token Bearer ausente, expirado ou inválido (`UNAUTHORIZED`).'),
    '403': failureResponse(
      'Instituição bloqueada, sem vínculo ativo ou permissão insuficiente (`FORBIDDEN`).',
    ),
    ...(options?.withNotFound
      ? { '404': failureResponse('Instituição, evento ou recurso não encontrado (`NOT_FOUND`).') }
      : {}),
    ...(options?.withConflict
      ? {
          '409': failureResponse(
            'Conflito operacional de credenciamento, crachá revogado ou janela fechada (`CONFLICT`).',
          ),
        }
      : {}),
  };
}

function buildComponentSchemas(): Record<string, Record<string, unknown>> {
  return {
    MobileApiError: {
      type: 'object',
      required: ['code', 'message'],
      properties: {
        code: {
          type: 'string',
          enum: [
            'UNAUTHORIZED',
            'FORBIDDEN',
            'NOT_FOUND',
            'INVALID_INPUT',
            'CONFLICT',
            'RATE_LIMITED',
            'APP_UPDATE_REQUIRED',
            'INTERNAL_ERROR',
          ],
        },
        message: { type: 'string' },
        details: { type: 'array', items: { type: 'string' } },
      },
    },
    MobileApiFailureEnvelope: {
      type: 'object',
      required: ['ok', 'version', 'error'],
      properties: {
        ok: { type: 'boolean', enum: [false] },
        version: { type: 'string', enum: [MOBILE_API_VERSION] },
        error: { $ref: '#/components/schemas/MobileApiError' },
      },
    },
    MobileTenantCapabilities: {
      type: 'object',
      required: ['canParticipate', 'canCheckin', 'isEventStaff'],
      properties: {
        canParticipate: { type: 'boolean' },
        canCheckin: { type: 'boolean' },
        isEventStaff: { type: 'boolean' },
      },
    },
    MobileBadgeBackConfig: {
      type: 'object',
      required: ['enabled', 'style', 'foilEffect'],
      properties: {
        enabled: { type: 'boolean' },
        style: { type: 'string', enum: ['THEME_GRADIENT', 'CUSTOM_ART', 'MINIMAL'] },
        foilEffect: { type: 'boolean' },
        backgroundImageUrl: { type: ['string', 'null'] },
        headline: { type: ['string', 'null'] },
        wifiNetwork: { type: ['string', 'null'] },
        wifiPassword: { type: ['string', 'null'] },
        infoNote: { type: ['string', 'null'] },
        sponsorLabel: { type: ['string', 'null'] },
        sponsorLogoUrl: { type: ['string', 'null'] },
      },
    },
    MobileSingleScanRequest: {
      type: 'object',
      required: ['eventId', 'code', 'contextKind'],
      properties: {
        eventId: { type: 'string', format: 'uuid' },
        code: { type: 'string', minLength: 1, maxLength: 128 },
        contextKind: { type: 'string', enum: ['EVENT', 'ACTIVITY'] },
        activityId: { type: ['string', 'null'], format: 'uuid' },
        mode: { type: 'string', enum: ['IN', 'OUT', 'TOGGLE'], default: 'TOGGLE' },
        readAt: { type: ['string', 'null'], format: 'date-time' },
        idempotencyKey: { type: ['string', 'null'], maxLength: 120 },
      },
    },
    MobileOfflineScanItem: {
      type: 'object',
      required: ['id', 'code', 'contextKind', 'readAt'],
      properties: {
        id: { type: 'string', minLength: 1, maxLength: 120 },
        code: { type: 'string', minLength: 1, maxLength: 128 },
        contextKind: { type: 'string', enum: ['EVENT', 'ACTIVITY'] },
        activityId: { type: ['string', 'null'], format: 'uuid' },
        mode: { type: 'string', enum: ['IN', 'OUT', 'TOGGLE'], default: 'IN' },
        readAt: { type: 'string', format: 'date-time' },
        idempotencyKey: { type: 'string', maxLength: 120 },
      },
    },
    MobileSyncBatchRequest: {
      type: 'object',
      required: ['eventId', 'scans'],
      properties: {
        eventId: { type: 'string', format: 'uuid' },
        scans: {
          type: 'array',
          minItems: 1,
          maxItems: MOBILE_SYNC_MAX_BATCH,
          items: { $ref: '#/components/schemas/MobileOfflineScanItem' },
        },
      },
    },
    MobileCloseSessionsRequest: {
      type: 'object',
      required: ['eventId'],
      properties: {
        eventId: { type: 'string', format: 'uuid' },
        activityId: { type: ['string', 'null'], format: 'uuid' },
      },
    },
  };
}

/**
 * Constrói o documento OpenAPI 3.1.0 completo para todas as rotas REST Mobile v1.
 */
export function buildMobileOpenApiSpec(options?: { serverUrl?: string }): MobileOpenApiDocument {
  const serverUrl = options?.serverUrl?.trim() || '/';

  return {
    openapi: '3.1.0',
    info: {
      title: 'Koveno Mobile API v1',
      version: '1.0.0',
      description:
        'API REST oficial para o aplicativo Flutter da Koveno (Participante e Credenciamento/Frequência). ' +
        'Autenticação stateless via Better Auth (`POST /api/auth/sign-in/email`), enviando o header ' +
        '`set-auth-token` obtido no login em `Authorization: Bearer <token>`.',
    },
    servers: [{ url: serverUrl, description: 'Servidor Koveno' }],
    tags: [
      {
        name: 'Autenticação',
        description: 'Identidade, instituições ativas e capacidades RBAC por papel.',
      },
      {
        name: 'Participante',
        description: 'Eventos, inscrições, agenda, crachá virtual 3D, certificados, recados e XP.',
      },
      {
        name: 'Credenciamento',
        description: 'Operação de portaria e atividades, coleta offline com `/sync` e encerramento.',
      },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'BetterAuthSessionToken',
          description:
            'Token opaco de sessão obtido no cabeçalho `set-auth-token` após login no Better Auth.',
        },
      },
      schemas: buildComponentSchemas(),
    },
    paths: {
      '/api/mobile/v1/erros': {
        post: {
          operationId: 'reportMobileError',
          tags: ['Autenticação'],
          summary: 'Recebe uma falha não tratada do app e a encaminha ao rastreador de erros.',
          description:
            'Pública (a tela que quebra pode ser a de login), com limite por IP e limpeza do texto. ' +
            'Responde 202 a qualquer corpo, aceito ou não. Todas as rotas aceitam o cabeçalho ' +
            '`X-Koveno-App-Build`; abaixo de `MOBILE_MIN_APP_BUILD` elas respondem 426 ' +
            '(`APP_UPDATE_REQUIRED`).',
          security: [],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['name', 'message'],
                  properties: {
                    name: { type: 'string', maxLength: 80 },
                    message: { type: 'string', maxLength: 2000 },
                    stack: { type: 'string', maxLength: 8000 },
                    route: { type: 'string', maxLength: 200 },
                    appVersion: { type: 'string', maxLength: 40 },
                  },
                },
              },
            },
          },
          responses: {
            '202': envelopeSuccessResponse('Recebido (aceito ou descartado).', {
              type: 'object',
              properties: { recebido: { type: 'boolean' } },
            }),
          },
        },
      },
      '/api/mobile/v1/me': {
        get: {
          operationId: 'getMobileMe',
          tags: ['Autenticação'],
          summary: 'Retorna usuário autenticado, instituições ativas e capacidades por papel.',
          security: BEARER_SECURITY,
          responses: {
            '200': envelopeSuccessResponse('Perfil e capacidades por instituição.', {
              type: 'object',
              required: ['user', 'sessionId', 'tenants'],
              properties: {
                user: { type: 'object' },
                sessionId: { type: 'string' },
                tenants: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      tenantId: { type: 'string', format: 'uuid' },
                      slug: { type: 'string' },
                      name: { type: 'string' },
                      roles: { type: 'array', items: { type: 'string' } },
                      capabilities: { $ref: '#/components/schemas/MobileTenantCapabilities' },
                    },
                  },
                },
              },
            }),
            ...standardTenantErrors(),
          },
        },
      },
      '/api/mobile/v1/aparelhos': {
        post: {
          operationId: 'registerMobileDevice',
          tags: ['Autenticação'],
          summary: 'Registra este aparelho para receber notificações.',
          description:
            'Idempotente: o app repete a chamada a cada abertura. O aparelho fica preso à sessão e sai com ela. ' +
            '`registrado: false` = notificações desligadas no servidor.',
          security: BEARER_SECURITY,
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['instalacao', 'plataforma'],
                  properties: {
                    instalacao: { type: 'string', minLength: 16, maxLength: 255 },
                    plataforma: { type: 'string', enum: ['android', 'ios'] },
                  },
                },
              },
            },
          },
          responses: {
            '200': envelopeSuccessResponse('Situação do registro.', {
              type: 'object',
              required: ['registrado'],
              properties: { registrado: { type: 'boolean' } },
            }),
            ...standardTenantErrors({ withBadRequest: true }),
          },
        },
        delete: {
          operationId: 'removeMobileDevice',
          tags: ['Autenticação'],
          summary: 'Para de mandar notificações a este aparelho.',
          security: BEARER_SECURITY,
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['instalacao'],
                  properties: { instalacao: { type: 'string', minLength: 16, maxLength: 255 } },
                },
              },
            },
          },
          responses: {
            '200': envelopeSuccessResponse('Se havia um registro para remover.', {
              type: 'object',
              required: ['removido'],
              properties: { removido: { type: 'boolean' } },
            }),
            ...standardTenantErrors({ withBadRequest: true }),
          },
        },
      },
      '/api/mobile/v1/t/{tenantSlug}/eventos': {
        get: {
          operationId: 'listParticipantEvents',
          tags: ['Participante'],
          summary: 'Lista eventos públicos da instituição, os não encerrados primeiro, marcando em quais o usuário está inscrito.',
          security: BEARER_SECURITY,
          parameters: [tenantSlugParam(), pageQueryParam(), limitQueryParam(20, 50)],
          responses: {
            '200': envelopeSuccessResponse('Página de eventos e IDs inscritos.', {
              type: 'object',
              required: ['events', 'pagination', 'registeredEventIds'],
              properties: {
                events: { type: 'array', items: { type: 'object' } },
                pagination: { type: 'object' },
                registeredEventIds: { type: 'array', items: { type: 'string', format: 'uuid' } },
              },
            }),
            ...standardTenantErrors({ withNotFound: true }),
          },
        },
      },
      '/api/mobile/v1/t/{tenantSlug}/eventos/{eventId}/atividades': {
        get: {
          operationId: 'listEventActivitiesForMobile',
          tags: ['Participante'],
          summary: 'Lista atividades públicas do evento com status de inscrição e favorito.',
          security: BEARER_SECURITY,
          parameters: [
            tenantSlugParam(),
            {
              name: 'eventId',
              in: 'path',
              required: true,
              description: 'UUID do evento.',
              schema: { type: 'string', format: 'uuid' },
            },
          ],
          responses: {
            '200': envelopeSuccessResponse('Programação pública do evento.', {
              type: 'object',
              required: ['eventId', 'eventSlug', 'eventTitle', 'timezone', 'activities'],
              properties: {
                eventId: { type: 'string', format: 'uuid' },
                eventSlug: { type: 'string' },
                eventTitle: { type: 'string' },
                timezone: { type: 'string' },
                activities: { type: 'array', items: { type: 'object' } },
              },
            }),
            ...standardTenantErrors({ withBadRequest: true, withNotFound: true }),
          },
        },
      },
      '/api/mobile/v1/t/{tenantSlug}/minhas-inscricoes': {
        get: {
          operationId: 'listParticipantRegistrations',
          tags: ['Participante'],
          summary: 'Lista as próprias inscrições do participante (com filtro opcional por evento).',
          security: BEARER_SECURITY,
          parameters: [tenantSlugParam(), eventQueryParam(false)],
          responses: {
            '200': envelopeSuccessResponse('Lista de inscrições.', {
              type: 'object',
              required: ['registrations', 'total'],
              properties: {
                registrations: { type: 'array', items: { type: 'object' } },
                total: { type: 'integer' },
              },
            }),
            ...standardTenantErrors({ withBadRequest: true, withNotFound: true }),
          },
        },
      },
      '/api/mobile/v1/t/{tenantSlug}/minha-agenda': {
        get: {
          operationId: 'getParticipantAgenda',
          tags: ['Participante'],
          summary: 'Retorna a grade pessoal (inscrições + favoritos + choques) sem URLs brutas.',
          security: BEARER_SECURITY,
          parameters: [tenantSlugParam(), eventQueryParam(true)],
          responses: {
            '200': envelopeSuccessResponse('Grade pessoal do evento.', {
              type: 'object',
              required: ['eventId', 'eventSlug', 'eventTitle', 'timezone', 'entries', 'clashes', 'counts'],
              properties: {
                eventId: { type: 'string', format: 'uuid' },
                eventSlug: { type: 'string' },
                eventTitle: { type: 'string' },
                timezone: { type: 'string' },
                entries: { type: 'array', items: { type: 'object' } },
                clashes: { type: 'array', items: { type: 'object' } },
                counts: { type: 'object' },
              },
            }),
            ...standardTenantErrors({ withBadRequest: true, withNotFound: true }),
          },
        },
      },
      '/api/mobile/v1/t/{tenantSlug}/minha-agenda/favoritos/{activityId}': {
        post: {
          operationId: 'favoriteAgendaActivity',
          tags: ['Participante'],
          summary: 'Marca uma atividade como favorita na agenda pessoal (idempotente).',
          security: BEARER_SECURITY,
          parameters: [
            tenantSlugParam(),
            {
              name: 'activityId',
              in: 'path',
              required: true,
              description: 'UUID da atividade a favoritar.',
              schema: { type: 'string', format: 'uuid' },
            },
          ],
          responses: {
            '200': envelopeSuccessResponse('Favorito salvo.', {
              type: 'object',
              required: ['activityId', 'favorited', 'created'],
              properties: {
                activityId: { type: 'string', format: 'uuid' },
                favorited: { type: 'boolean' },
                created: { type: 'boolean' },
              },
            }),
            ...standardTenantErrors({ withBadRequest: true, withNotFound: true }),
          },
        },
        delete: {
          operationId: 'unfavoriteAgendaActivity',
          tags: ['Participante'],
          summary: 'Remove uma atividade dos favoritos da agenda pessoal (idempotente).',
          security: BEARER_SECURITY,
          parameters: [
            tenantSlugParam(),
            {
              name: 'activityId',
              in: 'path',
              required: true,
              description: 'UUID da atividade a desfavoritar.',
              schema: { type: 'string', format: 'uuid' },
            },
          ],
          responses: {
            '200': envelopeSuccessResponse('Favorito removido.', {
              type: 'object',
              required: ['activityId', 'favorited', 'removed'],
              properties: {
                activityId: { type: 'string', format: 'uuid' },
                favorited: { type: 'boolean' },
                removed: { type: 'boolean' },
              },
            }),
            ...standardTenantErrors({ withBadRequest: true, withNotFound: true }),
          },
        },
      },
      '/api/mobile/v1/t/{tenantSlug}/meu-cracha': {
        get: {
          operationId: 'getParticipantCredential',
          tags: ['Participante'],
          summary: 'Retorna ou emite de forma idempotente o crachá virtual (frente QR + verso).',
          security: BEARER_SECURITY,
          parameters: [tenantSlugParam(), eventQueryParam(true)],
          responses: {
            '200': envelopeSuccessResponse('Dados do crachá virtual e verso personalizável.', {
              type: 'object',
              required: ['credential'],
              properties: {
                credential: {
                  type: 'object',
                  properties: {
                    code: { type: 'string' },
                    qrPayload: { type: 'string' },
                    badgeBack: { $ref: '#/components/schemas/MobileBadgeBackConfig' },
                  },
                },
              },
            }),
            ...standardTenantErrors({ withBadRequest: true, withNotFound: true }),
          },
        },
      },
      '/api/mobile/v1/t/{tenantSlug}/certificados': {
        get: {
          operationId: 'listParticipantCertificates',
          tags: ['Participante'],
          summary: 'Lista certificados do participante autenticado com caminho para download do PDF.',
          security: BEARER_SECURITY,
          parameters: [tenantSlugParam(), eventQueryParam(false), limitQueryParam(50, 100)],
          responses: {
            '200': envelopeSuccessResponse('Lista de certificados.', {
              type: 'object',
              required: ['certificates', 'total'],
              properties: {
                certificates: { type: 'array', items: { type: 'object' } },
                total: { type: 'integer' },
              },
            }),
            ...standardTenantErrors({ withBadRequest: true, withNotFound: true }),
          },
        },
      },
      '/api/mobile/v1/t/{tenantSlug}/minhas-mensagens': {
        get: {
          operationId: 'listParticipantMessages',
          tags: ['Participante'],
          summary: 'Lista recados da caixa de entrada pessoal do participante e contagem não lida.',
          security: BEARER_SECURITY,
          parameters: [tenantSlugParam(), limitQueryParam(50, 100)],
          responses: {
            '200': envelopeSuccessResponse('Caixa de entrada do participante.', {
              type: 'object',
              required: ['entries', 'unread'],
              properties: {
                entries: { type: 'array', items: { type: 'object' } },
                unread: { type: 'integer' },
              },
            }),
            ...standardTenantErrors({ withNotFound: true }),
          },
        },
      },
      '/api/mobile/v1/t/{tenantSlug}/minhas-mensagens/{messageId}/ler': {
        post: {
          operationId: 'markParticipantMessageRead',
          tags: ['Participante'],
          summary: 'Marca um recado da própria caixa de entrada como lido.',
          security: BEARER_SECURITY,
          parameters: [
            tenantSlugParam(),
            {
              name: 'messageId',
              in: 'path',
              required: true,
              description: 'UUID da mensagem a marcar como lida.',
              schema: { type: 'string', format: 'uuid' },
            },
          ],
          responses: {
            '200': envelopeSuccessResponse('Confirmação de leitura.', {
              type: 'object',
              required: ['messageId', 'marked'],
              properties: {
                messageId: { type: 'string', format: 'uuid' },
                marked: { type: 'boolean' },
              },
            }),
            ...standardTenantErrors({ withBadRequest: true, withNotFound: true }),
          },
        },
      },
      '/api/mobile/v1/t/{tenantSlug}/gamificacao': {
        get: {
          operationId: 'getParticipantGamification',
          tags: ['Participante'],
          summary: 'Retorna perfil de XP, posição no ranking, missões e álbum de cartas.',
          security: BEARER_SECURITY,
          parameters: [tenantSlugParam()],
          responses: {
            '200': envelopeSuccessResponse('Perfil de XP, missões e álbum.', {
              type: 'object',
              required: ['profile', 'missions'],
              properties: {
                profile: { type: 'object' },
                missions: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      event: {
                        type: ['object', 'null'],
                        description:
                          'Evento da missão, para agrupar a lista. Nulo na missão da instituição e na de evento em rascunho. `over` = evento encerrado ou cancelado.',
                        required: ['id', 'title', 'startsAt', 'endsAt', 'over'],
                        properties: {
                          id: { type: 'string', format: 'uuid' },
                          title: { type: 'string' },
                          startsAt: { type: 'string', format: 'date-time' },
                          endsAt: { type: 'string', format: 'date-time' },
                          over: { type: 'boolean' },
                        },
                      },
                    },
                  },
                },
                album: { type: ['object', 'null'] },
              },
            }),
            ...standardTenantErrors({ withNotFound: true }),
          },
        },
      },
      '/api/mobile/v1/t/{tenantSlug}/gamificacao/missoes/{taskDefinitionId}/resgatar': {
        post: {
          operationId: 'claimParticipantMission',
          tags: ['Participante'],
          summary: 'Resgata recompensa (XP e carta) de uma missão concluída.',
          security: BEARER_SECURITY,
          parameters: [
            tenantSlugParam(),
            {
              name: 'taskDefinitionId',
              in: 'path',
              required: true,
              description: 'UUID da definição da missão.',
              schema: { type: 'string', format: 'uuid' },
            },
          ],
          responses: {
            '200': envelopeSuccessResponse('Recompensa resgatada.', {
              type: 'object',
              required: ['taskDefinitionId', 'taskName', 'xpAwarded', 'alreadyClaimed', 'cards'],
              properties: {
                taskDefinitionId: { type: 'string', format: 'uuid' },
                taskName: { type: 'string' },
                xpAwarded: { type: 'integer' },
                alreadyClaimed: { type: 'boolean' },
                cards: { type: 'array', items: { type: 'object' } },
              },
            }),
            ...standardTenantErrors({
              withBadRequest: true,
              withNotFound: true,
              withConflict: true,
            }),
          },
        },
      },
      '/api/mobile/v1/t/{tenantSlug}/gamificacao/cartas/revelar': {
        post: {
          operationId: 'revealParticipantCards',
          tags: ['Participante'],
          summary:
            'Registra que a pessoa viu a revelação das cartas novas (Cartas · Fase 3). Sem `templateIds`, revela todas.',
          security: BEARER_SECURITY,
          parameters: [tenantSlugParam()],
          requestBody: {
            required: false,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    templateIds: { type: 'array', maxItems: 200, items: { type: 'string', format: 'uuid' } },
                  },
                },
              },
            },
          },
          responses: {
            '200': envelopeSuccessResponse('Cartas marcadas como vistas.', {
              type: 'object',
              required: ['revealed'],
              properties: { revealed: { type: 'integer', minimum: 0 } },
            }),
            ...standardTenantErrors({ withBadRequest: true }),
          },
        },
      },
      '/api/mobile/v1/t/{tenantSlug}/gamificacao/cartas/{userCardId}/destacar': {
        post: {
          operationId: 'pinParticipantCard',
          tags: ['Participante'],
          summary: 'Fixa ou remove destaque de uma carta do álbum (máximo 3).',
          security: BEARER_SECURITY,
          parameters: [
            tenantSlugParam(),
            {
              name: 'userCardId',
              in: 'path',
              required: true,
              description: 'UUID do registro da carta no álbum do participante.',
              schema: { type: 'string', format: 'uuid' },
            },
          ],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['pinned'],
                  properties: { pinned: { type: 'boolean' } },
                },
              },
            },
          },
          responses: {
            '200': envelopeSuccessResponse('Destaque atualizado.', {
              type: 'object',
              required: ['userCardId', 'pinned', 'pinnedCount'],
              properties: {
                userCardId: { type: 'string', format: 'uuid' },
                pinned: { type: 'boolean' },
                pinnedCount: { type: 'integer' },
              },
            }),
            ...standardTenantErrors({
              withBadRequest: true,
              withNotFound: true,
              withConflict: true,
            }),
          },
        },
      },
      '/api/mobile/v1/t/{tenantSlug}/gamificacao/cartas/{userCardId}/trocar': {
        post: {
          operationId: 'tradeDuplicateCards',
          tags: ['Participante'],
          summary: 'Troca 3 cópias repetidas por XP ou pela variante holográfica (foil).',
          security: BEARER_SECURITY,
          parameters: [
            tenantSlugParam(),
            {
              name: 'userCardId',
              in: 'path',
              required: true,
              description: 'UUID da carta comum no álbum do participante.',
              schema: { type: 'string', format: 'uuid' },
            },
          ],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['mode'],
                  properties: { mode: { type: 'string', enum: ['XP', 'FOIL'] } },
                },
              },
            },
          },
          responses: {
            '200': envelopeSuccessResponse('Troca concluída.', {
              type: 'object',
              required: [
                'userCardId',
                'mode',
                'xp',
                'levelBefore',
                'levelAfter',
                'quantityAfter',
                'message',
              ],
              properties: {
                userCardId: { type: 'string', format: 'uuid' },
                mode: { type: 'string', enum: ['XP', 'FOIL'] },
                xp: { type: 'integer' },
                levelBefore: { type: 'integer' },
                levelAfter: { type: 'integer' },
                quantityAfter: { type: 'integer' },
                message: { type: 'string' },
              },
            }),
            ...standardTenantErrors({
              withBadRequest: true,
              withNotFound: true,
              withConflict: true,
            }),
          },
        },
      },
      '/api/mobile/v1/t/{tenantSlug}/gamificacao/cartas/{userCardId}/compartilhar': {
        post: {
          operationId: 'shareParticipantCard',
          tags: ['Participante'],
          summary: 'Gera ou reutiliza o link público de compartilhamento da carta.',
          security: BEARER_SECURITY,
          parameters: [
            tenantSlugParam(),
            {
              name: 'userCardId',
              in: 'path',
              required: true,
              description: 'UUID do registro da carta no álbum do participante.',
              schema: { type: 'string', format: 'uuid' },
            },
          ],
          responses: {
            '200': envelopeSuccessResponse('Link público da carta.', {
              type: 'object',
              required: ['userCardId', 'url', 'status'],
              properties: {
                userCardId: { type: 'string', format: 'uuid' },
                url: { type: 'string', nullable: true },
                status: { type: 'string' },
              },
            }),
            ...standardTenantErrors({
              withBadRequest: true,
              withNotFound: true,
            }),
          },
        },
      },
      '/api/mobile/v1/t/{tenantSlug}/credenciamento/eventos': {
        get: {
          operationId: 'listCheckinEvents',
          tags: ['Credenciamento'],
          summary: 'Lista eventos em que o operador autenticado possui permissão de credenciamento.',
          security: BEARER_SECURITY,
          parameters: [tenantSlugParam(), limitQueryParam(30, 100)],
          responses: {
            '200': envelopeSuccessResponse('Eventos elegíveis para credenciamento.', {
              type: 'object',
              required: ['events', 'total'],
              properties: {
                events: { type: 'array', items: { type: 'object' } },
                total: { type: 'integer' },
              },
            }),
            ...standardTenantErrors({ withNotFound: true }),
          },
        },
      },
      '/api/mobile/v1/t/{tenantSlug}/credenciamento/buscar': {
        get: {
          operationId: 'searchCheckinRoster',
          tags: ['Credenciamento'],
          summary: 'Busca participantes do evento por nome, e-mail ou código de crachá.',
          security: BEARER_SECURITY,
          parameters: [
            tenantSlugParam(),
            eventQueryParam(true),
            {
              name: 'q',
              in: 'query',
              required: true,
              description: 'Termo de busca (mínimo 2 caracteres).',
              schema: { type: 'string', minLength: 2, maxLength: 100 },
            },
            limitQueryParam(20, 50),
          ],
          responses: {
            '200': envelopeSuccessResponse('Participantes encontrados.', {
              type: 'object',
              required: ['eventId', 'query', 'total', 'entries'],
              properties: {
                eventId: { type: 'string', format: 'uuid' },
                query: { type: 'string' },
                total: { type: 'integer' },
                entries: { type: 'array', items: { type: 'object' } },
              },
            }),
            ...standardTenantErrors({ withBadRequest: true, withNotFound: true }),
          },
        },
      },
      '/api/mobile/v1/t/{tenantSlug}/credenciamento/lista-offline': {
        get: {
          operationId: 'listOfflineCheckinRoster',
          tags: ['Credenciamento'],
          summary: 'Snapshot paginado e minimizado de inscritos para busca e validação offline.',
          security: BEARER_SECURITY,
          parameters: [
            tenantSlugParam(),
            eventQueryParam(true),
            {
              name: 'cursor',
              in: 'query',
              required: false,
              description: 'Cursor de paginação (último userId retornado).',
              schema: { type: 'string' },
            },
            limitQueryParam(1000, 2000),
          ],
          responses: {
            '200': envelopeSuccessResponse('Snapshot offline de inscritos.', {
              type: 'object',
              required: ['eventId', 'generatedAt', 'expiresAt', 'nextCursor', 'items'],
              properties: {
                eventId: { type: 'string', format: 'uuid' },
                generatedAt: { type: 'string', format: 'date-time' },
                expiresAt: { type: 'string', format: 'date-time' },
                nextCursor: { type: 'string', nullable: true },
                items: { type: 'array', items: { type: 'object' } },
              },
            }),
            ...standardTenantErrors({ withBadRequest: true, withNotFound: true }),
          },
        },
      },
      '/api/mobile/v1/t/{tenantSlug}/credenciamento/contexto': {
        get: {
          operationId: 'getCheckinContext',
          tags: ['Credenciamento'],
          summary: 'Carrega evento, totais ao vivo e atividades elegíveis para o coletor mobile.',
          security: BEARER_SECURITY,
          parameters: [tenantSlugParam(), eventQueryParam(true)],
          responses: {
            '200': envelopeSuccessResponse('Contexto de credenciamento do evento.', {
              type: 'object',
              required: ['event', 'summary', 'activities'],
              properties: {
                event: { type: 'object' },
                summary: { type: 'object' },
                activities: { type: 'array', items: { type: 'object' } },
              },
            }),
            ...standardTenantErrors({ withBadRequest: true, withNotFound: true }),
          },
        },
      },
      '/api/mobile/v1/t/{tenantSlug}/credenciamento/ler': {
        post: {
          operationId: 'recordSingleCheckinScan',
          tags: ['Credenciamento'],
          summary: 'Registra uma leitura pontual de QR Code na Portaria ou em uma Atividade.',
          security: BEARER_SECURITY,
          parameters: [tenantSlugParam()],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/MobileSingleScanRequest' },
              },
            },
          },
          responses: {
            '200': envelopeSuccessResponse('Resultado do registro de presença.', {
              type: 'object',
              required: ['action', 'attendanceId', 'minutes', 'warnings', 'rewarded', 'target'],
              properties: {
                action: {
                  type: 'string',
                  enum: ['CHECKED_IN', 'CHECKED_OUT', 'ALREADY_INSIDE', 'NOT_INSIDE'],
                },
                attendanceId: { type: ['string', 'null'] },
                minutes: { type: ['integer', 'null'] },
                warnings: { type: 'array', items: { type: 'string' } },
                rewarded: { type: 'boolean' },
                target: { type: 'object' },
              },
            }),
            ...standardTenantErrors({
              withBadRequest: true,
              withNotFound: true,
              withConflict: true,
            }),
          },
        },
      },
      '/api/mobile/v1/t/{tenantSlug}/credenciamento/sync': {
        post: {
          operationId: 'syncOfflineCheckinBatch',
          tags: ['Credenciamento'],
          summary: 'Sincroniza lote offline (até 200 leituras) ordenado cronologicamente e idempotente.',
          security: BEARER_SECURITY,
          parameters: [tenantSlugParam()],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/MobileSyncBatchRequest' },
              },
            },
          },
          responses: {
            '200': envelopeSuccessResponse('Resumo do processamento item a item.', {
              type: 'object',
              required: ['eventId', 'total', 'succeeded', 'failed', 'results'],
              properties: {
                eventId: { type: 'string', format: 'uuid' },
                total: { type: 'integer' },
                succeeded: { type: 'integer' },
                failed: { type: 'integer' },
                results: { type: 'array', items: { type: 'object' } },
              },
            }),
            ...standardTenantErrors({ withBadRequest: true, withNotFound: true }),
          },
        },
      },
      '/api/mobile/v1/t/{tenantSlug}/credenciamento/fechar-sessoes': {
        post: {
          operationId: 'closeOpenCheckinSessions',
          tags: ['Credenciamento'],
          summary: 'Fecha sessões de presença abertas de uma atividade ou da portaria.',
          security: BEARER_SECURITY,
          parameters: [tenantSlugParam()],
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/MobileCloseSessionsRequest' },
              },
            },
          },
          responses: {
            '200': envelopeSuccessResponse('Resumo das sessões encerradas.', {
              type: 'object',
              required: ['eventId', 'activityId', 'closed', 'minutes'],
              properties: {
                eventId: { type: 'string', format: 'uuid' },
                activityId: { type: ['string', 'null'], format: 'uuid' },
                closed: { type: 'integer' },
                minutes: { type: 'integer' },
              },
            }),
            ...standardTenantErrors({ withBadRequest: true, withNotFound: true }),
          },
        },
      },
    },
  };
}

/**
 * Extrai a lista ordenada de chaves `"METHOD /path"` declaradas no OpenAPI v1,
 * usada pela catraca bidirecional Spec × Disco em `f167`.
 */
export function listMobileOpenApiOperationKeys(spec: MobileOpenApiDocument): string[] {
  const keys: string[] = [];
  for (const [pathKey, methods] of Object.entries(spec.paths)) {
    for (const method of Object.keys(methods)) {
      keys.push(`${method.toUpperCase()} ${pathKey}`);
    }
  }
  return keys.sort();
}
