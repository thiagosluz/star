/**
 * Route handler do Better Auth.
 * Todas as rotas `/api/auth/*` (login, cadastro, sessão, logout) são atendidas aqui.
 *
 * O IP que o limitador da biblioteca lê é o do cabeçalho interno, escrito AQUI e nunca
 * pelo cliente (FASE 169): a regra de confiança é a nossa, uma só para o sistema todo.
 */
import { auth, CLIENT_IP_HEADER } from '@/lib/auth/auth';
import { withTrustedIp } from '@/lib/http/trusted-request';
import { toNextJsHandler } from 'better-auth/next-js';

const handlers = toNextJsHandler(auth);

export const GET = (request: Request) => handlers.GET(withTrustedIp(request, CLIENT_IP_HEADER));
export const POST = (request: Request) => handlers.POST(withTrustedIp(request, CLIENT_IP_HEADER));
