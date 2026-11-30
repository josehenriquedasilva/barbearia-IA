import { PlanType } from "@prisma/client";

export interface PlanDetail {
  name: string;
  price: number;
  maxBarbers: number;
  description: string;
  features: string[];
  popular?: boolean;
}

export const PLAN_DETAILS: Record<PlanType, PlanDetail> = {
  BRONZE: {
    name: "Plano Solo",
    price: 89.9,
    maxBarbers: 1,
    description: "Ideal para barbeiro autônomo com agenda própria",
    features: [
      "1 barbeiro / agenda individual",
      "1 número de WhatsApp conectado com agendamento automático",
      "Suporte via e-mail",
    ],
  },
  SILVER: {
    name: "Plano Estúdio",
    price: 149.9,
    maxBarbers: 3,
    description: "Para barbearias pequenas com até 3 profissionais",
    features: [
      "Até 3 barbeiros cadastrados no mesmo painel",
      "1 número de WhatsApp conectado com agendamento automático",
      "Agenda por profissional e gestão de horários",
      "Suporte via WhatsApp",
    ],
    popular: true,
  },
  GOLD: {
    name: "Plano Equipe",
    price: 229.9,
    maxBarbers: 5,
    description: "Para barbearias com equipe de até 5 profissionais",
    features: [
      "Até 5 barbeiros cadastrados no mesmo painel",
      "Número de WhatsApp conectado para toda a equipe",
      "Gestão completa da equipe e agendamentos",
      "Suporte prioritário via WhatsApp",
    ],
  },
};
