/**
 * Os aparelhos que recebem notificação. Tabela de PLATAFORMA: a pessoa é global e pode
 * ter várias instituições no mesmo app, então quem alcança é só a conexão de plataforma.
 */
import { MAX_DEVICES_PER_USER, type PushPlatform } from '@/domain/communication/push-rules';
import { adminPrisma } from '@/lib/db/admin-client';
import { isPushConfigured } from '@/lib/platform/push/fcm-client';

/**
 * Registra (ou renova) o aparelho da sessão. Devolve `false` com as notificações
 * desligadas no servidor: sem envio, guardar o endereço do aparelho seria coletar à toa.
 *
 * O ID de instalação é do APARELHO, não da pessoa: quando outra conta entra no mesmo celular, a
 * linha antiga sai — senão o aviso de uma pessoa tocaria no bolso da outra. Apagar e
 * recriar também zera `createdAt`, e a conta nova não recebe fato de antes dela.
 */
export async function registerDevice(input: {
  userId: string;
  sessionId: string;
  installationId: string;
  platform: PushPlatform;
}): Promise<boolean> {
  if (!isPushConfigured()) return false;

  const { userId, sessionId, installationId, platform } = input;

  await adminPrisma.$transaction(async (tx) => {
    // Dois registros do mesmo aparelho ao mesmo tempo entram em fila aqui.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`aparelho:${installationId}`}, 0))`;
    await tx.mobileDevice.deleteMany({ where: { installationId, userId: { not: userId } } });
    await tx.mobileDevice.upsert({
      where: { installationId },
      create: { userId, sessionId, installationId, platform },
      update: { sessionId, platform },
    });

    const extra = await tx.mobileDevice.findMany({
      where: { userId },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      skip: MAX_DEVICES_PER_USER,
      select: { id: true },
    });
    if (extra.length > 0) {
      await tx.mobileDevice.deleteMany({ where: { id: { in: extra.map((row) => row.id) } } });
    }
  });

  return true;
}

/** Só o dono remove: o `userId` vem da sessão. Zero linhas também é resposta. */
export async function removeDevice(input: { userId: string; installationId: string }): Promise<boolean> {
  const result = await adminPrisma.mobileDevice.deleteMany({
    where: { installationId: input.installationId, userId: input.userId },
  });

  return result.count > 0;
}
