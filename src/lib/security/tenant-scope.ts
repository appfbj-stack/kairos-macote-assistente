export class TenantIsolationError extends Error {
  readonly status = 403;

  constructor(message: string = "Acesso negado: recurso pertence a outra empresa.") {
    super(message);
  }
}

export function assertSameTenant(
  sessionTenantId: string | null | undefined,
  resourceTenantId: string | null | undefined,
): void {
  if (!sessionTenantId || !resourceTenantId || sessionTenantId !== resourceTenantId) {
    throw new TenantIsolationError();
  }
}

export function assertPlatformAdmin(isPlatformAdmin: boolean): void {
  if (!isPlatformAdmin) {
    throw new TenantIsolationError("Acesso restrito à administração da plataforma.");
  }
}
