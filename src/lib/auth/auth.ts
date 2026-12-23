/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  Configuração do Better Auth
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  DECISÕES
 *  ─────────────────────────────────────────────────────────────────────────────
 *
 *  • **Adapter Prisma com driver adapter.** No Prisma 7 a conexão é injetada via
 *    `@prisma/adapter-pg`; o Better Auth recebe o `PrismaClient` já configurado.
 *
 *  • **Sessão NÃO guarda o tenant ativo.** O Better Auth só conhece `user` e
 *    `session`. O "contexto ativo" é um conceito da nossa camada de aplicação
 *    (`ActiveTenantContext`), persistido por cookie assinado e validado a cada
 *    requisição. Motivo: o tenant ativo precisa ser revalidado contra os
 *    vínculos do usuário a cada request — confiar em um valor gravado no banco
 *    abriria uma janela em que um usuário removido continuaria com contexto.
 *    Trocar de contexto também passa a ser O(1), sem escrita no banco.
 *
 *  • **E-mail + senha habilitados.** O hash é delegado ao Better Auth (scrypt).
 *    Provedores sociais (Google, ORCID, GitHub) entram como plugins depois, sem
 *    mudança estrutural — a tabela `account` já os suporta.
 *
 *  • **`trustedOrigins` restrito.** O domínio raiz e seus subdomínios, para que
 *    um tenant não sirva uma página que consiga emitir requisições autenticadas
 *    em nome de outro.
 * ═══════════════════════════════════════════════════════════════════════════════
 */
import { betterAuth } from 'better-auth';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { nextCookies } from 'better-auth/next-js';
import { bearer, twoFactor } from 'better-auth/plugins';
import { isLocalDeployment } from '@/domain/platform/boot-security-rules';
import {
  BREACHED_PASSWORD_CODE,
  BREACHED_PASSWORD_MESSAGE,
} from '@/domain/identity/password-breach-rules';
import { isAuthLimitEnabled } from '@/domain/identity/auth-limit-rules';
import { adminPrisma } from '@/lib/db/admin-client';
import { errorMessage } from '@/lib/db/prisma-errors';
import { isPasswordBreached } from '@/lib/auth/password-breach';
import { createRedisRateLimitStorage } from '@/lib/auth/rate-limit-storage';
import {
  RESET_TOKEN_MINUTES,
  VERIFICATION_TOKEN_HOURS,
  sendAccountEmail,
} from '@/lib/communication/account-mail';
import { readRequestMeta } from '@/lib/http/request-meta';
import { logger } from '@/lib/observability/logger';

/**
 * O endereço que a biblioteca está confirmando é um NOVO e-mail? (FASE 47)
 *
 * ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE A RESPOSTA VEM DO BANCO, E NÃO DO CAMINHO DA REQUISIÇÃO
 * ─────────────────────────────────────────────────────────────────────────────
 *  O gancho `sendVerificationEmail` atende três situações com o MESMO token: o
 *  cadastro, o reenvio do próprio painel e a CONFIRMAÇÃO DE TROCA DE E-MAIL. O
 *  caminho da requisição não distingue todas — a confirmação de uma troca para quem
 *  já tinha o endereço verificado chega por `/verify-email`, igual ao reenvio.
 *
 *  O dado distingue: no cadastro, o `user.email` que o gancho recebe é o que está
 *  gravado; numa troca, ele é o endereço NOVO, que ainda não vale. É uma leitura por
 *  e-mail de verificação, e vale a mensagem certa.
 */
async function isEmailChange(userId: string, addressedEmail: string): Promise<boolean> {
  try {
    const stored = await adminPrisma.user.findUnique({
      where: { id: userId },
      select: { email: true },
    });

    if (!stored) return false;
    return stored.email.toLowerCase() !== addressedEmail.toLowerCase();
  } catch (error) {
    // Falha de leitura não pode impedir a confirmação: cai no texto de sempre.
    logger.error(`[auth] falha ao conferir troca de e-mail: ${errorMessage(error)}`);
    return false;
  }
}

