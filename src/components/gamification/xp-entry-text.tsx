/**
 * Uma linha do extrato de XP: rótulo, o detalhe que sobra do motivo e a data (FASE 194).
 * O detalhe sai de `xpEntryDetail` e some quando só repetiria o rótulo — o valor fica
 * na coluna ao lado, uma vez só.
 */
export function XpEntryText({ label, detail, when }: { label: string; detail: string | null; when: string }) {
  return (
    <div className="min-w-0">
      <p className="truncate text-sm">{label}</p>
      <p className="truncate text-xs text-muted-foreground" title={detail ?? undefined}>
        {detail ? `${detail} · ` : ''}
        {when}
      </p>
    </div>
  );
}
