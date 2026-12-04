/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DOMÍNIO — Reconciliação entre Banco e Object Storage (FASE 130 · C6 · FASE 174)
 *
 *  Cruza os objetos dos buckets com o que o banco diz ser deles, com uma janela de
 *  carência (`graceHours`, padrão 24h) para nunca tratar um upload em andamento
 *  como órfão.
 *
 *  ─────────────────────────────────────────────────────────────────────────────
 *  POR QUE CLASSIFICAR PELO DONO, E NÃO "TUDO O QUE NÃO ESTÁ NA LISTA" (FASE 174)
 *  ─────────────────────────────────────────────────────────────────────────────
 *  A versão anterior apagava todo objeto que não achasse numa lista de referências
 *  — e a lista nunca está completa: a foto de pessoa vive como URL em `user.image`,
 *  a imagem da página da instituição só existe dentro de um JSON, o `.svg` do
 *  certificado é irmão do `.pdf` que a linha cita e a arte do modelo de certificado
 *  era procurada no bucket errado. Cada esquecimento virava arquivo REAL apagado.
 *
 *  A regra agora é o contrário: só pode ser apagado o objeto cujo prefixo tem dono
 *  conhecido pelo banco.
 *    • `referenced`: precisa de referência ativa (e o derivado segue a sua base);
 *    • `owner`: pertence a uma instituição ou pessoa e só é órfão se ela sumiu;
 *    • `unknown`: prefixo que esta regra não conhece — RELATADO, nunca apagado.
 *  Um gravador novo esquecido aqui produz um relatório, não uma perda.
 * ═══════════════════════════════════════════════════════════════════════════════
 */

import { baseKeyOfVariant } from '@/domain/media/responsive-image-rules';

export const DEFAULT_ORPHAN_GRACE_HOURS = 24;

export type StorageSourceKind =
  | 'submission'
  | 'media'
  | 'speaker_material'
  | 'certificate'
  | 'certificate_template';

export interface StorageDbRef {
  readonly bucket: string;
  readonly key: string;
  readonly source: StorageSourceKind;
}

export interface StorageBucketObject {
  readonly bucket: string;
  readonly key: string;
  readonly sizeBytes: number;
  readonly lastModified: Date;
}

/** Os nomes reais dos buckets (vêm do ambiente; podem até coincidir). */
export interface StorageBucketNames {
  readonly submissions: string;
  readonly certificates: string;
  readonly assets: string;
}

/** Quem existe hoje — o dono que decide os objetos da classe `owner`. */
export interface StorageOwners {
  readonly tenantIds: ReadonlySet<string>;
  readonly userIds: ReadonlySet<string>;
}

export type StorageOwnership =
  /** Precisa de referência ativa em `refKey` (a própria chave, ou a da base do derivado). */
  | { readonly kind: 'referenced'; readonly refKey: string }
  /** Da instituição ou da pessoa: órfão só se o dono não existe mais. */
  | { readonly kind: 'owner'; readonly owner: 'tenant' | 'user'; readonly id: string }
  /** Prefixo desconhecido: nunca é apagado. */
  | { readonly kind: 'unknown' };

const SEGMENTO = '[^/]+';
const SUBMISSAO = new RegExp(`^tenants/${SEGMENTO}/eventos/${SEGMENTO}/(submissoes|palestrantes)/`);
const CERTIFICADO_PDF = new RegExp(`^(tenants/${SEGMENTO}/events/${SEGMENTO}/certificates/${SEGMENTO}/)certificado\\.pdf$`);
const CERTIFICADO_SVG = new RegExp(`^(tenants/${SEGMENTO}/events/${SEGMENTO}/certificates/${SEGMENTO}/)certificado\\.svg$`);
const ARTE_DE_MODELO = new RegExp(`^tenants/${SEGMENTO}/certificate-templates/${SEGMENTO}/`);
const MIDIA = new RegExp(`^tenants/${SEGMENTO}/eventos/${SEGMENTO}/assets/`);
const MINIATURA = /^thumbs\/(.+)\.webp$/;
const PAGINA_DA_INSTITUICAO = new RegExp(`^tenants/(${SEGMENTO})/pagina/`);
const FOTO_DE_PESSOA = new RegExp(`^users/(${SEGMENTO})/avatar/`);

/** O dono de uma chave de mídia: ela mesma, ou a imagem de que ela é tamanho menor. */
function midia(key: string): StorageOwnership | null {
  return MIDIA.test(key) ? { kind: 'referenced', refKey: baseKeyOfVariant(key) ?? key } : null;
}

/**
 * A quem o objeto pertence. Cada padrão só vale no bucket em que aquele gravador
 * escreve — o mesmo nome de chave em outro bucket é de outra coisa.
 */
