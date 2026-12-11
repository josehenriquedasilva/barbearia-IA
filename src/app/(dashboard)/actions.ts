"use server";

import prisma from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import {
  sendWhatsAppMessage,
  setWebhookForInstance,
  setInstanceSettings,
  deletePilotStatusNumberAndWebhooks,
} from "@/lib/whatsApp";
import { SettingsPayload } from "@/types/types";
import bcrypt from "bcryptjs";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { formatTime } from "@/utils/formatters";
import { sendCredentialsEmail } from "@/lib/mail";

// -----------------------------------------------------------------------------
// TIPOS E HELPER DE INTEGRAÇÃO
// -----------------------------------------------------------------------------

interface PilotStatusItem {
  id?: string | number;
  whatsappNumberId?: string | number;
  numberId?: string | number;
  phone?: string | number;
  number?: string | number | { number?: string | number };
  instance?: {
    id?: string | number;
  };
}

// Helper padronizado para URL do Pilot Status
function getPilotStatusBaseUrl(): string {
  return process.env.PILOT_STATUS_NATIVE_URL || "";
}

function getWhatsAppApiKey(): string {
  return process.env.EVOLUTION_TENANT_KEY || "";
}

// Helper para buscar o ID do número cadastrado na conta do Pilot Status
async function findPilotStatusNumber(
  baseUrl: string,
  apiKey: string,
  cleanNumber: string,
) {
  try {
    const listRes = await fetch(`${baseUrl}/numbers`, {
      headers: { "x-api-key": apiKey },
      cache: "no-store",
    });

    if (listRes.ok) {
      const numbersList = await listRes.json();
      const items: PilotStatusItem[] = Array.isArray(numbersList)
        ? numbersList
        : numbersList.data || numbersList.numbers || [];

      const found = items.find((item) => {
        const rawPhone =
          typeof item.number === "object"
            ? item.number?.number
            : item.number || item.phone || "";

        const itemPhone = String(rawPhone || "").replace(/\D/g, "");
        return (
          itemPhone.length > 0 &&
          (itemPhone.includes(cleanNumber) || cleanNumber.includes(itemPhone))
        );
      });

      if (found) {
        return {
          numberId: found.id || found.whatsappNumberId || found.numberId,
          instanceId: found.instance?.id || found.id,
        };
      }
    }
  } catch (e) {
    console.error("Erro ao buscar números no Pilot Status:", e);
  }
  return null;
}

// Helper interno para desconectar da API do Pilot Status
async function logoutWhatsAppInstance(instanceId: string): Promise<boolean> {
  try {
    const baseUrl = getPilotStatusBaseUrl();
    const apiKey = getWhatsAppApiKey();

    if (!apiKey || !instanceId) return false;

    const response = await fetch(`${baseUrl}/numbers/${instanceId}/logout`, {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "Content-Type": "application/json",
      },
    });

    return response.ok;
  } catch (error) {
    console.error("Erro ao desconectar no Pilot Status:", error);
    return false;
  }
}

// -----------------------------------------------------------------------------
// ACTIONS DE GERENCIAMENTO DA EQUIPE E CONTA
// -----------------------------------------------------------------------------

export async function getBarbersAction() {
  const user = await getSessionUser();
  if (!user) return [];

  return await prisma.barber.findMany({
    where: { shopId: user.shopId },
    select: { id: true, name: true, email: true, role: true },
    orderBy: { name: "asc" },
  });
}

