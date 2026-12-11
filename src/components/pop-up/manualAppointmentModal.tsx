"use client";

import { ManualAppointmentModalProps } from "@/types/types";
import { useEffect, useMemo, useState } from "react";
import {
  BiCalendarPlus,
  BiCheckCircle,
  BiInfoCircle,
  BiLoaderAlt,
  BiUser,
  BiX,
} from "react-icons/bi";
import { BsScissors } from "react-icons/bs";

type AppointmentStatus = "CONFIRMED" | "COMPLETED" | "CANCELED" | string;

interface ShopScheduleConfig {
  openingTime?: string;
  closingTime?: string;
  hasDayOff?: boolean;
  dayOff?: string | null;
  isClosedSunday?: boolean;
  openingSunday?: string | null;
  closingSunday?: string | null;
  hasLunchBreak?: boolean;
  lunchStart?: string | null;
  lunchEnd?: string | null;
  closedDays?: Array<{ date: string; reason?: string | null }>;
}

interface ExistingAppointmentSlot {
  startTime: string | Date;
  endTime: string | Date;
  status?: AppointmentStatus;
}

interface ExtendedManualAppointmentModalProps extends ManualAppointmentModalProps {
  shopConfig?: ShopScheduleConfig;
  existingAppointments?: ExistingAppointmentSlot[];
  barberName?: string;
  currentUserId?: number;
}

const CLEANING_BUFFER_MINUTES = 10;
const SLOT_STEP_MINUTES = 15;

function parseTimeToMinutes(timeStr?: string | null): number | null {
  if (!timeStr) return null;
  const match = /^(\d{2}):(\d{2})$/.exec(timeStr.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
}

function formatMinutesToTime(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, totalMinutes));
  const hours = Math.floor(clamped / 60);
  const minutes = clamped % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

function getCurrentFullHourInputValue(date: Date = new Date()): string {
  return `${String(date.getHours()).padStart(2, "0")}:00`;
}

function alignUpToStep(minutes: number, step: number): number {
  return Math.ceil(minutes / step) * step;
}

