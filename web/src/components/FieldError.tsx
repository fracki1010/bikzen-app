export function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="flex items-center gap-1 pt-0.5 text-body-sm text-error">
      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">error</span>
      <span>{message}</span>
    </p>
  );
}
