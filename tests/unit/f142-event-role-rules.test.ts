import { describe, expect, it } from 'vitest';

import {
  EVENT_ASSIGNABLE_ROLES,
  evaluateEventRoleChange,
  isEventAssignableRole,
} from '@/domain/tenancy/event-role-rules';

describe('FASE 142 — regras puras de papéis por evento (scope EVENT)', () => {
  it('aceita os 5 papéis operacionais de evento e recusa papéis de governança/plataforma', () => {
    for (const role of EVENT_ASSIGNABLE_ROLES) {
      expect(isEventAssignableRole(role)).toBe(true);
    }
    expect(isEventAssignableRole('OWNER')).toBe(false);
    expect(isEventAssignableRole('ADMIN')).toBe(false);
    expect(isEventAssignableRole('SUPERADMIN')).toBe(false);
    expect(isEventAssignableRole('PARTICIPANT')).toBe(false);
  });

  it('concede e revoga papéis de evento sem duplicar nem afetar papéis mantidos', () => {
    const res = evaluateEventRoleChange({
      currentEventRoles: ['STAFF', 'REVIEWER'],
      nextRoles: ['STAFF', 'ORGANIZER', 'STAFF'],
    });

    expect(res).toEqual({
      ok: true,
      grant: ['ORGANIZER'],
      revoke: ['REVIEWER'],
      unchanged: false,
    });
  });

  it('permite revogar todos os papéis do evento (lista vazia)', () => {
    const res = evaluateEventRoleChange({
      currentEventRoles: ['STAFF'],
      nextRoles: [],
    });

    expect(res).toEqual({
      ok: true,
      grant: [],
      revoke: ['STAFF'],
      unchanged: false,
    });
  });

  it('retorna unchanged quando os papéis desejados são idênticos aos atuais', () => {
    const res = evaluateEventRoleChange({
      currentEventRoles: ['CHAIR', 'STAFF'],
      nextRoles: ['STAFF', 'CHAIR'],
    });

    expect(res).toEqual({
      ok: true,
      grant: [],
      revoke: [],
      unchanged: true,
    });
  });

  it('recusa papel fora da lista permitida no escopo de evento', () => {
    const res = evaluateEventRoleChange({
      currentEventRoles: [],
      nextRoles: ['OWNER'],
    });

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe('INVALID_ROLE');
    }
  });
});