function formatDateToInputValue(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(
    2,
    "0",
  )}-${String(date.getDate()).padStart(2, "0")}`;
}

function parseDateInputToLocal(dateStr: string): Date {
  const [year, month, day] = dateStr.split("-").map(Number);
  return new Date(year, (month || 1) - 1, day || 1, 12, 0, 0, 0);
}

function buildLocalDateTime(dateStr: string, timeStr: string): Date | null {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(timeStr);
  if (!dateMatch || !timeMatch) return null;

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hours = Number(timeMatch[1]);
  const minutes = Number(timeMatch[2]);

  const dt = new Date(year, month - 1, day, hours, minutes, 0, 0);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

const WEEKDAY_NAMES = [
  "DOMINGO",
  "SEGUNDA",
  "TERCA",
  "QUARTA",
  "QUINTA",
  "SEXTA",
  "SABADO",
];

function computeAvailableSlots(params: {
  dateStr: string;
  durationMinutes: number;
  shopConfig?: ShopScheduleConfig;
  existingAppointments?: ExistingAppointmentSlot[];
}): string[] {
  const {
    dateStr,
    durationMinutes,
    shopConfig,
    existingAppointments = [],
  } = params;

  if (!dateStr || durationMinutes <= 0) return [];

  const dateObj = parseDateInputToLocal(dateStr);
  if (Number.isNaN(dateObj.getTime())) return [];

  const now = new Date();
  const todayStr = formatDateToInputValue(now);

  if (dateStr < todayStr) {
    return [];
  }

  const isExplicitlyClosed = shopConfig?.closedDays?.some(
    (d) => d.date === dateStr,
  );
  if (isExplicitlyClosed) return [];

  const dayOfWeek = dateObj.getDay();

  if (dayOfWeek === 0 && shopConfig?.isClosedSunday) {
    return [];
  }

  if (shopConfig?.hasDayOff && shopConfig.dayOff) {
    const normalizedDayOff = shopConfig.dayOff
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toUpperCase();
    const currentWeekday = WEEKDAY_NAMES[dayOfWeek];
    if (normalizedDayOff.includes(currentWeekday)) {
      return [];
    }
  }

  const openStr =
    dayOfWeek === 0 && shopConfig?.openingSunday
      ? shopConfig.openingSunday
      : shopConfig?.openingTime || "09:00";
  const closeStr =
    dayOfWeek === 0 && shopConfig?.closingSunday
      ? shopConfig.closingSunday
      : shopConfig?.closingTime || "19:00";

  const openMinutes = parseTimeToMinutes(openStr) ?? 9 * 60;
  const closeMinutes = parseTimeToMinutes(closeStr) ?? 19 * 60;

  if (closeMinutes <= openMinutes) return [];

  const lunchStart = shopConfig?.hasLunchBreak
    ? parseTimeToMinutes(shopConfig.lunchStart)
    : null;
  const lunchEnd = shopConfig?.hasLunchBreak
    ? parseTimeToMinutes(shopConfig.lunchEnd)
    : null;

  const blockingAppointments = existingAppointments
    .filter((app) => app.status === "CONFIRMED" || app.status === "COMPLETED")
    .map((app) => {
      const start = new Date(app.startTime);
      const end = new Date(app.endTime);
      const appDateStr = formatDateToInputValue(start);
      if (appDateStr !== dateStr) return null;

      const startMin = start.getHours() * 60 + start.getMinutes();
      const endMin =
        end.getHours() * 60 + end.getMinutes() + CLEANING_BUFFER_MINUTES;

      return { startMin, endMin };
    })
    .filter((item): item is { startMin: number; endMin: number } =>
      Boolean(item),
    )
    .sort((a, b) => a.startMin - b.startMin);

  let cursor = alignUpToStep(openMinutes, SLOT_STEP_MINUTES);

  if (dateStr === todayStr) {
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    const nextSlotMinutes = alignUpToStep(nowMinutes, SLOT_STEP_MINUTES);
    cursor = Math.max(cursor, nextSlotMinutes);
  }

  const slots: string[] = [];
  const blockSize = durationMinutes + CLEANING_BUFFER_MINUTES;

  while (cursor + durationMinutes <= closeMinutes) {
    const candidateEndWithBuffer = cursor + blockSize;

    if (
      lunchStart !== null &&
      lunchEnd !== null &&
      lunchEnd > lunchStart &&
      cursor < lunchEnd &&
      candidateEndWithBuffer > lunchStart
    ) {
      cursor = alignUpToStep(lunchEnd, SLOT_STEP_MINUTES);
      continue;
    }

    const overlapping = blockingAppointments.find(
      (appt) => cursor < appt.endMin && candidateEndWithBuffer > appt.startMin,
    );

    if (overlapping) {
      cursor = alignUpToStep(overlapping.endMin, SLOT_STEP_MINUTES);
      continue;
    }

    slots.push(formatMinutesToTime(cursor));
    cursor += SLOT_STEP_MINUTES;
  }

  return slots;
}

export default function ManualAppointmentModal({
  isOpen,
  onClose,
  selectedDate,
  barberId,
  barberName,
  currentUserId,
  shopId,
  services,
  shopConfig,
  existingAppointments,
  onSuccess,
  onCreateManualAppointment,
}: ExtendedManualAppointmentModalProps) {
  const todayStr = formatDateToInputValue(new Date());

  const [clientName, setClientName] = useState("");
  const [dateInput, setDateInput] = useState(() => {
    const initial = formatDateToInputValue(selectedDate);
    return initial < todayStr ? todayStr : initial;
  });
  const [selectedServiceId, setSelectedServiceId] = useState<string>(
    services[0] ? String(services[0].id) : "",
  );
  const [customTimeMode, setCustomTimeMode] = useState(false);
  const [time, setTime] = useState(() =>
    getCurrentFullHourInputValue(new Date()),
  );
  const [isLoading, setIsLoading] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [confirmedSummary, setConfirmedSummary] = useState<{
    clientName: string;
    dateBr: string;
    time: string;
    serviceName: string;
  } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isBookingForOtherBarber =
    currentUserId !== undefined && Number(barberId) !== Number(currentUserId);

  useEffect(() => {
    if (!isOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [isOpen]);

  const selectedService = useMemo(
    () =>
      services.find((s) => String(s.id) === String(selectedServiceId)) ||
      services[0],
    [services, selectedServiceId],
  );

  const durationValue = selectedService?.duration ?? 30;

  const availableSlots = useMemo(
    () =>
      computeAvailableSlots({
        dateStr: dateInput,
        durationMinutes: durationValue,
        shopConfig,
        existingAppointments,
      }),
    [dateInput, durationValue, shopConfig, existingAppointments],
  );

  const effectiveTime = customTimeMode
    ? time
    : availableSlots.includes(time)
      ? time
      : availableSlots[0] || "";

  const getSuggestedManualTime = () => {
    const now = new Date();
    const currentToday = formatDateToInputValue(now);
    if (dateInput === currentToday) {
      return getCurrentFullHourInputValue(now);
    }
    return availableSlots[0] || shopConfig?.openingTime || "09:00";
  };

  if (!isOpen) return null;

  const formattedDateBr = dateInput
    ? parseDateInputToLocal(dateInput).toLocaleDateString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      })
    : "";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    const currentTodayStr = formatDateToInputValue(new Date());

    if (!clientName.trim()) {
      setErrorMessage("Informe o nome do cliente.");
      return;
    }

    if (!dateInput) {
      setErrorMessage("Escolha a data do agendamento.");
      return;
    }

    if (dateInput < currentTodayStr) {
      setErrorMessage("Não é possível agendar em datas que já passaram.");
      return;
    }

    if (!effectiveTime) {
      setErrorMessage("Escolha ou informe o horário do agendamento.");
      return;
    }

    const chosenDateTime = buildLocalDateTime(dateInput, effectiveTime);
    if (!chosenDateTime) {
      setErrorMessage("Data ou horário inválido.");
      return;
    }

    if (chosenDateTime.getTime() < Date.now()) {
      setErrorMessage("Não é possível agendar para um horário que já passou.");
      return;
    }

    if (!selectedService) {
      setErrorMessage("Selecione um serviço.");
      return;
    }

    setIsLoading(true);
    try {
      const trimmedClient = clientName.trim();
      const result = await onCreateManualAppointment({
        barberId,
        shopId,
        date: dateInput,
        time: effectiveTime,
        serviceId: selectedService.id,
        clientName: trimmedClient,
      });

      if (result.success) {
        setConfirmedSummary({
          clientName: trimmedClient,
          dateBr: formattedDateBr,
          time: effectiveTime,
          serviceName: selectedService.name,
        });
        setClientName("");
        setShowSuccess(true);
        onSuccess?.();

        setTimeout(() => {
          setShowSuccess(false);
          setConfirmedSummary(null);
          onClose();
        }, 1400);
      } else {
        setErrorMessage(
          result.error || "Não foi possível criar o agendamento.",
        );
      }
    } catch {
      setErrorMessage("Erro inesperado ao salvar o agendamento.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-black/75 backdrop-blur-[2px] z-50 flex items-center justify-center p-3 sm:p-4 overscroll-contain"
      onClick={() => {
        if (!isLoading && !showSuccess) onClose();
      }}
    >
      <div
        className="bg-neutral-900 rounded-2xl sm:rounded-xl border border-neutral-800 w-full max-w-md max-h-[88dvh] flex flex-col overflow-hidden shadow-2xl my-auto relative"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Overlay de Confirmação */}
        {showSuccess && (
          <div className="absolute inset-0 bg-neutral-900/95 z-50 flex flex-col items-center justify-center p-6 text-center animate-in fade-in duration-300">
            <div className="bg-emerald-500/15 border border-emerald-500/30 p-3.5 rounded-full mb-3">
              <BiCheckCircle className="w-14 h-14 text-emerald-400 animate-bounce" />
            </div>
            <h3 className="text-xl font-bold text-neutral-50">
              Agendado com Sucesso!
            </h3>
            {confirmedSummary && (
              <div className="mt-3 bg-neutral-800/70 border border-neutral-700/80 rounded-xl px-4 py-3 text-xs text-neutral-300 space-y-1 w-full max-w-xs">
                <p className="font-semibold text-neutral-100 text-sm">
                  {confirmedSummary.clientName}
                </p>
                <p>
                  {confirmedSummary.serviceName} •{" "}
                  <span className="text-amber-400 font-semibold">
                    {confirmedSummary.dateBr} às {confirmedSummary.time}
                  </span>
                </p>
                {isBookingForOtherBarber && barberName && (
                  <p className="text-neutral-400 pt-0.5">
                    Profissional:{" "}
                    <span className="text-neutral-200 font-medium">
                      {barberName}
                    </span>
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 sm:px-5 sm:py-4 border-b border-neutral-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="bg-amber-600/15 border border-amber-500/20 p-2 rounded-xl shrink-0">
              <BiCalendarPlus className="w-5 h-5 text-amber-500" />
            </div>
            <div className="min-w-0">
              <h3 className="text-neutral-50 text-base sm:text-lg font-bold truncate">
                Novo Agendamento
              </h3>
              <p className="text-neutral-400 text-xs truncate">
                Data:{" "}
                <span className="text-amber-400 font-semibold">
                  {formattedDateBr || "Selecione"}
                </span>
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isLoading || showSuccess}
            aria-label="Fechar modal"
            className="p-2 bg-neutral-800/70 hover:bg-neutral-800 rounded-xl transition-colors cursor-pointer disabled:opacity-50 shrink-0"
          >
            <BiX className="w-5 h-5 text-neutral-300" />
          </button>
        </div>

        {/* Form com rolagem interna */}
        <form
          onSubmit={handleSubmit}
          className="p-3.5 sm:p-5 space-y-3 sm:space-y-4 overflow-y-auto overscroll-contain"
        >
          {/* Aviso quando Admin agenda para outro barbeiro */}
          {isBookingForOtherBarber && (
            <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 flex items-start gap-2.5 text-xs">
              <BiInfoCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <p className="text-amber-200 leading-relaxed">
                Atenção: você está realizando este agendamento na agenda do
                barbeiro{" "}
                <span className="font-bold text-amber-400">
                  {barberName || "selecionado"}
                </span>
                .
              </p>
            </div>
          )}

          {errorMessage && (
            <div className="bg-red-900/25 border border-red-500/40 text-red-300 p-2.5 rounded-xl text-xs font-medium">
              {errorMessage}
            </div>
          )}

          {/* Nome do cliente */}
          <div>
            <label className="block text-neutral-300 text-xs uppercase font-bold tracking-wide mb-1">
              Nome do Cliente *
            </label>
            <div className="relative">
              <BiUser className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                placeholder="Ex: João Silva"
                className="w-full bg-neutral-800/70 border border-neutral-700 rounded-xl pl-10 pr-3.5 py-2.5 text-sm text-neutral-100 placeholder:text-neutral-500 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>
          </div>

          {/* Data e Serviço */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-neutral-300 text-xs uppercase font-bold tracking-wide mb-1">
                Data *
              </label>
              <input
                type="date"
                min={todayStr}
                value={dateInput}
                onChange={(e) => {
                  const nextDate = e.target.value;
                  if (nextDate && nextDate < todayStr) {
                    setDateInput(todayStr);
                    setErrorMessage(
                      "Não é possível escolher datas que já passaram.",
                    );
                    return;
                  }
                  setDateInput(nextDate);
                  setErrorMessage(null);
                }}
                className="w-full bg-neutral-800/70 border border-neutral-700 rounded-xl px-3.5 py-2.5 text-sm text-neutral-100 [color-scheme:dark] [&::-webkit-calendar-picker-indicator]:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div>
              <label className="block text-neutral-300 text-xs uppercase font-bold tracking-wide mb-1">
                Serviço *
              </label>
              <div className="relative">
                <BsScissors className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <select
                  value={selectedService ? String(selectedService.id) : ""}
                  onChange={(e) => setSelectedServiceId(e.target.value)}
                  className="w-full bg-neutral-800/70 border border-neutral-700 rounded-xl pl-10 pr-3 py-2.5 text-sm text-neutral-100 focus:outline-none focus:ring-2 focus:ring-amber-500 cursor-pointer"
                >
                  {services.map((service) => (
                    <option
                      key={service.id}
                      value={String(service.id)}
                      className="bg-neutral-900"
                    >
                      {service.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Horário: Sugestão de slots livres ou horário escolhido */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label className="block text-neutral-300 text-xs uppercase font-bold tracking-wide">
                {customTimeMode ? "Horário escolhido *" : "Horários livres *"}
              </label>
              <button
                type="button"
                onClick={() => {
                  setCustomTimeMode((prev) => {
                    const next = !prev;
                    if (next) {
                      setTime(getSuggestedManualTime());
                    }
                    return next;
                  });
                  setErrorMessage(null);
                }}
                className="text-xs font-medium text-amber-400 hover:text-amber-300 underline py-0.5 px-1 cursor-pointer"
              >
                {customTimeMode
                  ? "Ver slots sugeridos"
                  : "Digitar horário livre"}
              </button>
            </div>

            {customTimeMode ? (
              <input
                type="time"
                value={time}
                onChange={(e) => {
                  setTime(e.target.value);
                  setErrorMessage(null);
                }}
                className="w-full bg-neutral-800/70 border border-neutral-700 rounded-xl px-3.5 py-2.5 text-sm text-neutral-100 [color-scheme:dark] [&::-webkit-calendar-picker-indicator]:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            ) : availableSlots.length > 0 ? (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5 sm:gap-2 max-h-32 sm:max-h-40 overflow-y-auto p-1.5 bg-neutral-950/60 border border-neutral-800 rounded-xl">
                {availableSlots.map((slot) => {
                  const isSlotSelected = effectiveTime === slot;
                  return (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => {
                        setTime(slot);
                        setErrorMessage(null);
                      }}
                      className={`py-2 px-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                        isSlotSelected
                          ? "bg-amber-500 text-neutral-950 shadow-sm"
                          : "bg-neutral-800/80 text-neutral-200 hover:bg-neutral-700 active:scale-[0.98]"
                      }`}
                    >
                      {slot}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="bg-neutral-800/40 border border-neutral-800 rounded-xl p-3 text-xs text-neutral-300 flex items-center justify-between gap-2">
                <span>
                  Nenhum slot livre encontrado para esta data/duração.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setCustomTimeMode(true);
                    setTime(getSuggestedManualTime());
                    setErrorMessage(null);
                  }}
                  className="text-amber-400 hover:text-amber-300 font-semibold shrink-0 py-1 px-2 rounded-lg bg-amber-500/10 cursor-pointer"
                >
                  Digitar hora
                </button>
              </div>
            )}
          </div>

          {/* Valor e Duração automáticos */}
          {selectedService && (
            <div className="bg-neutral-800/50 border border-neutral-800 rounded-xl px-3.5 py-2.5 flex items-center justify-between text-xs">
              <div>
                <span className="text-neutral-400 block">Valor do serviço</span>
                <span className="text-amber-400 font-bold text-sm">
                  R$ {Number(selectedService.price).toFixed(2)}
                </span>
              </div>
              <div className="text-right">
                <span className="text-neutral-400 block">Duração estimada</span>
                <span className="text-neutral-100 font-semibold text-sm">
                  {durationValue} min
                </span>
              </div>
            </div>
          )}

          {/* Footer */}
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={isLoading || showSuccess}
              className="py-2.5 px-3 sm:px-4 bg-neutral-800 hover:bg-neutral-700 text-neutral-200 rounded-xl text-sm font-medium transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={
                isLoading ||
                showSuccess ||
                services.length === 0 ||
                !effectiveTime
              }
              className="py-2.5 px-3 sm:px-4 bg-amber-500 hover:bg-amber-400 text-neutral-950 font-bold rounded-xl text-sm transition-colors cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2 shadow-md shadow-amber-500/10"
            >
              {isLoading ? (
                <>
                  <BiLoaderAlt className="w-4 h-4 animate-spin" />
                  Salvando...
                </>
              ) : (
                "Confirmar"
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
