import { PlanType } from "@prisma/client";

export const PLAN_LIMITS = {
  [PlanType.BRONZE]: {
    maxBarbers: 1,
    maxServices: 8,
    label: "Solo (Bronze)",
  },
  [PlanType.SILVER]: {
    maxBarbers: 3,
    maxServices: 16,
    label: "Estúdio (Prata)",
  },
  [PlanType.GOLD]: {
    maxBarbers: 5,
    maxServices: 30,
    label: "Equipe (Ouro)",
  },
} as const;

export function canAddMore(currentCount: number, limit: number) {
  return currentCount < limit;
}