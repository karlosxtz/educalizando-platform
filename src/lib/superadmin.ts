export const DEFAULT_SUPERADMIN_EMAIL = 'rafinhaagathathamy@gmail.com';

/**
 * Resolve o e-mail configurado para o SuperAdmin com fallback seguro para a conta
 * administrativa principal quando a variável de ambiente não estiver definida no runtime.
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
  return email.trim().toLowerCase() === getSuperAdminEmail();
}