export async function createBarberAction(data: {
  name: string;
  email: string;
  password: string;
}) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return { success: false, error: "Acesso não autorizado." };
  }

  if (data.name.length < 4) {
    return { success: false, error: "Nome de usuário muito curto." };
  } else if (!data.email.includes("@")) {
    return { success: false, error: "Email inválido." };
  } else if (data.password.length < 6) {
    return {
      success: false,
      error: "A senha deve ter no mínimo 6 caracteres.",
    };
  }

  try {
    const hashedPassword = await bcrypt.hash(data.password, 10);
    const trimmedEmail = data.email.trim().toLowerCase();

    const newBarber = await prisma.barber.create({
      data: {
        name: data.name,
        email: trimmedEmail,
        password: hashedPassword,
        role: "BARBER",
        shopId: user.shopId,
      },
    });

    const shop = await prisma.shop.findUnique({
      where: { id: user.shopId },
      select: { name: true },
    });

    await sendCredentialsEmail({
      to: trimmedEmail,
      name: newBarber.name,
      email: trimmedEmail,
      password: data.password,
      shopName: shop?.name || "Barbearia",
      isNewBarber: true,
    });

    revalidatePath("/dashboard");
    return { success: true };
  } catch (error) {
    console.error("Erro ao criar barbeiro:", error);
    return { success: false, error: "Erro ao cadastrar barbeiro." };
  }
}

export async function logout() {
  const cookieStore = await cookies();
  cookieStore.delete("auth_token");
  redirect("/login");
}

// -----------------------------------------------------------------------------
// ACTIONS DE AGENDAMENTOS E CALENDÁRIO
// -----------------------------------------------------------------------------

export async function updateAppointmentsStatusAction() {
  const user = await getSessionUser();
  if (!user) return { success: false, error: "Não autenticado." };

  try {
    const now = new Date();

    await prisma.appointment.updateMany({
      where: {
        shopId: user.shopId,
        status: "CONFIRMED",
        endTime: { lt: now },
      },
      data: { status: "COMPLETED" },
    });

    revalidatePath("/dashboard");
    return { success: true };
  } catch (error) {
    console.error("Erro ao atualizar status:", error);
    return { success: false, error: "Erro ao atualizar agendamentos." };
  }
}

export async function createManualAppointmentAction(data: {
  barberId: number | string;
  date: string;
  time: string;
  serviceId: number | string;
  clientName: string;
}) {
  const user = await getSessionUser();
  if (!user) {
    return { success: false, error: "Não autenticado." };
  }

  const trimmedName = data.clientName.trim();
  if (!trimmedName) {
    return { success: false, error: "Informe o nome do cliente." };
  }

  const timeMatch = /^(\d{2}):(\d{2})$/.exec(data.time);
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(data.date);
  if (!timeMatch || !dateMatch) {
    return { success: false, error: "Data ou horário inválido." };
  }

  const barberIdNum = user.role === "ADMIN" ? Number(data.barberId) : user.id;
  const serviceIdNum = Number(data.serviceId);

  try {
    const barber = await prisma.barber.findFirst({
      where: { id: barberIdNum, shopId: user.shopId },
      select: { id: true },
    });

    if (!barber) {
      return { success: false, error: "Barbeiro não encontrado." };
    }

    const service = await prisma.service.findFirst({
      where: { id: serviceIdNum, shopId: user.shopId, active: true },
      select: { id: true, durationMinutes: true },
    });

    if (!service) {
      return { success: false, error: "Serviço não encontrado ou inativo." };
    }

    const [year, month, day] = data.date.split("-").map(Number);
    const [hours, minutes] = data.time.split(":").map(Number);

    const startTime = new Date(
      `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}T${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:00-03:00`,
    );

    if (Number.isNaN(startTime.getTime())) {
      return { success: false, error: "Horário inválido." };
    }

    if (startTime.getTime() < Date.now()) {
      return {
        success: false,
        error: "Não é possível agendar para um horário que já passou.",
      };
    }

    const endTime = new Date(
      startTime.getTime() + service.durationMinutes * 60 * 1000,
    );

    const conflictingAppointment = await prisma.appointment.findFirst({
      where: {
        shopId: user.shopId,
        barberId: barber.id,
        status: { not: "CANCELED" },
        startTime: { lt: endTime },
        endTime: { gt: startTime },
      },
      select: { id: true },
    });

    if (conflictingAppointment) {
      return {
        success: false,
        error: "Já existe um agendamento nesse horário para este barbeiro.",
      };
    }

    await prisma.appointment.create({
      data: {
        shopId: user.shopId,
        barberId: barber.id,
        serviceId: service.id,
        clientName: trimmedName,
        clientPhone: "",
        startTime,
        endTime,
        status: "CONFIRMED",
      },
    });

    revalidatePath("/dashboard");
    return { success: true };
  } catch (error) {
    console.error("Erro ao criar agendamento manual:", error);
    return {
      success: false,
      error: "Não foi possível criar o agendamento manual.",
    };
  }
}

