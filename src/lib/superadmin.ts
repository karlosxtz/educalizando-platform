export const DEFAULT_SUPERADMIN_EMAIL = 'rafinhaagathathamy@gmail.com';

function configuredSuperAdminEmails(): string[] {
  const raw = [
    DEFAULT_SUPERADMIN_EMAIL,
    process.env.SUPERADMIN_EMAIL,
    process.env.NEXT_PUBLIC_SUPERADMIN_EMAIL,
  ]
    .filter((value): value is string => Boolean(value && value.trim()))
    .flatMap((value) => value.split(','))
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);

  return [...new Set(raw)];
}

/**
 * Resolve o e-mail principal do SuperAdmin para exibição.
 */
export function getSuperAdminEmail(): string {
  return (
    process.env.SUPERADMIN_EMAIL?.trim() ||
    process.env.NEXT_PUBLIC_SUPERADMIN_EMAIL?.trim() ||
    DEFAULT_SUPERADMIN_EMAIL
  ).toLowerCase();
}

export function isSuperAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return configuredSuperAdminEmails().includes(email.trim().toLowerCase());
}
