export const TENANT_LIFECYCLE_STATES = [
  "cadastro_pendente",
  "trial_ativo",
  "configurando",
  "whatsapp_pendente",
  "ativo",
  "trial_expirado",
  "cobranca_pendente",
  "inadimplente",
  "cancelado",
  "bloqueado",
] as const;

export type TenantLifecycleStatus = (typeof TENANT_LIFECYCLE_STATES)[number];

export interface TenantLifecycleInput {
  status: TenantLifecycleStatus;
  trialStartsAt: Date;
  trialEndsAt: Date;
  trialDay8NotifiedAt?: Date | null;
  subscriptionStatus?: "pending" | "active" | "late" | "paused" | "canceled" | "refunded" | null;
}

export interface TenantAccessEvaluation {
  aiAllowed: boolean;
  whatsappAllowed: boolean;
  billingOnly: boolean;
  shouldSendDay8Warning: boolean;
  daysRemaining: number;
  effectiveStatus: TenantLifecycleStatus;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;
export const FREE_TRIAL_DAYS = 10;
export const TRIAL_WARNING_DAY = 8;

export function createTrialWindow(now: Date = new Date()): {
  trialStartsAt: Date;
  trialEndsAt: Date;
} {
  return {
    trialStartsAt: now,
    trialEndsAt: new Date(now.getTime() + FREE_TRIAL_DAYS * MS_PER_DAY),
  };
}

export function evaluateTenantAccess(
  tenant: TenantLifecycleInput,
  now: Date = new Date(),
): TenantAccessEvaluation {
  // Assinatura ativa libera o sistema automaticamente, independente de trial vencido.
  if (tenant.subscriptionStatus === "active" && tenant.status !== "bloqueado" && tenant.status !== "cancelado") {
    return {
      aiAllowed: true,
      whatsappAllowed: true,
      billingOnly: false,
      shouldSendDay8Warning: false,
      daysRemaining: 0,
      effectiveStatus: "ativo",
    };
  }

  if (
    tenant.status === "bloqueado" ||
    tenant.status === "cancelado" ||
    tenant.status === "inadimplente" ||
    tenant.status === "trial_expirado" ||
    tenant.subscriptionStatus === "canceled" ||
    tenant.subscriptionStatus === "refunded" ||
    tenant.subscriptionStatus === "late"
  ) {
    const effectiveStatus: TenantLifecycleStatus =
      tenant.status === "bloqueado" || tenant.status === "cancelado"
        ? tenant.status
        : tenant.subscriptionStatus === "late"
          ? "inadimplente"
          : "trial_expirado";
    return {
      aiAllowed: false,
      whatsappAllowed: false,
      billingOnly: true,
      shouldSendDay8Warning: false,
      daysRemaining: 0,
      effectiveStatus,
    };
  }

  const remainingMs = tenant.trialEndsAt.getTime() - now.getTime();
  if (remainingMs <= 0) {
    return {
      aiAllowed: false,
      whatsappAllowed: false,
      billingOnly: true,
      shouldSendDay8Warning: false,
      daysRemaining: 0,
      effectiveStatus: "trial_expirado",
    };
  }

  const daysRemaining = Math.ceil(remainingMs / MS_PER_DAY);
  const elapsedDays = Math.floor((now.getTime() - tenant.trialStartsAt.getTime()) / MS_PER_DAY);
  const shouldSendDay8Warning =
    elapsedDays >= TRIAL_WARNING_DAY - 1 && !tenant.trialDay8NotifiedAt;

  return {
    aiAllowed: true,
    whatsappAllowed: true,
    billingOnly: false,
    shouldSendDay8Warning,
    daysRemaining,
    effectiveStatus:
      tenant.status === "cadastro_pendente" ||
      tenant.status === "configurando" ||
      tenant.status === "whatsapp_pendente"
        ? tenant.status
        : "trial_ativo",
  };
}
