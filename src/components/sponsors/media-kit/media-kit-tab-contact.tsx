'use client';

import type { MediaKitContent } from '@/domain/sponsors/media-kit-rules';
import { Field, fieldAria, Input } from '@/components/ui';

export function MediaKitTabContact({
  contact,
  onContactChange,
}: {
  contact: MediaKitContent['contact'];
  onContactChange: (next: MediaKitContent['contact']) => void;
}) {
  return (
    <div className="space-y-3">
      <Field name="mk-contact-name" label="Responsável pelo patrocínio">
        <Input {...fieldAria('mk-contact-name')}
          value={contact.contactName}
          onChange={(e) => onContactChange({ ...contact, contactName: e.target.value })}
        />
      </Field>
      <Field name="mk-contact-email" label="E-mail de contato">
        <Input {...fieldAria('mk-contact-email')}
          type="email"
          value={contact.email}
          onChange={(e) => onContactChange({ ...contact, email: e.target.value })}
          placeholder="patrocinio@instituicao.edu.br"
          data-testid="mediakit-contact-email"
        />
      </Field>
      <Field
        name="mk-contact-whatsapp"
        label="WhatsApp comercial (com DDD)"
        hint="Gera um botão direto para WhatsApp com mensagem pré-preenchida."
      >
        <Input {...fieldAria('mk-contact-whatsapp', { hint: true })}
          value={contact.whatsapp}
          onChange={(e) => onContactChange({ ...contact, whatsapp: e.target.value })}
          placeholder="(71) 99999-0000"
          data-testid="mediakit-contact-whatsapp"
        />
      </Field>
      <label className="flex cursor-pointer items-center gap-2 pt-1 text-xs font-medium">
        <input
          type="checkbox"
          checked={contact.enableInquiryForm}
          onChange={(e) => onContactChange({ ...contact, enableInquiryForm: e.target.checked })}
          className="accent-brand"
        />
        Exibir formulário rápido de proposta no link público
      </label>
    </div>
  );
}
