/**
 * Confere, no banco RESTAURADO, que os certificados ainda se provam (FASE 170): assinatura
 * recalculada e documento presente no storage. É o que falha quando o banco volta e o
 * segredo de assinatura não.
 */
import { adminPrisma } from '../../src/lib/db/admin-client.ts';
import { disconnectDb } from '../../src/lib/db/tenant-client.ts';
import { verifyCertificateIntegrity } from '../../src/lib/certificates/certificate-read-service.ts';
import { inspectObject } from '../../src/lib/storage/s3-client.ts';

const rows = await adminPrisma.certificate.findMany({
  where: { status: 'ISSUED', signature: { not: null } },
  select: { id: true, tenantId: true, storageKey: true },
});

let valid = 0;
let documents = 0;
for (const row of rows) {
  if ((await verifyCertificateIntegrity(row.id, row.tenantId)).signatureValid) valid += 1;
  if (!row.storageKey) continue;
  const found = await inspectObject(process.env.S3_BUCKET_CERTIFICATES ?? '', row.storageKey).catch(() => null);
  if (found?.exists) documents += 1;
}

console.log(
  `  certificados assinados: ${rows.length} · assinatura válida: ${valid} · documento presente: ${documents}`,
);
await adminPrisma.$disconnect();
await disconnectDb();

if (rows.length > 0 && valid === 0) {
  console.error('  ✗ nenhuma assinatura confere: CERTIFICATE_HMAC_SECRET não é o da emissão.');
  process.exit(1);
}
