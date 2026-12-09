"use client";

import { AppointmentsListProps } from "@/types/types";
import AppointmentsCard from "./ui/appointmentsCard";
import { useEffect, useState } from "react";
import { BiCalendarX } from "react-icons/bi";

export default function Appointments({
  appointments,
  onOpenCancelModal,
  onCancelManual,
  isClosedDay = false,
  closedReason,
}: AppointmentsListProps) {
  const [, setTick] = useState(0);

  useEffect(() => {
    const interval = setInterval(() => setTick((t) => t + 1), 60000);
    return () => clearInterval(interval);
  }, []);

  const list = appointments || [];
  const now = new Date();

  const confirmed = list.filter((a) => {
    const isPast = new Date(a.endTime) <= now;
    return a.status === "CONFIRMED" && !isPast;
  });

  const completed = list.filter((a) => {
    const isPast = new Date(a.endTime) <= now;
    return a.status === "COMPLETED" || (a.status === "CONFIRMED" && isPast);
  });

  const canceled = list.filter((a) => a.status === "CANCELED");

  const isEmpty =
    confirmed.length === 0 && completed.length === 0 && canceled.length === 0;

  const formattedReason =
    closedReason && closedReason !== "Não informado" ? closedReason : null;

  return (
    <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-4 md:p-6">
      <section className="flex justify-between items-center mb-5">
        <div>
          <h1 className="text-neutral-50 text-lg md:text-xl font-semibold">
            Agendamentos do Dia
          </h1>
          {!isEmpty && (
            <p className="text-xs text-neutral-400 mt-0.5">
              {confirmed.length}{" "}
              {confirmed.length === 1 ? "confirmado" : "confirmados"}
              {completed.length > 0 ? ` • ${completed.length} concluídos` : ""}
              {canceled.length > 0 ? ` • ${canceled.length} cancelados` : ""}
            </p>
          )}
        </div>

        <span className="text-xs md:text-sm text-neutral-300 bg-neutral-800 border border-neutral-700/60 px-2.5 py-1 rounded-md font-medium">
          {list.length} {list.length === 1 ? "Total" : "Totais"}
        </span>
      </section>

      {isClosedDay && (
        <div className="mb-5 bg-red-950/40 border border-red-800/60 rounded-xl p-3.5 flex items-start gap-3">
          <div className="bg-red-900/50 text-red-400 p-2 rounded-lg shrink-0 mt-0.5">
            <BiCalendarX className="size-4" />
          </div>
          <div>
            <p className="text-sm font-semibold text-red-300">
              Dia definido como fechado
            </p>
            <p className="text-xs text-red-300/80 mt-0.5">
              Este dia não pode receber novos agendamentos.
              {formattedReason ? ` Motivo: ${formattedReason}.` : ""}
            </p>
          </div>
        </div>
      )}

      {isEmpty ? (
        <div className="text-center py-8 md:py-12">
          <p className="text-neutral-500 text-sm md:text-base">
            {isClosedDay
              ? "Dia fechado — sem agendamentos para esta data"
              : "Nenhum agendamento para hoje"}
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {confirmed.length > 0 && (
            <div className="space-y-3">
              {confirmed.map((appointment) => (
                <AppointmentsCard
                  key={appointment.id}
                  appointment={appointment}
                  onOpenCancelModal={onOpenCancelModal}
                  onCancelManual={onCancelManual}
                />
              ))}
            </div>
          )}

          {completed.length > 0 && (
            <div className="pt-2 space-y-3">
              <div className="flex items-center gap-2 mb-3">
                <div className="h-[1px] flex-1 bg-neutral-800" />
                <p className="text-[10px] text-green-500/80 font-bold uppercase tracking-widest px-2">
                  Concluídos ({completed.length})
                </p>
                <div className="h-[1px] flex-1 bg-neutral-800" />
              </div>
              {completed.map((appointment) => (
                <div
                  key={appointment.id}
                  className="opacity-65 grayscale-[0.25] transition-all hover:opacity-100 hover:grayscale-0"
                >
                  <AppointmentsCard
                    appointment={appointment}
                    onOpenCancelModal={() => {}}
                  />
                </div>
              ))}
            </div>
          )}

          {canceled.length > 0 && (
            <div className="pt-2 space-y-3">
              <div className="flex items-center gap-2 mb-3">
                <div className="h-[1px] flex-1 bg-neutral-800" />
                <p className="text-[10px] text-red-500/80 font-bold uppercase tracking-widest px-2">
                  Cancelados ({canceled.length})
                </p>
                <div className="h-[1px] flex-1 bg-neutral-800" />
              </div>
              {canceled.map((appointment) => (
                <div key={appointment.id} className="opacity-55 grayscale">
                  <AppointmentsCard
                    appointment={appointment}
                    onOpenCancelModal={() => {}}
                  />
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
