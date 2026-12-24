/** Cliente S3 mínimo do backup (FASE 170): origem, destino e alvo da restauração. */
import { createReadStream, createWriteStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import {
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';

import { measureFile } from './shell.ts';

export interface StoreConfig {
  endpoint: string;
  region: string;
  accessKey: string;
  secretKey: string;
}

export interface StoredObject {
  key: string;
  size: number;
  etag: string;
  modifiedAt: Date;
}

/** Teto do S3 para um envio simples. Passar dele exige envio em partes, que não existe aqui. */
const MAX_SINGLE_PUT = 5 * 1024 ** 3;

export function createStore(config: StoreConfig) {
  const client = new S3Client({
    endpoint: config.endpoint,
    region: config.region,
    forcePathStyle: true,
    credentials: { accessKeyId: config.accessKey, secretAccessKey: config.secretKey },
    maxAttempts: 4,
    // O padrão novo do SDK exige CRC, que nem todo storage compatível entende.
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });

  return {
    async list(bucket: string, prefix = ''): Promise<StoredObject[]> {
      const found: StoredObject[] = [];
      let token: string | undefined;
      do {
        const page = await client.send(
          new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix, ContinuationToken: token }),
        );
        for (const item of page.Contents ?? []) {
          found.push({
            key: item.Key ?? '',
            size: item.Size ?? 0,
            etag: (item.ETag ?? '').replaceAll('"', ''),
            modifiedAt: item.LastModified ?? new Date(),
          });
        }
        token = page.IsTruncated ? page.NextContinuationToken : undefined;
      } while (token);
      return found;
    },

    async read(bucket: string, key: string) {
      const response = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
      return {
        body: response.Body as Readable,
        contentType: response.ContentType ?? null,
        cacheControl: response.CacheControl ?? null,
        contentDisposition: response.ContentDisposition ?? null,
        metadata: response.Metadata ?? {},
        etag: (response.ETag ?? '').replaceAll('"', ''),
      };
    },

    async readText(bucket: string, key: string): Promise<string> {
      const response = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
      return (await response.Body?.transformToString()) ?? '';
    },

    async download(bucket: string, key: string, file: string): Promise<void> {
      const { body } = await this.read(bucket, key);
      await pipeline(body, createWriteStream(file, { mode: 0o600 }));
    },

    async putFile(
      bucket: string,
      key: string,
      file: string,
      headers: {
        contentType?: string | null;
        cacheControl?: string | null;
        contentDisposition?: string | null;
        metadata?: Record<string, string>;
      } = {},
    ): Promise<void> {
      const { size } = await stat(file);
      if (size > MAX_SINGLE_PUT) throw new Error(`${key} passa de 5 GB: o envio simples não o alcança.`);

      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: createReadStream(file),
          ContentLength: size,
          // O storage confere na chegada, e a aplicação volta a ter o checksum que ele guarda.
          ChecksumSHA256: Buffer.from((await measureFile(file)).sha256, 'hex').toString('base64'),
          ContentType: headers.contentType ?? undefined,
          CacheControl: headers.cacheControl ?? undefined,
          ContentDisposition: headers.contentDisposition ?? undefined,
          Metadata: headers.metadata,
        }),
      );
      const stored = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
      if (stored.ContentLength !== size) throw new Error(`${key}: gravado ${stored.ContentLength}, enviado ${size}.`);
    },

    async putText(bucket: string, key: string, text: string): Promise<void> {
      await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: text, ContentType: 'text/plain' }));
    },

    async remove(bucket: string, keys: string[]): Promise<void> {
      for (let start = 0; start < keys.length; start += 1_000) {
        const result = await client.send(
          new DeleteObjectsCommand({
            Bucket: bucket,
            Delete: { Objects: keys.slice(start, start + 1_000).map((Key) => ({ Key })), Quiet: true },
          }),
        );
        if (result.Errors?.length) throw new Error(`remoção recusada: ${result.Errors[0]?.Code}.`);
      }
    },
  };
}

export type Store = ReturnType<typeof createStore>;

/** Executa com no máximo `limit` ao mesmo tempo; o primeiro erro interrompe os demais. */
export async function eachLimited<T>(items: readonly T[], limit: number, work: (item: T) => Promise<void>) {
  let next = 0;
  let failed = false;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length && !failed) {
        const item = items[next++]!;
        try {
          await work(item);
        } catch (error) {
          failed = true;
          throw error;
        }
      }
    }),
  );
}