export async function cancelManualAppointmentAction(appointmentId: number) {
  const user = await getSessionUser();
  if (!user) {
    return { success: false, error: "Não autenticado." };
  }

  try {
    const app = await prisma.appointment.findFirst({
      where: { id: appointmentId, shopId: user.shopId },
      select: { id: true, clientPhone: true },
    });

    if (!app) {
      return { success: false, error: "Agendamento não encontrado." };
    }

    await prisma.appointment.update({
      where: { id: appointmentId },
      data: {
        status: "CANCELED",
        cancelReason: "Cancelado manualmente",
      },
    });

    revalidatePath("/dashboard");
    return { success: true };
  } catch (error) {
    console.error("Erro ao cancelar agendamento manual:", error);
    return {
      success: false,
      error: "Não foi possível cancelar o agendamento manual.",
    };
  }
}

export async function cancelAppointmentAction(
  appointmentId: number,
  reason: string,
) {
  const user = await getSessionUser();
  if (!user) return { success: false, error: "Não autenticado." };

  try {
    const app = await prisma.appointment.findFirst({
      where: { id: appointmentId, shopId: user.shopId },
      include: { service: true, barber: true, shop: true },
    });

    if (!app) {
      return { success: false, error: "Agendamento não encontrado." };
    }

    await prisma.appointment.update({
      where: { id: appointmentId },
      data: { status: "CANCELED", cancelReason: reason },
    });

    const message = `Olá *${app.clientName}*, infelizmente seu agendamento para o dia ${app.startTime.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })} às ${formatTime(app.startTime)} foi *cancelado* pela barbearia.\n\n*Motivo:* ${reason}.\n\nDeseja reagendar para outro horário?`;

    const instanceName = app.shop.whatsappInstance || app.shop.slug;
    const clientPhoneClean = app.clientPhone
      .replace(/\D/g, "")
      .replace(/^55/, "");

    await sendWhatsAppMessage(instanceName, app.clientPhone, message, {
      buttons: [
        {
          type: "reply",
          id: "cancel_rebook",
          displayText: "Ver horários",
        },
        {
          type: "reply",
          id: "cancel_ok",
          displayText: "Entendido",
        },
      ],
    });

    await prisma.chatMessage.deleteMany({
      where: {
        shopId: user.shopId,
        clientPhone: clientPhoneClean,
        role: "state",
      },
    });

    await prisma.chatMessage.create({
      data: {
        role: "state",
        content: JSON.stringify({
          step: "AFTER_CANCEL_PROMPT",
          serviceId: app.serviceId,
          barberId: app.barberId,
          clientName: app.clientName,
        }),
        shopId: user.shopId,
        clientPhone: clientPhoneClean,
        processed: true,
      },
    });

    await prisma.chatMessage.create({
      data: {
        role: "model",
        content: message,
        shopId: user.shopId,
        clientPhone: clientPhoneClean,
        processed: true,
      },
    });

    revalidatePath("/dashboard");
    return { success: true };
  } catch (error) {
    console.error("Erro ao cancelar agendamento:", error);
    return { success: false, error: "Não foi possível cancelar." };
  }
}