export function classifyStorageObject(
  object: { bucket: string; key: string },
  buckets: StorageBucketNames,
): StorageOwnership {
  const { bucket, key } = object;

  if (bucket === buckets.submissions && SUBMISSAO.test(key)) {
    return { kind: 'referenced', refKey: key };
  }

  if (bucket === buckets.certificates) {
    if (CERTIFICADO_PDF.test(key) || ARTE_DE_MODELO.test(key)) return { kind: 'referenced', refKey: key };
    const svg = CERTIFICADO_SVG.exec(key);
    if (svg) return { kind: 'referenced', refKey: `${svg[1]}certificado.pdf` };
  }

  if (bucket === buckets.assets) {
    const daMidia = midia(key);
    if (daMidia) return daMidia;

    const miniatura = MINIATURA.exec(key);
    if (miniatura) return midia(miniatura[1]!) ?? { kind: 'unknown' };

    const pagina = PAGINA_DA_INSTITUICAO.exec(key);
    if (pagina) return { kind: 'owner', owner: 'tenant', id: pagina[1]! };

    const foto = FOTO_DE_PESSOA.exec(key);
    if (foto) return { kind: 'owner', owner: 'user', id: foto[1]! };
  }

  return { kind: 'unknown' };
}

export interface StorageReconciliationReport {
  readonly graceHours: number;
  readonly scannedBuckets: number;
  readonly totalDbRefs: number;
  readonly totalBucketObjects: number;
  /** Objetos de dono conhecido sem referência (ou sem dono) há mais que `graceHours`. */
  readonly orphansInBucket: readonly StorageBucketObject[];
  /** Objetos que seriam órfãos, mas ainda dentro da janela de carência (protegidos). */
  readonly skippedWithinGrace: readonly StorageBucketObject[];
  /** Objetos de prefixo desconhecido: relatados e NUNCA apagados. */
  readonly unclassified: readonly StorageBucketObject[];
  /** Registros ativos no banco cujo objeto não foi encontrado no bucket. */
  readonly missingInBucket: readonly StorageDbRef[];
  readonly orphanBytes: number;
}

function compositeKey(bucket: string, key: string): string {
  return `${bucket}::${key}`;
}

function isOrphan(ownership: StorageOwnership, bucket: string, refs: Set<string>, owners: StorageOwners): boolean {
  switch (ownership.kind) {
    case 'referenced':
      return !refs.has(compositeKey(bucket, ownership.refKey));
    case 'owner':
      return !(ownership.owner === 'tenant' ? owners.tenantIds : owners.userIds).has(ownership.id);
    case 'unknown':
      return false;
  }
}

export function reconcileStorageInventory(input: {
  dbRefs: readonly StorageDbRef[];
  bucketObjects: readonly StorageBucketObject[];
  buckets: StorageBucketNames;
  owners: StorageOwners;
  graceHours?: number;
  now?: Date;
}): StorageReconciliationReport {
  const graceHours = Math.max(0, input.graceHours ?? DEFAULT_ORPHAN_GRACE_HOURS);
  const nowMs = (input.now ?? new Date()).getTime();
  const graceMs = graceHours * 3_600_000;

  const dbSet = new Set(input.dbRefs.map((ref) => compositeKey(ref.bucket, ref.key)));

  const bucketSet = new Set<string>();
  const scannedBuckets = new Set<string>();
  const orphansInBucket: StorageBucketObject[] = [];
  const skippedWithinGrace: StorageBucketObject[] = [];
  const unclassified: StorageBucketObject[] = [];

  for (const obj of input.bucketObjects) {
    scannedBuckets.add(obj.bucket);
    bucketSet.add(compositeKey(obj.bucket, obj.key));

    const ownership = classifyStorageObject(obj, input.buckets);
    if (ownership.kind === 'unknown') {
      unclassified.push(obj);
      continue;
    }
    if (!isOrphan(ownership, obj.bucket, dbSet, input.owners)) continue;

    if (nowMs - obj.lastModified.getTime() < graceMs) {
      skippedWithinGrace.push(obj);
    } else {
      orphansInBucket.push(obj);
    }
  }

  const missingInBucket = input.dbRefs.filter((ref) => !bucketSet.has(compositeKey(ref.bucket, ref.key)));

  return {
    graceHours,
    scannedBuckets: scannedBuckets.size,
    totalDbRefs: input.dbRefs.length,
    totalBucketObjects: input.bucketObjects.length,
    orphansInBucket,
    skippedWithinGrace,
    unclassified,
    missingInBucket,
    orphanBytes: orphansInBucket.reduce((sum, obj) => sum + obj.sizeBytes, 0),
  };
}
