'use client';

import { Download, Plus, Trash2 } from 'lucide-react';

import type { MediaKitContent } from '@/domain/sponsors/media-kit-rules';
import { Button, Input } from '@/components/ui';

export function MediaKitTabPortfolio({
  portfolio,
  importablePartnersCount,
  onImportPartners,
  onPortfolioChange,
}: {
  portfolio: MediaKitContent['portfolio'];
  importablePartnersCount: number;
  onImportPartners: () => void;
  onPortfolioChange: (next: MediaKitContent['portfolio']) => void;
}) {
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Cases e edições anteriores
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() =>
              onPortfolioChange({
                ...portfolio,
                cases: [
                  ...portfolio.cases,
                  { title: 'Edição anterior', subtitle: '', imageUrl: '' },
                ],
              })
            }
          >
            <Plus className="size-3.5" aria-hidden />
            Adicionar case
          </Button>
        </div>

        {portfolio.cases.map((item, idx) => (
          <div key={idx} className="space-y-2 rounded-lg border border-border p-2.5">
            <div className="flex gap-2">
              <Input
                aria-label={`Título do case ${idx + 1}`}
              placeholder="Título do case"
                value={item.title}
                onChange={(e) => {
                  const next = [...portfolio.cases];
                  next[idx] = { ...item, title: e.target.value };
                  onPortfolioChange({ ...portfolio, cases: next });
                }}
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                aria-label="Remover case"
                onClick={() =>
                  onPortfolioChange({
                    ...portfolio,
                    cases: portfolio.cases.filter((_, i) => i !== idx),
                  })
                }
              >
                <Trash2 className="size-3.5" aria-hidden />
              </Button>
            </div>
            <Input
              aria-label={`Resumo do case ${idx + 1}`}
              placeholder="Resumo rápido (ex.: 1.200 participantes em 2025)"
              value={item.subtitle}
              onChange={(e) => {
                const next = [...portfolio.cases];
                next[idx] = { ...item, subtitle: e.target.value };
                onPortfolioChange({ ...portfolio, cases: next });
              }}
            />
            <Input
              aria-label={`URL da imagem do case ${idx + 1}`}
              placeholder="URL da imagem"
              value={item.imageUrl}
              onChange={(e) => {
                const next = [...portfolio.cases];
                next[idx] = { ...item, imageUrl: e.target.value };
                onPortfolioChange({ ...portfolio, cases: next });
              }}
            />
          </div>
        ))}
      </div>

      <div className="space-y-2 border-t border-border pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Marcas parceiras
          </p>
          <div className="flex gap-1.5">
            {importablePartnersCount > 0 ? (
              <Button type="button" size="sm" variant="outline" onClick={onImportPartners}>
                <Download className="size-3.5" aria-hidden />
                Importar ({importablePartnersCount})
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                onPortfolioChange({
                  ...portfolio,
                  partnerLogos: [
                    ...portfolio.partnerLogos,
                    { name: 'Marca parceira', logoUrl: '' },
                  ],
                })
              }
            >
              <Plus className="size-3.5" aria-hidden />
              Adicionar
            </Button>
          </div>
        </div>

        {portfolio.partnerLogos.map((partner, idx) => (
          <div key={idx} className="flex items-center gap-2">
            <Input
              aria-label={`Nome da marca parceira ${idx + 1}`}
              placeholder="Nome da marca"
              value={partner.name}
              onChange={(e) => {
                const next = [...portfolio.partnerLogos];
                next[idx] = { ...partner, name: e.target.value };
                onPortfolioChange({ ...portfolio, partnerLogos: next });
              }}
            />
            <Input
              aria-label={`URL da logo da marca ${idx + 1}`}
              placeholder="URL da logo (opcional)"
              value={partner.logoUrl}
              onChange={(e) => {
                const next = [...portfolio.partnerLogos];
                next[idx] = { ...partner, logoUrl: e.target.value };
                onPortfolioChange({ ...portfolio, partnerLogos: next });
              }}
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-label="Remover parceiro"
              onClick={() =>
                onPortfolioChange({
                  ...portfolio,
                  partnerLogos: portfolio.partnerLogos.filter((_, i) => i !== idx),
                })
              }
            >
              <Trash2 className="size-3.5" aria-hidden />
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}