export async function updateClosedDays(
  days: { date: string; reason?: string }[],
) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return { success: false, error: "Acesso não autorizado." };
  }

  const shopId = user.shopId;

  try {
    const notificationsToSend: Array<{
      clientName: string;
      clientPhone: string;
      startTime: Date;
      serviceId: number;
      barberId: number;
      reason?: string;
    }> = [];

    let instanceName = "";

    await prisma.$transaction(async (tx) => {
      const shop = await tx.shop.findUnique({
        where: { id: shopId },
        select: { slug: true, whatsappInstance: true },
      });
      instanceName = shop?.whatsappInstance || shop?.slug || "";

      await tx.closedDay.deleteMany({ where: { shopId } });
      await tx.closedDay.createMany({
        data: days.map((d) => ({
          shopId,
          date: d.date,
          reason: d.reason || "Não informado",
        })),
      });

      for (const day of days) {
        const [year, month, dayNum] = day.date.split("-").map(Number);
        const startOfDay = new Date(year, month - 1, dayNum, 0, 0, 0, 0);
        const endOfDay = new Date(year, month - 1, dayNum, 23, 59, 59, 999);

        const affectedApps = await tx.appointment.findMany({
          where: {
            shopId,
            startTime: { gte: startOfDay, lte: endOfDay },
            status: { not: "CANCELED" },
          },
        });

        for (const app of affectedApps) {
          const reasonText = day.reason || "Não informado";

          await tx.appointment.update({
            where: { id: app.id },
            data: {
              status: "CANCELED",
              cancelReason: `Dia fechado: ${reasonText}`,
            },
          });

          notificationsToSend.push({
            clientName: app.clientName,
            clientPhone: app.clientPhone,
            startTime: app.startTime,
            serviceId: app.serviceId,
            barberId: app.barberId,
            reason: day.reason,
          });
        }
      }
    });

    for (const notify of notificationsToSend) {
      const dateFormatted = notify.startTime.toLocaleDateString("pt-BR", {
        timeZone: "America/Sao_Paulo",
      });
      const timeFormatted = formatTime(notify.startTime);
      const reasonText = notify.reason || "Não informado";

      const msg = `Olá *${notify.clientName}*, infelizmente seu agendamento para o dia ${dateFormatted} às ${timeFormatted} foi *cancelado* pois a barbearia estará *fechada* nesta data.\n\n*Motivo:* ${reasonText}.\n\nDeseja reagendar para outro dia?`;

      const clientPhoneClean = notify.clientPhone
        .replace(/\D/g, "")
        .replace(/^55/, "");

      try {
        await sendWhatsAppMessage(instanceName, notify.clientPhone, msg, {
          buttons: [
            {
              type: "reply",
              id: "cancel_rebook",
              displayText: "Ver horários",
            },
            {
              type: "reply",
              id: "cancel_ok",
              displayText: "Entendido",
            },
          ],
        });

        await prisma.chatMessage.deleteMany({
          where: {
            shopId,
            clientPhone: clientPhoneClean,
            role: "state",
          },
        });

        await prisma.chatMessage.create({
          data: {
            role: "state",
            content: JSON.stringify({
              step: "AFTER_CANCEL_PROMPT",
              serviceId: notify.serviceId,
              barberId: notify.barberId,
              clientName: notify.clientName,
            }),
            shopId,
            clientPhone: clientPhoneClean,
            processed: true,
          },
        });

        await prisma.chatMessage.create({
          data: {
            role: "model",
            content: msg,
            shopId,
            clientPhone: clientPhoneClean,
            processed: true,
          },
        });
      } catch (err) {
        console.error("Erro ao enviar WhatsApp nos dias fechados:", err);
      }
    }

    revalidatePath("/dashboard");
    return { success: true };
  } catch (error) {
    console.error("Erro ao atualizar dias fechados:", error);
    return {
      success: false,
      error: "Não foi possível salvar os dias fechados.",
    };
  }
}

// -----------------------------------------------------------------------------
// ACTIONS DE CONFIGURAÇÃO DA LOJA E SERVIÇOS
// -----------------------------------------------------------------------------