const rootDomain = process.env.ROOT_DOMAIN ?? 'lvh.me';
const appUrl = process.env.APP_URL ?? 'http://localhost:3000';

/** Origens confiáveis: a URL da app, o domínio raiz e qualquer subdomínio dele. */
function buildTrustedOrigins(): string[] {
  const origins = new Set<string>([appUrl, `http://${rootDomain}`, `https://${rootDomain}`]);

  const protocol = appUrl.startsWith('https') ? 'https' : 'http';
  origins.add(`${protocol}://*.${rootDomain}`);

  // Em desenvolvimento aceitamos localhost em qualquer porta.
  if (process.env.NODE_ENV !== 'production') {
    origins.add('http://localhost:3000');
    origins.add('http://127.0.0.1:3000');
    origins.add('http://localhost:3001');
  }

  // O emulador Android enxerga o host em 10.0.2.2. O app manda o `Origin` da própria
  // API ao confirmar o 2FA (o Better Auth exige origem quando há cookie na requisição).
  // O container local roda com NODE_ENV=production, então a condição é a mesma que
  // libera a configuração de desenvolvimento no boot: declaração explícita E todos os
  // endereços locais. Em produção de verdade, nenhuma das duas vale.
  if (
    process.env.NODE_ENV !== 'production' ||
    (process.env.ALLOW_INSECURE_LOCAL === 'true' && isLocalDeployment(process.env))
  ) {
    origins.add('http://10.0.2.2:3000');
  }

  return [...origins];
}

/** Onde nasce uma senha nova. `set-password` só existe no servidor e é conferida na action. */
const NEW_PASSWORD_PATHS: Readonly<Record<string, 'password' | 'newPassword'>> = {
  '/sign-up/email': 'password',
  '/change-password': 'newPassword',
  '/reset-password': 'newPassword',
};

/** Cabeçalho interno com o IP atestado; a rota `/api/auth` o reescreve (FASE 169). */
export const CLIENT_IP_HEADER = 'x-ef-client-ip';

