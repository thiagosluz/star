import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
}));

import { canRemoveSubmissionFile, type SubmissionStatus } from '@/domain/review/submission-rules';
import { SubmissionUploader } from '@/components/review/submission-uploader';
import { SubmitSubmissionButton } from '@/components/review/submit-submission-button';

describe('FASE 138 — UX de Upload, Substituição/Remoção e Confirmação de Envio', () => {
  it('canRemoveSubmissionFile permite remoção apenas em DRAFT e bloqueia todos os demais estados', () => {
    expect(canRemoveSubmissionFile('DRAFT')).toBe(true);

    const blocked: SubmissionStatus[] = [
      'SUBMITTED',
      'UNDER_REVIEW',
      'REVISION_REQUESTED',
      'ACCEPTED',
      'REJECTED',
      'WITHDRAWN',
      'CANCELED',
    ];
    for (const status of blocked) {
      expect(canRemoveSubmissionFile(status)).toBe(false);
    }
  });

  it('SubmissionUploader sem arquivo exibe dropzone clara e botão Anexar arquivo inicialmente desabilitado', () => {
    const noop = async () => ({ ok: true as const, message: 'ok' });
    const html = renderToStaticMarkup(
      createElement(SubmissionUploader, {
        tenantSlug: 'ufba-demo',
        submissionId: 'sub-1',
        kind: 'BLIND_PDF',
        requestUploadAction: noop,
        confirmUploadAction: noop,
        existing: null,
        canRemove: true,
        disabled: false,
      }),
    );

    expect(html).toContain('Clique para escolher o PDF ou arraste aqui');
    expect(html).toContain('aria-label="Versão cega (sem identificação)"');
    expect(html).toContain('Passo 1 de 2');
    expect(html).toContain('Anexar arquivo');
    expect(html).toMatch(/<button[^>]*type="submit"[^>]*disabled=""/);
  });

  it('SubmissionUploader com arquivo anexado oferece Substituir PDF e Remover apenas quando canRemove=true', () => {
    const noop = async () => ({ ok: true as const, message: 'ok' });
    const existing = {
      kind: 'BLIND_PDF' as const,
      fileName: 'artigo.pdf',
      sizeBytes: 1024 * 512,
      checksum: 'a'.repeat(64),
      version: 1,
    };

    const draftHtml = renderToStaticMarkup(
      createElement(SubmissionUploader, {
        tenantSlug: 'ufba-demo',
        submissionId: 'sub-1',
        kind: 'BLIND_PDF',
        requestUploadAction: noop,
        confirmUploadAction: noop,
        removeFileAction: noop,
        existing,
        canRemove: true,
        disabled: false,
      }),
    );

    expect(draftHtml).toContain('replace-file-BLIND_PDF');
    expect(draftHtml).toContain('Substituir PDF');
    expect(draftHtml).toContain('remove-file-BLIND_PDF');
    expect(draftHtml).toContain('Integridade verificada');

    const revisionHtml = renderToStaticMarkup(
      createElement(SubmissionUploader, {
        tenantSlug: 'ufba-demo',
        submissionId: 'sub-1',
        kind: 'BLIND_PDF',
        requestUploadAction: noop,
        confirmUploadAction: noop,
        removeFileAction: noop,
        existing,
        canRemove: false,
        disabled: false,
      }),
    );

    expect(revisionHtml).toContain('replace-file-BLIND_PDF');
    expect(revisionHtml).not.toContain('remove-file-BLIND_PDF');
  });

  it('SubmitSubmissionButton renderiza formulário de envio preservando contrato', () => {
    const noop = async () => ({ ok: true as const, message: 'Submissão enviada para avaliação.' });
    const html = renderToStaticMarkup(
      createElement(SubmitSubmissionButton, {
        tenantSlug: 'ufba-demo',
        submissionId: 'sub-1',
        disabled: false,
        action: noop,
      }),
    );

    expect(html).toContain('Enviar para avaliação');
    expect(html).toContain('name="submissionId"');
  });
});