export async function updateServicesAction(payload: SettingsPayload) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return { success: false, error: "Acesso não autorizado." };
  }

  const shopId = user.shopId;

  try {
    const notificationsToSend: Array<{
      clientName: string;
      clientPhone: string;
      serviceName: string;
      startTime: Date;
    }> = [];

    let instanceName = "";

    await prisma.$transaction(async (tx) => {
      const shop = await tx.shop.findUnique({
        where: { id: shopId },
        select: { slug: true, whatsappInstance: true },
      });
      instanceName = shop?.whatsappInstance || shop?.slug || "";

      await tx.shop.update({
        where: { id: shopId },
        data: {
          openingTime: payload.openingTime,
          closingTime: payload.closingTime,
          hasDayOff: payload.hasDayOff,
          dayOff: payload.dayOff,
          isClosedSunday: payload.isClosedSunday,
          openingSunday: payload.openingSunday,
          closingSunday: payload.closingSunday,
          hasLunchBreak: payload.hasLunchBreak,
          lunchStart: payload.lunchStart,
          lunchEnd: payload.lunchEnd,
        },
      });

      const currentServices = await tx.service.findMany({
        where: { shopId, active: true },
      });

      const incomingIds = payload.services
        .map((s) => s.id)
        .filter((id) => id < 1700000000000); // Apenas IDs reais do banco

      const toDeactivate = currentServices.filter(
        (s) => !incomingIds.includes(s.id),
      );

      for (const service of toDeactivate) {
        await tx.service.update({
          where: { id: service.id },
          data: { active: false, disableAt: new Date() },
        });

        const appointmentsToNotify = await tx.appointment.findMany({
          where: {
            serviceId: service.id,
            startTime: { gte: new Date() },
            status: "CONFIRMED",
          },
        });

        for (const app of appointmentsToNotify) {
          await tx.appointment.update({
            where: { id: app.id },
            data: {
              status: "CANCELED",
              cancelReason: `Serviço "${service.name}" descontinuado.`,
            },
          });

          notificationsToSend.push({
            clientName: app.clientName,
            clientPhone: app.clientPhone,
            serviceName: service.name,
            startTime: app.startTime,
          });
        }
      }

      for (const s of payload.services) {
        const isNew = s.id > 1700000000000;

        if (isNew) {
          await tx.service.create({
            data: {
              name: s.name,
              price: s.price,
              durationMinutes: s.duration,
              shopId: shopId,
              active: true,
            },
          });
        } else {
          const exists = await tx.service.findUnique({ where: { id: s.id } });
          if (exists) {
            await tx.service.update({
              where: { id: s.id },
              data: {
                name: s.name,
                price: s.price,
                durationMinutes: s.duration,
                active: true,
                disableAt: null,
              },
            });
          } else {
            await tx.service.create({
              data: {
                name: s.name,
                price: s.price,
                durationMinutes: s.duration,
                shopId: shopId,
                active: true,
              },
            });
          }
        }
      }
    });

    for (const notify of notificationsToSend) {
      const msg = `Olá *${notify.clientName}*, informamos que o serviço *${notify.serviceName}* não está mais disponível em nossa unidade. Por este motivo, seu agendamento para o dia ${notify.startTime.toLocaleDateString("pt-BR")} foi cancelado. Por favor, verifique nossos outros serviços disponíveis enviando uma mensagem por aqui.`;

      try {
        await sendWhatsAppMessage(instanceName, notify.clientPhone, msg);

        const clientPhoneClean = notify.clientPhone
          .replace(/\D/g, "")
          .replace(/^55/, "");

        await prisma.chatMessage.create({
          data: {
            role: "model",
            content: msg,
            shopId: shopId,
            clientPhone: clientPhoneClean,
          },
        });
      } catch (err) {
        console.error("Erro ao enviar notificação WhatsApp:", err);
      }
    }

    const freshServices = await prisma.service.findMany({
      where: { shopId, active: true },
    });

    const mappedServices = freshServices.map((s) => ({
      id: s.id,
      name: s.name,
      price: Number(s.price),
      duration: s.durationMinutes,
    }));

    revalidatePath("/dashboard");
    return { success: true, services: mappedServices };
  } catch (error) {
    console.error("Erro ao atualizar serviços:", error);
    return { success: false, error: "Erro ao salvar configurações." };
  }
}