export const auth = betterAuth({
  appName: 'Koveno',
  baseURL: appUrl,
  secret: process.env.BETTER_AUTH_SECRET,

  database: prismaAdapter(adminPrisma, {
    provider: 'postgresql',
  }),

  emailAndPassword: {
    enabled: true,
    // Mínimo alinhado à política de senha documentada. O Better Auth faz o hash
    // com scrypt e nunca armazena a senha em claro.
    minPasswordLength: 10,
    maxPasswordLength: 128,
    autoSignIn: true,
    /**
     * ─────────────────────────────────────────────────────────────────────────────
     *  `requireEmailVerification: false` — DECISÃO CONSCIENTE (FASE 15)
     * ─────────────────────────────────────────────────────────────────────────────
     *  A verificação de e-mail existe, é enviada e confirma o endereço de verdade
     *  (ver `emailVerification` abaixo). O que ela NÃO faz é bloquear o login.
     *
     *  Ligar o bloqueio hoje trancaria fora TODA conta já existente — inclusive as 16
     *  contas de teste e qualquer usuário cadastrado antes desta fase —, porque
     *  `emailVerified` nasce falso e ninguém foi convidado a confirmar. Um fluxo de
     *  bloqueio exige aviso prévio, prazo e caminho de recuperação: é mudança de
     *  produto, não consequência de ligar um provedor de e-mail.
     *
     *  O que a plataforma faz agora: envia a confirmação no cadastro, mostra o aviso
     *  para quem não confirmou e permite reenviar. O endereço confirmado passa a ser
     *  um sinal de confiança para o convite de equipe que se apoia nele (dívida E30).
     */
    requireEmailVerification: false,
    resetPasswordTokenExpiresIn: RESET_TOKEN_MINUTES * 60,
    /**
     * ─────────────────────────────────────────────────────────────────────────────
     *  A REDEFINIÇÃO ENCERRA AS SESSÕES ABERTAS (FASE 47)
     * ─────────────────────────────────────────────────────────────────────────────
     *  Quem redefine a senha muitas vezes o faz justamente porque desconfia dela —
     *  ou porque perdeu o acesso. Deixar as sessões antigas vivas manteria dentro
     *  exatamente quem se queria tirar, e a pessoa não teria como saber. Encerrar é
     *  a resposta segura, e a tela diz que aconteceu.
     */
    revokeSessionsOnPasswordReset: true,
    /**
     * Redefinição de senha (D1). O fluxo já existia na biblioteca e não tinha como
     * avisar ninguém: o pedido era aceito, o token criado e a pessoa nunca sabia.
     * Agora sai pelo mesmo outbox das demais mensagens.
     */
    sendResetPassword: async ({ user, url }) => {
      await sendAccountEmail({
        template: 'PASSWORD_RESET',
        user: { id: user.id, email: user.email, name: user.name },
        url,
      });
    },
  },

  /**
   * ─────────────────────────────────────────────────────────────────────────────
   *  VERIFICAÇÃO DE E-MAIL (A5)
   *  ─────────────────────────────────────────────────────────────────────────────
   *  `sendOnSignUp: true` faz o cadastro já disparar a confirmação — sem isso, a
   *  pessoa só descobriria o recurso se procurasse por ele. O token vale 24 h (o
   *  padrão da biblioteca é 1 h, curto demais para um e-mail que chega no meio de
   *  uma aula).
   *
   *  O envio NÃO pode derrubar o cadastro: `sendAccountEmail` engole qualquer falha
   *  (a conta existe, o e-mail é consequência dela).
   */
  emailVerification: {
    sendOnSignUp: true,
    expiresIn: VERIFICATION_TOKEN_HOURS * 60 * 60,
    /**
     * ─────────────────────────────────────────────────────────────────────────────
     *  O MESMO GANCHO SERVE A DOIS FATOS DIFERENTES (FASE 47)
     * ─────────────────────────────────────────────────────────────────────────────
     *  Quando a pessoa troca de e-mail, a biblioteca usa ESTE gancho para confirmar
     *  o endereço NOVO (o token carrega a troca e ela só se aplica no clique). São
     *  dois fatos com o mesmo token e o mesmo endereço de destino, e a mensagem certa
     *  é diferente: "complete a conta" não é o que aconteceu.
     *
     *  `isEmailChange` decide pelo BANCO (o `user.email` gravado difere do endereço
     *  que o gancho recebe), e não pelo caminho da requisição: a confirmação pode
     *  chegar por três rotas diferentes, e o dado é o mesmo nas três.
     */
    sendVerificationEmail: async ({ user, url }) => {
      const trocaDeEmail = await isEmailChange(user.id, user.email);

      await sendAccountEmail({
        template: trocaDeEmail ? 'EMAIL_CHANGE' : 'EMAIL_VERIFICATION',
        user: { id: user.id, email: user.email, name: user.name },
        url,
      });
    },
  },

  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 dias
    updateAge: 60 * 60 * 24, // renova a validade 1x por dia
    cookieCache: {
      enabled: true,
      // Cacheia a sessão no cookie por 5 min para evitar um SELECT por request.
      // `getSession` continua sendo a fonte da verdade quando precisamos dela.
      maxAge: 60 * 5,
    },
  },

  /**
   * ─────────────────────────────────────────────────────────────────────────────
   *  RATE LIMITING
   *  ─────────────────────────────────────────────────────────────────────────────
   *  O limitador padrão do Better Auth é EM MEMÓRIA e por processo: com várias
   *  instâncias da aplicação, cada uma tem seu próprio contador, então ele não
   *  protege nada de verdade em produção.
   *
   *  Pior: em desenvolvimento e nos testes E2E ele atrapalha. O limite padrão
   *  derruba o cadastro após poucas tentativas do MESMO IP (todos os testes vêm
   *  de 127.0.0.1), e a resposta 429 deixa o formulário preso em "Processando…"
   *  — um modo de falha confuso e que consome tempo de depuração.
   *
   *  Decisão: desabilitado fora de produção. Em produção o limitador vem do Redis
   *  (já na stack), com chave por IP + rota, para valer ENTRE instâncias — ver
   *  `src/lib/auth/rate-limit-storage.ts`, que conta e decide em uma operação
   *  atômica (é o contrato do Better Auth 1.7: `consume(key, { window, max })`).
   *
   *  `RATE_LIMIT_ENABLED=false` permite desligar também em produção — usado
   *  pelos testes E2E, que rodam contra o container de produção e disparam
   *  dezenas de cadastros do mesmo IP (127.0.0.1).
   * ─────────────────────────────────────────────────────────────────────────────
   */
  rateLimit: {
    enabled: isAuthLimitEnabled(process.env),
    window: 60,
    max: 100,
    customStorage: createRedisRateLimitStorage(),
    /**
     * Regras por rota: autenticação é o alvo natural de força bruta, e o padrão de
     * 100/minuto é generoso para adivinhar senha. Os números valem por IP.
     */
    customRules: {
      '/sign-in/email': { window: 60, max: 10 },
      '/sign-up/email': { window: 60, max: 5 },
      '/request-password-reset': { window: 300, max: 3 },
      /**
       * A FASE 47 abriu as rotas do segundo fator e as de troca de credencial. As
       * do código merecem limite PRÓPRIO e mais apertado: um TOTP tem seis dígitos
       * (um milhão de combinações) e, sem limite por IP, tentar em sequência é
       * viável. O plugin também conta falhas e bloqueia a linha (`lockedUntil`), mas
       * isso protege a CONTA, não a instância.
       */
      '/two-factor/verify-totp': { window: 300, max: 10 },
      '/two-factor/verify-backup-code': { window: 300, max: 10 },
      '/reset-password': { window: 300, max: 5 },
      '/change-password': { window: 300, max: 5 },
      '/change-email': { window: 300, max: 3 },
    },
  },

  user: {
    /**
     * ─────────────────────────────────────────────────────────────────────────────
     *  TROCA DE E-MAIL: CONFIRMAÇÃO NO ENDEREÇO NOVO (FASE 47)
     * ─────────────────────────────────────────────────────────────────────────────
     *  O e-mail é a chave que identifica a pessoa em convites, no perfil de
     *  palestrante e no diretório de participantes — então trocá-lo é ato que exige
     *  provar posse do endereço NOVO. O fluxo padrão da biblioteca faz exatamente
     *  isso: o token vai para o endereço novo e a troca só se aplica no clique (o
     *  gancho `sendVerificationEmail` acima reconhece o caso).
     *
     *  `updateEmailWithoutVerification` fica DESLIGADO de propósito, e é a decisão
     *  mais importante daqui: ligado, quem tivesse uma sessão roubada (ou um XSS)
     *  trocaria o e-mail da conta na hora, sem provar nada — e passaria a receber a
     *  redefinição de senha. O padrão da biblioteca já é este; a linha existe para
     *  que ninguém "simplifique" a troca depois.
     */
    changeEmail: {
      enabled: true,
      updateEmailWithoutVerification: false,
    },
    additionalFields: {
      /**
       * ─── CAMPOS DO PERFIL PÚBLICO SÃO SÓ DE SAÍDA (FASE 44) ─────────────────
       *
       *  Eles continuam no objeto do usuário (o layout lê `publicHandle`), mas NÃO
       *  podem ser escritos pela API de autenticação: quem grava é o serviço do perfil
       *  público, que valida forma, palavras reservadas, unicidade e a espera entre
       *  trocas. Com `input: true`, um `POST /api/auth/update-user` aceitaria
       *  `publicHandle: "admin"` e passaria por cima de todas as regras.
       */
      publicHandle: { type: 'string', required: false, input: false },
      headline: { type: 'string', required: false, input: false },
      country: { type: 'string', required: false, input: false },
    },
  },

  /**
   * A sessão guarda o IP de quem entrou. As actions chamam `auth.api.*` com os
   * cabeçalhos crus, sem passar pela rota: decidir aqui cobre os dois caminhos.
   */
  databaseHooks: {
    session: {
      create: {
        before: async (session) => ({
          data: { ...session, ipAddress: (await readRequestMeta()).ipAddress },
        }),
      },
    },
  },

  /**
   * Senha já vazada é recusada aqui, e não nas actions: o aplicativo chama a mesma API sem
   * passar por elas (FASE 202 · ADR-731). Roda ANTES da rota, então o token de redefinição
   * continua valendo para a segunda tentativa.
   */
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      const field = NEW_PASSWORD_PATHS[ctx.path];
      if (!field) return;
      const value = (ctx.body as Record<string, unknown> | undefined)?.[field];
      if (typeof value === 'string' && (await isPasswordBreached(value))) {
        throw new APIError('BAD_REQUEST', {
          code: BREACHED_PASSWORD_CODE,
          message: BREACHED_PASSWORD_MESSAGE,
        });
      }
    }),
  },

  advanced: {
    ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
    database: {
      /**
       * Gera UUIDs em vez de nanoids.
       *
       * POR QUE ISSO É OBRIGATÓRIO AQUI
       * O padrão do Better Auth são IDs curtos estilo nanoid (ex.:
       * "bgi3nD9cwZyjM15p4jxksCCuVvXK1RQG"). Nossas colunas `id` são
       * `@db.Uuid` no PostgreSQL, então um nanoid é rejeitado pelo banco com
       * "invalid input syntax for type uuid" — o cadastro falhava com 422.
       *
       * A alternativa seria `generateId: false` e deixar o `@default(uuid(7))`
       * do Prisma agir, mas depender de ID gerado no banco é frágil com alguns
       * adapters e o ganho (UUIDv7 ordenável por tempo) não compensa o risco
       * agora. UUIDv4 é suficiente para chaves de identidade.
       */
      generateId: 'uuid',

      // Habilita JOINs no adapter Prisma: o `getSession` passa a resolver
      // usuário + sessão em uma única query em vez de duas.
      joins: true,
    },
    defaultCookieAttributes: {
      httpOnly: true,
      sameSite: 'lax',
      // Em produção com HTTPS o cookie é Secure. Em dev (http) precisa ser false,
      // senão o navegador descarta o cookie e o login "não gruda".
      secure: process.env.NODE_ENV === 'production',
      path: '/',
    },
  },

  trustedOrigins: buildTrustedOrigins(),

  /**
   * ─────────────────────────────────────────────────────────────────────────────
   *  SEGUNDO FATOR (FASE 47)
   * ─────────────────────────────────────────────────────────────────────────────
   *  TOTP por aplicativo autenticador + **códigos de recuperação**. Os códigos não
   *  são um extra: o segundo fator é a única credencial que pode trancar a pessoa
   *  fora de casa (celular perdido, trocado, sem bateria), e sem eles a saída seria
   *  o suporte. Eles são gravados cifrados, como o segredo.
   *
   *  `skipVerificationOnEnable` fica DESLIGADO: ligar o segundo fator sem provar que
   *  o aplicativo foi configurado é a forma clássica de a pessoa se trancar fora no
   *  minuto seguinte — o enrollment só termina com um código válido.
   *
   *  `issuer` é o nome que aparece no aplicativo autenticador (`Koveno: e-mail`).
   *  Ele só entra no URI de enrollment (o rótulo de exibição): a verificação compara
   *  o código contra o SEGREDO gravado, então trocar o issuer não invalida os TOTP
   *  já cadastrados — muda apenas o nome mostrado no aplicativo.
   */
  plugins: [
    twoFactor({
      issuer: 'Koveno',
      totpOptions: { digits: 6, period: 30 },
      backupCodeOptions: { amount: 10, length: 10, storeBackupCodes: 'encrypted' },
    }),

    // Suporte a `Authorization: Bearer <token>` para aplicativos móveis (FASE 164 · ADR-574).
    bearer(),

    // `nextCookies` DEVE ser o último plugin: ele intercepta a resposta para
    // escrever os cookies de sessão em Server Actions.
    nextCookies(),
  ],
});

export type Auth = typeof auth;
