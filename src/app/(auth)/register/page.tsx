"use client";

import { useState } from "react";
import Image from "next/image";
import { FiArrowRight } from "react-icons/fi";
import Link from "next/link";
import { registerShop } from "./actions";
import { useRouter } from "next/navigation";
import { formatPhone } from "@/utils/formatters";
import StepOneShop from "@/components/register/stepOneShop";
import StepTwoAdimin from "@/components/register/stepTwoAdmin";
import StepThreeServices from "@/components/register/stepThreeServices";
import { Service } from "@/types/types";

export default function Register() {
  const [currentStep, setCurrentStep] = useState(1);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [highlightTerms, setHighlightTerms] = useState(false);
  const router = useRouter();

  // Dados da Etapa 1
  const [barberName, setBarberName] = useState("");
  const [phone, setPhone] = useState("");

  // Dados da Etapa 2
  const [adminName, setAdminName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPasswordOne, setShowPasswordOne] = useState(false);
  const [showPasswordTwo, setShowPasswordTwo] = useState(false);
  const [confirmPassword, setConfirmPassword] = useState("");

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const formatted = formatPhone(e.target.value);
    setPhone(formatted);
  };

  // Dados da Etapa 3
  const [services, setServices] = useState<Service[]>([]);
  const [isAddingService, setIsAddingService] = useState(false);
  const [editingServiceId, setEditingServiceId] = useState<number | null>(null);
  const [serviceForm, setServiceForm] = useState({
    name: "",
    price: "",
    duration: "",
  });
  const [serviceErrors, setServiceErrors] = useState({
    name: "",
    price: "",
    duration: "",
  });

  const [openingTime, setOpeningTime] = useState("09:00");
  const [closingTime, setClosingTime] = useState("19:00");
  const [isClosedSunday, setIsClosedSunday] = useState(true);
  const [openingSunday, setOpeningSunday] = useState("09:00");
  const [closingSunday, setClosingSunday] = useState("13:00");
  const [hasDayOff, setHasDayOff] = useState(false);
  const [dayOff, setDayOff] = useState("Segunda-feira");
  const [hasLunchBreak, setHasLunchBreak] = useState(false);
  const [lunchStart, setLunchStart] = useState("12:00");
  const [lunchEnd, setLunchEnd] = useState("13:00");

  const handleNextStep = (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (currentStep === 1) {
      if (!barberName.trim() || phone.replace(/\D/g, "").length < 11) {
        setError("Preencha os dados da barbearia corretamente.");
        return;
      }
      setCurrentStep(2);
    }
  };

  function isValidNumericPin(password: string): boolean {
    if (!/^\d{6,}$/.test(password)) return false;

    const ascending = "01234567890123456789";
    const descending = "98765432109876543210";
    const repeated = /(.)\1{5,}/;

    if (
      ascending.includes(password) ||
      descending.includes(password) ||
      repeated.test(password)
    ) {
      return false;
    }

    return true;
  }

  const handleGoToStepThree = (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminName.trim()) {
      setError("Preencha o nome do responsável.");
      return;
    }
    if (!email.includes("@")) {
      setError("Informe um e-mail válido.");
      return;
    }
    if (!isValidNumericPin(password)) {
      setError(
        "A senha deve conter apenas números (mínimo de 6 dígitos) e não pode ser uma sequência óbvia (ex: 123456).",
      );
      return;
    }
    if (password !== confirmPassword) {
      setError("As senhas não coincidem.");
      return;
    }
    setError("");
    setCurrentStep(3);
  };

  const handleAddOrEditService = () => {
    if (!serviceForm.name || !serviceForm.price || !serviceForm.duration) {
      setError("Preencha os campos obrigatórios do serviço.");
      return;
    }

    const priceNum = parseFloat(serviceForm.price);
    const durationNum = parseInt(serviceForm.duration);

    if (isNaN(priceNum) || isNaN(durationNum)) {
      setError("Preço e duração devem ser números válidos.");
      return;
    }

    const serviceData: Service = {
      id: editingServiceId || Date.now(),
      name: serviceForm.name,
      price: parseFloat(serviceForm.price),
      duration: parseInt(serviceForm.duration),
    };

    if (editingServiceId) {
      setServices((prev) =>
        prev.map((s) => (s.id === editingServiceId ? serviceData : s)),
      );
    } else {
      setServices((prev) => [...prev, serviceData]);
    }

    setIsAddingService(false);
    setEditingServiceId(null);
    setServiceForm({ name: "", price: "", duration: "" });
    setError("");
  };

  // ENVIO FINAL DO CADASTRO NO PASSO 3
  const handleFinalizeRegister = async () => {
    if (!acceptedTerms) {
      setHighlightTerms(true);
      setError(
        "Marque a caixinha abaixo concordando com os Termos para prosseguir.",
      );
      return;
    }

    if (services.length === 0) {
      setError("Adicione pelo menos um serviço.");
      return;
    }

    if (hasLunchBreak && lunchStart >= lunchEnd) {
      setError("O horário de início do almoço deve ser antes do fim.");
      return;
    }

    setIsLoading(true);
    try {
      const result = await registerShop({
        barberName,
        phone,
        adminName,
        email,
        password,
        services,
        plan: "BRONZE",
        openingTime,
        closingTime,
        isClosedSunday,
        openingSunday: isClosedSunday ? null : openingSunday,
        closingSunday: isClosedSunday ? null : closingSunday,
        hasDayOff,
        dayOff: hasDayOff ? dayOff : null,
        hasLunchBreak,
        lunchStart: hasLunchBreak ? lunchStart : null,
        lunchEnd: hasLunchBreak ? lunchEnd : null,
        acceptedTerms,
      });

      if (result.success && result.user) {
        router.push(`/dashboard/${result.user.id}`);
      } else {
        setError(result.error || "Erro ao cadastrar.");
      }
    } catch (err) {
      setError(`Falha na conexão. | ${err}`);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="bg-neutral-950 min-h-screen flex items-center justify-center p-4 text-gray-50">
      <div className="w-full max-w-md">
        <div className="flex flex-col items-center mb-6">
          <div className="relative w-20 h-20 mb-4 flex items-center justify-center">
            <Image
              src="/logo.png"
              alt="BarberPro Agenda Logo"
              width={80}
              height={80}
              className="object-contain w-full h-full drop-shadow-md rounded-2xl"
              priority
            />
          </div>

          <h1 className="text-neutral-50 text-3xl font-bold tracking-tight flex items-center gap-2 mb-2">
            <span className="text-xs uppercase font-extrabold tracking-widest px-2.5 py-1 rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/30 shadow-sm">
              Agenda
            </span>
            BarberPro{" "}
          </h1>

          <p className="text-neutral-400 text-sm">
            Cadastre sua barbearia no{" "}
            <span className="text-neutral-200 font-semibold">
              Agenda BarberPro
            </span>
          </p>
        </div>

        {/* INDICADOR DE PROGRESSO (3 ETAPAS) */}
        <div className="mb-6">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-neutral-400">
              Etapa {currentStep} de 3
            </span>
            <span className="text-xs font-medium text-amber-400">
              {currentStep === 1 && "Dados da Barbearia"}
              {currentStep === 2 && "Dados do Responsável"}
              {currentStep === 3 && "Serviços e Horários"}
            </span>
          </div>
          <div className="w-full bg-neutral-800 rounded-full h-2">
            <div
              className="bg-amber-500 h-2 rounded-full transition-all duration-300"
              style={{ width: `${(currentStep / 3) * 100}%` }}
            />
          </div>
        </div>

        <div className="bg-neutral-900 border border-neutral-800 rounded-xl px-3.5 py-5 md:p-8 shadow-xl">
          {currentStep === 1 && (
            <StepOneShop
              barberName={barberName}
              setBarberName={setBarberName}
              phone={phone}
              handlePhoneChange={handlePhoneChange}
              onNext={handleNextStep}
              error={error}
            />
          )}

          {currentStep === 2 && (
            <StepTwoAdimin
              adminName={adminName}
              setAdminName={setAdminName}
              email={email}
              setEmail={setEmail}
              password={password}
              setPassword={setPassword}
              showPasswordOne={showPasswordOne}
              setShowPasswordOne={setShowPasswordOne}
              showPasswordTwo={showPasswordTwo}
              setShowPasswordTwo={setShowPasswordTwo}
              confirmPassword={confirmPassword}
              setConfirmPassword={setConfirmPassword}
              error={error}
              onNext={handleGoToStepThree}
              onBack={() => {
                setCurrentStep(1);
                setError("");
              }}
            />
          )}

          {currentStep === 3 && (
            <StepThreeServices
              services={services}
              isAddingService={isAddingService}
              setIsAddingService={setIsAddingService}
              serviceForm={serviceForm}
              setServiceForm={setServiceForm}
              serviceErrors={serviceErrors}
              setServiceErrors={setServiceErrors}
              handleAddOrEditService={handleAddOrEditService}
              handleDeleteService={(id) =>
                setServices((prev) => prev.filter((s) => s.id !== id))
              }
              handleEditService={(service) => {
                setServiceForm({
                  name: service.name,
                  price: service.price.toString(),
                  duration: service.duration.toString(),
                });
                setEditingServiceId(service.id);
                setIsAddingService(true);
              }}
              handleCancelServiceForm={() => {
                setIsAddingService(false);
                setEditingServiceId(null);
                setServiceForm({ name: "", price: "", duration: "" });
              }}
              openingTime={openingTime}
              setOpeningTime={setOpeningTime}
              closingTime={closingTime}
              setClosingTime={setClosingTime}
              isClosedSunday={isClosedSunday}
              setIsClosedSunday={setIsClosedSunday}
              openingSunday={openingSunday}
              setOpeningSunday={setOpeningSunday}
              closingSunday={closingSunday}
              setClosingSunday={setClosingSunday}
              hasDayOff={hasDayOff}
              setHasDayOff={setHasDayOff}
              dayOff={dayOff}
              setDayOff={setDayOff}
              hasLunchBreak={hasLunchBreak}
              setHasLunchBreak={setHasLunchBreak}
              lunchStart={lunchStart}
              setLunchStart={setLunchStart}
              lunchEnd={lunchEnd}
              setLunchEnd={setLunchEnd}
              onBack={() => setCurrentStep(2)}
              onConfirm={handleFinalizeRegister}
              isLoading={isLoading}
              error={error}
              setCurrentStep={setCurrentStep}
              setError={setError}
            />
          )}

          <div
            className={`mt-6 pt-4 border-t border-neutral-800 p-3 rounded-lg transition-all duration-300 flex items-start gap-3 ${
              highlightTerms
                ? "bg-amber-500/10 border-2 border-amber-500/80 animate-pulse"
                : ""
            }`}
          >
            {highlightTerms && (
              <FiArrowRight className="text-amber-500 w-5 h-5 mt-0.5 animate-bounce shrink-0" />
            )}
            <input
              type="checkbox"
              id="terms"
              checked={acceptedTerms}
              onChange={(e) => {
                setAcceptedTerms(e.target.checked);
                if (e.target.checked) {
                  setHighlightTerms(false);
                  setError("");
                }
              }}
              className="mt-0.5 h-4 w-4 rounded border-neutral-700 bg-neutral-800 text-amber-500 focus:ring-amber-500 focus:ring-offset-neutral-900 cursor-pointer shrink-0"
            />
            <label
              htmlFor="terms"
              className="text-xs text-neutral-400 cursor-pointer leading-relaxed"
            >
              Li e concordo com os{" "}
              <Link
                href="/terms"
                target="_blank"
                className="text-amber-400 hover:underline font-medium"
              >
                Termos de Uso
              </Link>{" "}
              e a{" "}
              <Link
                href="/privacy"
                target="_blank"
                className="text-amber-400 hover:underline font-medium"
              >
                Política de Privacidade
              </Link>
              .
            </label>
          </div>
        </div>

        <p className="text-center text-neutral-500 text-xs mt-6">
          Agenda BarberPro © 2026 - Sistema de Agendamento e Gestão
        </p>
      </div>
    </div>
  );
}