export async function updateShopPhoneAction(newPhone: string) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return { success: false, error: "Acesso não autorizado." };
  }

  try {
    let cleanNumber = newPhone.replace(/\D/g, "");

    if (
      cleanNumber.startsWith("55") &&
      (cleanNumber.length === 12 || cleanNumber.length === 13)
    ) {
      cleanNumber = cleanNumber.substring(2);
    }

    if (cleanNumber.length < 10 || cleanNumber.length > 11) {
      return {
        success: false,
        error: "Por favor, insira um número de WhatsApp válido com DDD.",
      };
    }

    const shop = await prisma.shop.findUnique({
      where: { id: user.shopId },
      select: {
        phone: true,
        whatsappNumberId: true,
        whatsappInstance: true,
      },
    });

    if (shop?.phone === cleanNumber) {
      return { success: true };
    }

    const hasNumberId = !!shop?.whatsappNumberId;
    const hasInstanceId = !!shop?.whatsappInstance;

    if (hasNumberId || hasInstanceId) {
      const baseUrl = process.env.PILOT_STATUS_NATIVE_URL;
      const apiKey = process.env.EVOLUTION_TENANT_KEY;

      if (baseUrl && apiKey) {
        await deletePilotStatusNumberAndWebhooks({
          baseUrl,
          apiKey,
          numberId: shop?.whatsappNumberId,
          instanceId: shop?.whatsappInstance,
        });
      }
    }

    await prisma.shop.update({
      where: { id: user.shopId },
      data: {
        phone: cleanNumber,
        whatsappInstance: null,
        whatsappNumberId: null,
        whatsappToken: null,
      },
    });

    revalidatePath("/dashboard");
    return { success: true };
  } catch (error) {
    return {
      success: false,
      error: `Erro interno ao salvar o novo número.${error}`,
    };
  }
}

// -----------------------------------------------------------------------------
// ACTIONS DE INTEGRAÇÃO COM WHATSAPP / PILOT STATUS
// -----------------------------------------------------------------------------

export async function getPairingCodeAction(phoneNumber: string) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return { success: false, error: "Acesso não autorizado." };
  }

  const shopId = user.shopId;

  try {
    const shop = await prisma.shop.findUnique({
      where: { id: shopId },
      select: {
        name: true,
        slug: true,
        whatsappInstance: true,
        subscriptionStatus: true,
        subscriptionEnd: true,
      },
    });

    if (!shop) {
      return { success: false, error: "Barbearia não encontrada." };
    }

    const isExpired =
      shop.subscriptionStatus === "EXPIRED" ||
      (shop.subscriptionEnd && new Date(shop.subscriptionEnd) < new Date());

    if (isExpired) {
      if (shop.whatsappInstance) {
        await logoutWhatsAppInstance(shop.whatsappInstance);
      }

      return {
        success: false,
        error:
          "Sua assinatura/período de teste expirou. Renove seu plano para conectar a IA.",
      };
    }

    let cleanNumber = phoneNumber.replace(/\D/g, "");
    if (!cleanNumber.startsWith("55")) cleanNumber = `55${cleanNumber}`;
    const formattedPhone = `+${cleanNumber}`;

    const baseUrl = getPilotStatusBaseUrl();
    const apiKey = getWhatsAppApiKey();

    if (!apiKey) {
      return {
        success: false,
        error: "Chave API de integração não configurada.",
      };
    }

    let numberDetails = await findPilotStatusNumber(
      baseUrl,
      apiKey,
      cleanNumber,
    );

    let targetNumberId: string | number | null =
      numberDetails?.numberId ?? null;
    let targetInstanceId: string | number | null =
      numberDetails?.instanceId ?? null;

    let initialQrCode: string | null = null;
    let initialPairingCode: string | null = null;

    const shopDisplayName = shop.name || shop.slug || "Barbearia";

    if (!targetNumberId || !targetInstanceId) {
      const createRes = await fetch(`${baseUrl}/numbers`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": apiKey,
        },
        body: JSON.stringify({
          name: shopDisplayName,
          number: formattedPhone,
        }),
      });

      const createData = await createRes.json();

      if (!createRes.ok) {
        const errMsg =
          createData.message ||
          createData.error ||
          `Erro HTTP ${createRes.status} ao criar número no Pilot Status.`;
        return { success: false, error: errMsg };
      }

      initialQrCode = createData.qrcodeBase64 || null;
      initialPairingCode = createData.pairingCode || null;

      numberDetails = await findPilotStatusNumber(baseUrl, apiKey, cleanNumber);

      const instanceObj = createData.instance || {};
      targetNumberId =
        numberDetails?.numberId ||
        createData.id ||
        createData.whatsappNumberId ||
        null;
      targetInstanceId =
        numberDetails?.instanceId || instanceObj.id || createData.id || null;
    }

    if (!targetInstanceId) {
      return {
        success: false,
        error:
          "Não foi possível obter um ID de instância válido no Pilot Status.",
      };
    }

    const connectRes = await fetch(
      `${baseUrl}/numbers/${targetInstanceId}/connect?number=${cleanNumber}`,
      {
        headers: { "x-api-key": apiKey },
        cache: "no-store",
      },
    );
    const connectData = await connectRes.json();

    const savedNumberId = targetNumberId ? String(targetNumberId) : null;
    const savedInstanceId = targetInstanceId ? String(targetInstanceId) : null;

    await prisma.shop.update({
      where: { id: shopId },
      data: {
        whatsappInstance: savedInstanceId,
        whatsappNumberId: savedNumberId,
        whatsappToken: cleanNumber,
      },
    });

    if (savedNumberId) {
      await setWebhookForInstance(
        baseUrl,
        apiKey,
        savedNumberId,
        shopDisplayName,
      );
    }

    if (savedNumberId) {
      await setInstanceSettings(baseUrl, apiKey, savedNumberId);
    }

    return {
      success: true,
      pairingCode:
        connectData.pairingCode ||
        connectData.code ||
        initialPairingCode ||
        null,
      qrcodeBase64:
        connectData.qrcodeBase64 || connectData.qrcode || initialQrCode || null,
      instanceId: String(targetInstanceId),
    };
  } catch {
    return {
      success: false,
      error: "Erro interno no servidor.",
    };
  }
}

