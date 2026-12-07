'use client';

import { useState } from 'react';

import { Field } from '@/components/admin/admin-form';
import { slugifyTitle } from '@/domain/events/schedule-ux-rules';

/**
 * Campos de identificação da trilha temática na criação: nome primeiro e
 * identificador derivado automaticamente (editável à mão sem sobrescrever).
 */
export function TrackIdentityFields() {
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);

  return (
    <>
      <Field
        label="Nome"
        name="name"
        required
        value={name}
        onChange={(event) => {
          const next = event.target.value;
          setName(next);
          if (!slugTouched) {
            setSlug(slugifyTitle(next));
          }
        }}
        placeholder="ex.: Tecnologia Educacional"
      />
      <Field
        label="Identificador"
        name="slug"
        required
        value={slug}
        onChange={(event) => {
          setSlug(event.target.value);
          setSlugTouched(true);
        }}
        placeholder="ex.: tecnologia-educacional"
        hint="Preenchido automaticamente pelo nome. Mude só se quiser outro endereço."
      />
    </>
  );
}
