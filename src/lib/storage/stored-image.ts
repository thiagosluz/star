/**
 * Gravar e apagar a imagem do acervo com os tamanhos menores (FASE 171 · ADR-603)
 */
import { STORED_IMAGE_MIME, webpKeyFor, type ImageTarget } from '@/domain/events/image-rules';
import {
  isResponsiveTarget,
  markedKey,
  ownedKeys,
  readMarkedSize,
  variantKey,
  variantWidths,
} from '@/domain/media/responsive-image-rules';
import { errorMessage } from '@/lib/db/prisma-errors';
import { logger } from '@/lib/observability/logger';
import { encodeResizedWebp, type WebpEncodedImage } from '@/lib/storage/image-converter';
import { deleteObject, putObjectBuffer } from '@/lib/storage/s3-client';

export interface StoredImage {
  objectKey: string;
  /** Só a imagem principal: é o que a tela compara com o arquivo enviado. */
  sizeBytes: number;
  /** Com as variantes: é o que ocupa a quota da instituição. */
  totalBytes: number;
  checksum: string;
}

export async function storeImage(input: {
  bucket: string;
  uploadedKey: string;
  original: Buffer;
  target: ImageTarget;
  encoded: WebpEncodedImage;
  metadata: Record<string, string>;
}): Promise<StoredImage> {
  const plainKey = webpKeyFor(input.uploadedKey);
  const { key, variantBytes } = await storeVariants(input, plainKey);

  const main = await putObjectBuffer({
    bucket: input.bucket,
    objectKey: key,
    body: input.encoded.bytes,
    contentType: STORED_IMAGE_MIME,
    metadata: input.metadata,
  });

  return {
    objectKey: key,
    sizeBytes: main.sizeBytes,
    totalBytes: main.sizeBytes + variantBytes,
    checksum: main.checksum,
  };
}

/** Sem todas as variantes não há marca: a imagem é guardada como sempre foi. */
async function storeVariants(
  input: { bucket: string; original: Buffer; target: ImageTarget; encoded: WebpEncodedImage },
  plainKey: string,
): Promise<{ key: string; variantBytes: number }> {
  if (!isResponsiveTarget(input.target)) return { key: plainKey, variantBytes: 0 };

  const { widthPx, heightPx } = input.encoded;
  const key = markedKey(plainKey, widthPx, heightPx);
  // Chave que a leitura não reconhece nunca teria as variantes usadas nem apagadas.
  if (!readMarkedSize(key)) return { key: plainKey, variantBytes: 0 };
  const written: string[] = [];
  let variantBytes = 0;

  try {
    for (const width of variantWidths(widthPx)) {
      const objectKey = variantKey(key, width);
      const stored = await putObjectBuffer({
        bucket: input.bucket,
        objectKey,
        body: await encodeResizedWebp(input.original, width),
        contentType: STORED_IMAGE_MIME,
      });
      written.push(objectKey);
      variantBytes += stored.sizeBytes;
    }
    return { key, variantBytes };
  } catch (error) {
    logger.error(`[imagem] variantes não geradas (${plainKey}): ${errorMessage(error)}`);
    await Promise.all(written.map((item) => deleteObject(input.bucket, item).catch(() => undefined)));
    return { key: plainKey, variantBytes: 0 };
  }
}

/** Apaga a imagem e o que o nome dela promete. A falha na principal sobe; a de variante vira log. */
export async function deleteStoredImage(bucket: string, objectKey: string): Promise<void> {
  const [main, ...variants] = ownedKeys(objectKey);
  await deleteObject(bucket, main!);
  for (const variant of variants) {
    await deleteObject(bucket, variant).catch((error: unknown) => {
      logger.error(`[imagem] variante não removida (${variant}): ${errorMessage(error)}`);
    });
  }
}