export async function disconnectWhatsAppAction(instanceName: string) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return { success: false, error: "Acesso não autorizado." };
  }

  try {
    let numberId = instanceName;
    const shop = await prisma.shop.findUnique({
      where: { id: user.shopId },
      select: { whatsappInstance: true },
    });

    if (shop?.whatsappInstance) {
      numberId = shop.whatsappInstance;
    }

    const success = await logoutWhatsAppInstance(numberId);

    if (!success) {
      return {
        success: false,
        error: "Falha ao desconectar no provedor.",
      };
    }

    await new Promise((res) => setTimeout(res, 2000));

    revalidatePath("/dashboard");
    return { success: true };
  } catch (error) {
    console.error("Erro ao desconectar WhatsApp:", error);
    return {
      success: false,
      error: "Erro interno no servidor ao tentar desconectar.",
    };
  }
}

export async function checkWhatsAppStatusAction() {
  const user = await getSessionUser();
  if (!user) {
    return { connected: false, state: "CLOSE" };
  }

  try {
    const shop = await prisma.shop.findUnique({
      where: { id: user.shopId },
      select: { whatsappInstance: true, whatsappToken: true },
    });

    if (!shop || (!shop.whatsappInstance && !shop.whatsappToken)) {
      return { connected: false, state: "CLOSE" };
    }

    const targetId = shop.whatsappInstance || shop.whatsappToken;
    const baseUrl = getPilotStatusBaseUrl();
    const apiKey = getWhatsAppApiKey();

    if (!apiKey) {
      return { connected: false, state: "CLOSE" };
    }

    const response = await fetch(`${baseUrl}/numbers/${targetId}/status`, {
      method: "GET",
      headers: {
        "x-api-key": apiKey,
      },
      cache: "no-store",
    });

    if (!response.ok) {
      return { connected: false, state: "CLOSE" };
    }

    const data = await response.json();
    const stateUpper = String(data.state || data.status || "").toUpperCase();
    const isConnected =
      stateUpper === "OPEN" ||
      stateUpper === "CONNECTED" ||
      data.connected === true;

    return {
      connected: isConnected,
      state: isConnected ? "OPEN" : stateUpper || "CLOSE",
    };
  } catch (error) {
    console.error("Erro ao verificar status na Pilot Status:", error);
    return { connected: false, state: "CLOSE" };
  }
}
