"use client";

import { AppointmentCardProps } from "@/types/types";
import { formatPhone, formatTime } from "@/utils/formatters";
import { BiPhone, BiUser } from "react-icons/bi";
import { BsClock, BsScissors } from "react-icons/bs";
import { useEffect, useState } from "react";

export default function AppointmentsCard({
  appointment,
  onOpenCancelModal,
}: AppointmentCardProps) {
  const [, setTick] = useState(0);

  useEffect(() => {
    if (appointment.status !== "CONFIRMED") return;

    const interval = setInterval(() => {
      setTick((t) => t + 1);
    }, 60000);

    return () => clearInterval(interval);
  }, [appointment.status]);

  const isPastTime =
    appointment.status === "CONFIRMED" &&
    new Date().getTime() >= new Date(appointment.endTime).getTime();

  const isActuallyCompleted = appointment.status === "COMPLETED" || isPastTime;
  const isConfirmed = appointment.status === "CONFIRMED" && !isPastTime;
  const isCanceled = appointment.status === "CANCELED";
  const formattedPhone = formatPhone(appointment.clientPhone);

  return (
    <div
      className={`rounded-xl p-3.5 md:p-4 border transition-colors ${
        isActuallyCompleted
          ? "bg-green-950/15 border-green-900/35"
          : isCanceled
            ? "bg-neutral-900/60 border-neutral-800"
            : "bg-neutral-800/50 border-neutral-700/80 hover:border-amber-600/50"
      }`}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-2.5 min-w-0 flex-1">
          {/* Linha principal: Horário + Serviço + Status */}
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-md ${
                  isActuallyCompleted
                    ? "bg-green-900/40 text-green-300"
                    : isCanceled
                      ? "bg-neutral-800 text-neutral-400 line-through"
                      : "bg-amber-600/15 text-amber-400 border border-amber-500/20"
                }`}
              >
                <BsClock className="w-3.5 h-3.5" />
                {formatTime(appointment.startTime)}
              </span>

              <div className="flex items-center gap-1.5 text-sm md:text-base font-semibold text-neutral-100">
                <BsScissors
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isActuallyCompleted ? "text-green-400" : "text-amber-500"
                  }`}
                />
                <span
                  className={isCanceled ? "line-through text-neutral-500" : ""}
                >
                  {appointment.service.name}
                </span>
              </div>

              <span className="text-xs text-neutral-400">
                • R$ {appointment.service.price} (
                {appointment.service.durationMinutes} min)
              </span>
            </div>

            {isCanceled && (
              <span className="text-[10px] uppercase font-bold tracking-wider bg-red-950/60 text-red-400 border border-red-800/50 px-2 py-0.5 rounded">
                Cancelado
              </span>
            )}
            {isActuallyCompleted && (
              <span className="text-[10px] uppercase font-bold tracking-wider bg-green-950/60 text-green-400 border border-green-700/40 px-2 py-0.5 rounded">
                Concluído
              </span>
            )}
          </div>

          {/* Linha secundária: Cliente + Telefone */}
          <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-5 text-xs md:text-sm text-neutral-300">
            <div className="flex items-center gap-1.5 min-w-0">
              <BiUser className="w-4 h-4 text-neutral-500 shrink-0" />
              <span className="truncate font-medium">
                {appointment.clientName}
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-neutral-400">
              <BiPhone className="w-4 h-4 text-neutral-500 shrink-0" />
              <span>{formattedPhone}</span>
            </div>
          </div>
        </div>

        {isConfirmed && (
          <button
            type="button"
            onClick={() => onOpenCancelModal?.(appointment)}
            className="w-full sm:w-auto px-3.5 py-2 bg-red-600/10 hover:bg-red-600 hover:text-white text-red-400 rounded-lg transition-all border border-red-600/25 text-xs font-semibold cursor-pointer shrink-0"
          >
            Cancelar
          </button>
        )}
      </div>
    </div>
  );
}
