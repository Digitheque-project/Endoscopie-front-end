"use client";

import { alerteModale } from "../lib/boite-dialogue";
import { libelleExamen } from "@/lib/examens-endoscopie";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { AppShell, PAGE_CONTENT_CLASS } from "@/components/layout/AppShell";
import { apiFetch, apiJson } from "@/lib/api";
import TreatButton from "@/components/navigation/TreatButton";
import ProcedureCountsCard, { type ProcedureCount } from "@/components/dashboard/ProcedureCountsCard";
import SelectFilter from "@/components/ui/SelectFilter";
import ComboboxFilter from "@/components/ui/ComboboxFilter";
import { useAuth } from "@/contexts/AuthContext";
import { decodeJwt } from "@/lib/auth";
import { getExamTypeBadgeClass } from "@/lib/exam-type-colors";
import { capitalizeFirst } from "@/components/voice/formatTranscript";
import { useState, useEffect, useRef, Fragment, type KeyboardEvent } from "react";
import { cleJour as toLocalDateKey, dateNaive } from "@/lib/date-naive";

export default function Home() {
  const router = useRouter();
  const { role, medecinName, accessToken } = useAuth();
  // Nom du CHU lu dans le jeton, jamais écrit en dur (29/11/2026).
  const chuNom =
    ((accessToken ? decodeJwt(accessToken) : null)?.services ?? [])
      .map((s) => (s as { chu?: { name?: string } }).chu?.name)
      .find(Boolean) ?? '';
  const greetingName = role === "MEDECIN" ? `Dr. ${medecinName}` : role === "MAJOR" ? "Major" : "";
  const [appointments, setAppointments] = useState<any[]>([]);
  const [salles, setSalles] = useState<any[]>([]);
  const [showAddRoom, setShowAddRoom] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<string>("");
  const [procedureCounts, setProcedureCounts] = useState<ProcedureCount[]>([]);
  const [isLoadingProcedureCounts, setIsLoadingProcedureCounts] = useState(true);
  const [newSalleData, setNewSalleData] = useState({
    nom: "",
    numero: "",
    capacite: "1",
    equipement: ""
  });

  const [filters, setFilters] = useState({
    nom: "",
    procedure: "",
    medecin: "",
    date: ""
  });
  const [showFilters, setShowFilters] = useState(false);
  const [examTypes, setExamTypes] = useState<{ id: string; name: string }[]>([]);
  const [doctorNames, setDoctorNames] = useState<string[]>([]);
  const [apiError, setApiError] = useState<string | null>(null);
  const [expandedDashboardStatusId, setExpandedDashboardStatusId] = useState<string | null>(null);
  const filterButtonRef = useRef<HTMLButtonElement | null>(null);
  const filterPanelRef = useRef<HTMLDivElement | null>(null);

  const fetchAppointments = async () => {
    try {
      const data = await apiJson<any[]>('/api/rendezvous');
      const mapped = data.map((rdv: any) => {
        const start = dateNaive(rdv.dateHeureDebut);
        const status = rdv.statut || "En attente";

        let statusClass = "bg-surface-container text-on-surface-variant";
        if (status === "En cours") statusClass = "bg-blue-100 text-blue-800";
        if (status === "Terminé") statusClass = "bg-emerald-100 text-success";
        if (status === "Priorité" || status === "Urgent") statusClass = "bg-[#EA580C] text-white font-bold animate-pulse";
        if (status === "Confirmé") statusClass = "bg-primary/10 text-primary font-bold";
        if (status === "Décision rendue") statusClass = "bg-amber-100 text-amber-800 font-bold";
        if (status === "CPA demandée") statusClass = "bg-violet-100 text-violet-800 font-bold";

        return {
          time: start.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
          patient: rdv.patient?.nom ? `${rdv.patient.prenom} ${rdv.patient.nom}` : (rdv.patientName || "Patient Inconnu"),
          id: `#END-${rdv.id.toString().slice(-4).toUpperCase()}`,
          realId: rdv.id,
          prescriptionId: rdv.prescriptionId || rdv.prescription?.id,
          patientRealId: rdv.patient?.id || rdv.patientId,
          procedure: rdv.prescription?.typeExamen || rdv.procedure || rdv.typeExamen || "Examen Endoscopique",
          // "Dr. Antoine Moreau" était un nom de démo codé en dur, affiché à la place de
          // TOUT rendez-vous sans médecin Endoscopie encore assigné (le cas le plus
          // courant) — donnait l'impression trompeuse d'un vrai médecin assigné.
          // Médecin prescripteur, comme le Fil de prescription ; à défaut le médecin
          // assigné au rendez-vous.
          doctor: (() => {
            const p = rdv.prescription?.medecinPrescripteur;
            const nom = p ? [p.prenom, p.nom].filter(Boolean).join(" ").trim() : "";
            if (nom) return `Dr. ${nom}`;
            return rdv.medecin ? `Dr. ${rdv.medecin.nom}` : "Non assigné";
          })(),
          status: status,
          statusClass: statusClass,
          notesCliniques: rdv.notesCliniques || rdv.notes || "Dossier en cours",
          date: toLocalDateKey(start),
          rawStart: start,
          rawEnd: rdv.dateHeureFin ? dateNaive(rdv.dateHeureFin) : new Date(start.getTime() + 45 * 60000),
          salleId: rdv.salleId || rdv.salle?.id || null,
          salleName: rdv.salle?.nom || rdv.salle || "",
          typeAnesthesie: rdv.typeAnesthesie || null,
        };
      });
      setAppointments(mapped);
      setApiError(null);
    } catch (e) {
      console.error("Error fetching appointments", e);
      setApiError("Service temporairement indisponible. Veuillez réessayer dans un instant.");
    }
  };

  const fetchProcedureCounts = async (showLoading = false) => {
    if (showLoading) setIsLoadingProcedureCounts(true);
    try {
      const data = await apiJson<{ procedure: string; count: number }[]>('/api/rendezvous/procedure-counts-today');
      const sorted = Array.isArray(data)
        ? [...data].sort((a, b) => b.count - a.count || a.procedure.localeCompare(b.procedure))
        : [];
      setProcedureCounts(sorted);
    } catch (e) {
      console.error("Error fetching procedure counts", e);
    } finally {
      if (showLoading) setIsLoadingProcedureCounts(false);
    }
  };

  const filteredSchedule = appointments.filter(item => {
    // Un examen terminé n'a plus sa place dans le programme du jour — il est
    // déjà suivi dans les Archives, pas besoin de l'y laisser traîner.
    if (item.status === "Terminé") return false;
    const matchesNom = (item.patient || "").toLowerCase().includes((filters.nom || "").toLowerCase());
    const matchesProcedure = (item.procedure || "").toLowerCase().includes((filters.procedure || "").toLowerCase());
    const matchesMedecin = (item.doctor || "").toLowerCase().includes((filters.medecin || "").toLowerCase());
    const matchesDate = item.date === (filters.date || toLocalDateKey(new Date()));
    return matchesNom && matchesProcedure && matchesMedecin && matchesDate;
  });

  // Un même patient planifié plusieurs examens sur exactement le même créneau (une
  // seule séance, ex. coloscopie + fibroscopie) apparaissait sur autant de lignes
  // séparées qu'il y a d'examens — regroupées ici en une seule ligne, comme dans le
  // Fil de travail (voir groupedRequests dans app/prescriptions/page.tsx).
  const groupedSchedule = (() => {
    const groups = new Map<string, typeof filteredSchedule>();
    const order: string[] = [];
    for (const item of filteredSchedule) {
      const key = item.patientRealId
        ? `${item.patientRealId}-${item.rawStart.getTime()}`
        : `single-${item.id}`;
      if (!groups.has(key)) {
        groups.set(key, []);
        order.push(key);
      }
      groups.get(key)!.push(item);
    }
    return order.map((key) => groups.get(key)!);
  })();

  const fetchSalles = async (showLoading = true) => {
    if (showLoading) setIsRefreshing(true);
    try {
      const data = await apiJson<any[]>('/api/salles');
      setSalles(Array.isArray(data) ? data : []);
      setLastUpdated(new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" }));
      setApiError(null);
    } catch (e) {
      console.error("Error fetching salles", e);
      setApiError("Service temporairement indisponible. Veuillez réessayer dans un instant.");
    } finally {
      if (showLoading) setIsRefreshing(false);
    }
  };

  useEffect(() => {
    fetchSalles(true);
    fetchAppointments();
    fetchProcedureCounts(true);
    Promise.all([
      apiJson<any[]>('/api/medecins').catch(() => []),
      apiJson<{ id: string; name: string }[]>('/api/exam-types').catch(() => []),
    ]).then(([docs, types]) => {
      setDoctorNames((Array.isArray(docs) ? docs : []).map((d: any) => `Dr. ${d.prenom} ${d.nom}`.trim()));
      setExamTypes(Array.isArray(types) ? types : []);
    });
    const intervalId = setInterval(() => {
      fetchSalles(false);
      fetchAppointments();
      fetchProcedureCounts(false);
    }, 15000);
    return () => clearInterval(intervalId);
  }, []);

  useEffect(() => {
    if (!showFilters) return;

    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node;
      if (
        filterPanelRef.current &&
        !filterPanelRef.current.contains(target) &&
        filterButtonRef.current &&
        !filterButtonRef.current.contains(target)
      ) {
        setShowFilters(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("touchstart", handleClickOutside);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("touchstart", handleClickOutside);
    };
  }, [showFilters]);

  const handleSaveSalle = async () => {
    console.log("handleSaveSalle: newSalleData", newSalleData);
    if (!newSalleData.nom || !newSalleData.numero) {
      alerteModale("Veuillez remplir tous les champs obligatoires");
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await apiFetch('/api/salles', {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(newSalleData),
      });

      console.log("handleSaveSalle: response status", response.status);
      if (response.ok) {
        setIsSuccess(true);
        setNewSalleData({ nom: "", numero: "", capacite: "1", equipement: "" });
        setShowAddRoom(false);

        // Refresh salles list
        try {
          const refreshData = await apiJson<any[]>('/api/salles');
          setSalles(Array.isArray(refreshData) ? refreshData : []);
          console.log("handleSaveSalle: refresh data", JSON.stringify(refreshData, null, 2));
        } catch (refreshError) {
          console.error("handleSaveSalle refresh error", refreshError);
        }

        setTimeout(() => setIsSuccess(false), 3000);
      } else {
        // Get error details from response
        let errorMessage = "Erreur lors de la création de la salle";
        try {
          const errorData = await response.json();
          console.log("handleSaveSalle: error response", JSON.stringify(errorData, null, 2));
          if (errorData.message) {
            errorMessage += `: ${errorData.message}`;
          }
        } catch (e) {
          // If we can't parse error response, show status
          console.error("handleSaveSalle: unable to parse error response", e);
          errorMessage += ` (Status: ${response.status})`;
        }
        alerteModale(errorMessage);
        console.error("Server error:", response.status, response.statusText);
      }
    } catch (error) {
      console.error("Network error:", error);
      alerteModale(`Erreur de connexion: ${error instanceof Error ? error.message : 'Erreur inconnue'}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const getSalleStatus = (salle: any) => {
    const now = new Date();
    // Tous les rendez-vous en cours dans cette salle en ce moment — une salle peut
    // accueillir plusieurs patients en simultané selon sa capacité (ex: capacité 5 =
    // jusqu'à 5 patients différents), donc "occupé" dépend du nombre atteint, pas
    // du simple fait qu'un rendez-vous soit en cours.
    const activeRdvs = appointments.filter(rdv => {
      const isSameSalle = rdv.salleId === salle.id || rdv.salleName === salle.nom;
      const isHappeningNow = now >= rdv.rawStart && now <= rdv.rawEnd;
      return isSameSalle && isHappeningNow && rdv.status !== "Terminé" && rdv.status !== "Annulé";
    });
    const capacite = salle.capacite > 0 ? salle.capacite : 1;

    if (activeRdvs.length >= capacite) {
      return {
        status: "Occupé",
        statusClass: "text-error",
        borderClass: "border-error",
        icon: "block",
        description: `Capacité atteinte (${activeRdvs.length}/${capacite}) : ${activeRdvs.map(r => r.patient).join(", ")}`
      };
    }

    if (activeRdvs.length > 0) {
      return {
        status: "En cours",
        statusClass: "text-primary",
        borderClass: "border-primary",
        icon: "surgical",
        description: `${activeRdvs.length}/${capacite} places occupées : ${activeRdvs.map(r => r.patient).join(", ")}`
      };
    }

    return {
      status: "Disponible",
      statusClass: "text-emerald-600",
      borderClass: "border-emerald-100",
      icon: "check_circle",
      description: "Prêt pour le prochain examen"
    };
  };

  const validSalles = Array.isArray(salles) ? salles : [];

  return (
    <AppShell>
      <div className={PAGE_CONTENT_CLASS}>
        {apiError && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <strong>Connexion API :</strong> {apiError}
          </div>
        )}
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 className="flex items-center gap-2 text-xl font-bold text-on-surface tracking-tight">
                <span className="material-symbols-outlined text-primary text-xl">waving_hand</span>
                Bonjour{greetingName ? `, ${greetingName}` : ""}
              </h1>
              <p className="text-sm text-on-surface-variant mt-0.5">
                {new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).replace(/^\w/, (c) => c.toUpperCase())} • Unité d&#39;Endoscopie{chuNom ? ` — ${chuNom}` : ""}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-12 gap-4">
            <ProcedureCountsCard
              procedureCounts={procedureCounts}
              isLoading={isLoadingProcedureCounts}
            />

            <div className="col-span-12 md:col-span-4 text-on-primary p-3.5 rounded-xl border-none shadow-sm flex flex-col gap-2 bg-[#EA580C]">
              <div className="flex items-start justify-between">
                <p className="text-orange-50 text-xs font-semibold">Urgents Actifs</p>
                <div className="w-7 h-7 rounded-full bg-white/20 flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-sm">emergency</span>
                </div>
              </div>
              <h3 className="text-xl font-extrabold text-white leading-none">
                {filteredSchedule.filter(a => a.status === 'Urgent' || a.status === 'Priorité').length.toString().padStart(2, '0')}
              </h3>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-12 gap-5">
          <div className="col-span-12 lg:col-span-12 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between px-2 gap-4">
              <h4 className="font-headline text-xl font-bold">Programme du jour</h4>
              <div className="flex gap-4 items-center relative">
                <button
                  ref={filterButtonRef}
                  onClick={() => setShowFilters(!showFilters)}
                  className={`flex items-center gap-2 px-4 py-2 rounded-xl border transition-all font-semibold text-sm ${showFilters
                    ? "bg-primary text-white border-primary shadow-md"
                    : "bg-white border-[#F1F5F9] text-on-surface hover:bg-surface-container-low"
                    }`}
                >
                  <span className="material-symbols-outlined text-lg">filter_list</span>
                  Filtrer
                  {(filters.nom || filters.procedure || filters.medecin) && (
                    <span className="w-2 h-2 rounded-full bg-red-400 absolute -top-1 -right-1 animate-pulse" />
                  )}
                </button>

                {showFilters && (
                  <div ref={filterPanelRef} className="absolute top-full right-0 mt-2 w-80 bg-white rounded-2xl shadow-2xl border border-[#F1F5F9] p-5 z-30 space-y-4 animate-in fade-in slide-in-from-top-2 duration-200">
                    <div className="flex items-center justify-between border-b border-[#F1F5F9] pb-3">
                      <h5 className="font-bold text-sm">Filtres de recherche</h5>
                      <button
                        onClick={() => {
                          setFilters({ nom: "", procedure: "", medecin: "", date: "" });
                        }}
                        className="text-[10px] font-bold text-primary uppercase tracking-wider hover:underline"
                      >
                        Réinitialiser
                      </button>
                    </div>

                    <div className="space-y-4">
                      <div className="flex flex-col gap-1.5">
                        <label className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant font-headline">
                          Nom du Patient
                        </label>
                        <div className="relative">
                          <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-sm text-on-surface-variant">person</span>
                          <input
                            className="w-full bg-white border-2 border-primary rounded-xl pl-10 pr-4 py-2.5 text-xs font-bold transition-all hover:ring-4 hover:ring-primary/10 focus:ring-4 focus:ring-primary/20 text-on-surface placeholder:text-slate-400 shadow-md outline-none"
                            type="text"
                            placeholder="Rechercher un patient..."
                            value={filters.nom}
                            onChange={(e) => setFilters({ ...filters, nom: e.target.value })}
                          />
                        </div>
                      </div>

                      <SelectFilter
                        label="Procédure"
                        icon="medical_services"
                        value={filters.procedure}
                        onChange={(v) => setFilters({ ...filters, procedure: v })}
                        options={examTypes.map((t) => ({ value: t.name, label: t.name }))}
                      />

                      <ComboboxFilter
                        label="Médecin"
                        icon="stethoscope"
                        value={filters.medecin}
                        onChange={(v) => setFilters({ ...filters, medecin: v })}
                        options={doctorNames}
                        placeholder="Rechercher un médecin..."
                      />

                      <div className="flex flex-col gap-1.5">
                        <label className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant font-headline">
                          Date de consultation
                        </label>
                        <div className="relative">
                          <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 text-sm text-on-surface-variant">calendar_today</span>
                          <input
                            className="w-full bg-white border-2 border-primary rounded-xl pl-10 pr-4 py-2.5 text-xs font-bold transition-all hover:ring-4 hover:ring-primary/10 focus:ring-4 focus:ring-primary/20 text-on-surface placeholder:text-slate-400 shadow-md outline-none"
                            type="date"
                            value={filters.date}
                            onChange={(e) => setFilters({ ...filters, date: e.target.value })}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="bg-white rounded-2xl shadow-sm overflow-visible">
              <div className="relative overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[720px]">
                  <thead className="sticky top-0 z-10 bg-surface-container-low/95 backdrop-blur-sm shadow-sm">
                  <tr className="bg-surface-container-low/50">
                    <th className="px-6 py-2 text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                      HEURE & PATIENT
                    </th>
                    <th className="px-6 py-2 text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                      PROCEDURE
                    </th>
                    <th className="px-6 py-2 text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                      MEDECIN
                    </th>
                    <th className="px-6 py-2 text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                      MOTIF
                    </th>
                    <th className="px-6 py-2 text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                      STATUT
                    </th>
                    <th className="px-6 py-2 text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
                      DÉTAILS
                    </th>
                    <th className="px-6 py-2 text-[11px] font-bold uppercase tracking-wider text-[#64748B] text-right">
                      ACTION
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {groupedSchedule.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-6 py-8 text-center">
                        <div className="flex flex-col items-center gap-2">
                          <span className="material-symbols-outlined text-4xl text-on-surface-variant/30">event_busy</span>
                          <p className="text-sm font-medium text-on-surface-variant">Il n'y a pas de rendez-vous aujourd'hui</p>
                          <button
                            onClick={() => setFilters({ nom: "", procedure: "", medecin: "", date: "" })}
                            className="text-xs font-bold text-primary hover:underline"
                          >
                            Réinitialiser les filtres
                          </button>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    groupedSchedule.map((group) => {
                      const isGrouped = group.length > 1;
                      // Représentant du groupe pour Médecin/Motif/Statut/Détails/Action : celui
                      // qui a le plus besoin d'une action, pour ne pas masquer une décision
                      // encore en attente derrière un examen déjà traité du même groupe.
                      const item =
                        group.find((it) => role === "MEDECIN" && !it.typeAnesthesie && it.prescriptionId) ||
                        group.find((it) => it.status === "Décision rendue") ||
                        group[0];
                      return (
                    <tr key={`${item.time}-${item.id}`} className="hover:bg-surface-container-low transition-colors cursor-pointer">
                        <td className="px-6 py-2">
                          <div className="flex items-center gap-3">
                            <span className="text-xs font-bold text-primary tabular-nums">{item.time}</span>
                            <div>
                              <p className="text-sm font-bold leading-tight">{item.patient}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-2">
                          <div className="flex flex-wrap gap-1">
                            {group.map((it, i) => (
                              <span
                                key={i}
                                className={`inline-flex max-w-full items-center truncate rounded-full px-2 py-0.5 text-[11px] font-bold ${getExamTypeBadgeClass(it.procedure)}`}
                              >
                                {libelleExamen(it.procedure)}
                              </span>
                            ))}
                            {isGrouped && (
                              <span
                                title="Ces examens sont planifiés sur le même créneau (une seule séance)"
                                className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-[#475569]"
                              >
                                <span className="material-symbols-outlined text-[12px]">layers</span>
                                {group.length}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-6 py-2 text-sm text-on-surface-variant leading-tight">{item.doctor}</td>
                        <td className="px-6 py-2">
                          <div className="max-w-[180px]">
                            <p 
                              className="text-xs font-semibold text-on-surface truncate cursor-help leading-tight" 
                              title={item.notesCliniques}
                            >
                              {item.notesCliniques}
                            </p>
                          </div>
                        </td>
                        <td className="px-6 py-2">
                          {item.status === "Décision rendue" ? (
                            <div>
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedDashboardStatusId(
                                    expandedDashboardStatusId === item.realId ? null : item.realId
                                  )
                                }
                                className={`inline-flex items-center gap-1 text-[9px] font-bold uppercase tracking-tighter px-2 py-0.5 rounded-full transition-colors ${item.statusClass}`}
                              >
                                {item.status}
                                <span className="material-symbols-outlined text-[12px]">
                                  {expandedDashboardStatusId === item.realId ? "expand_less" : "expand_more"}
                                </span>
                              </button>
                              {expandedDashboardStatusId === item.realId && (
                                <p className="mt-1 text-[10px] font-semibold text-on-surface-variant whitespace-nowrap">
                                  Anesthésie : <span className="text-primary">{item.typeAnesthesie || "Non renseignée"}</span>
                                </p>
                              )}
                            </div>
                          ) : (
                            <span className={`text-[9px] font-bold uppercase tracking-tighter px-2 py-0.5 rounded-full ${item.statusClass}`}>
                              {item.status}
                            </span>
                          )}
                        </td>
                        <td className="px-6 py-2">
                          {item.prescriptionId ? (
                            <button
                              type="button"
                              onClick={() => router.push(`/patient-dossier/${encodeURIComponent(item.prescriptionId)}?from=dashboard`)}
                              className="rounded-xl border border-[#F1F5F9] bg-surface-container px-2.5 py-1 text-[10px] font-bold text-on-surface-variant transition-all duration-200 hover:bg-surface-container-high hover:text-primary"
                            >
                              Voir détails
                            </button>
                          ) : (
                            <span className="text-[10px] text-on-surface-variant/50">—</span>
                          )}
                        </td>
                        <td className="px-6 py-2 text-right">
                          <div className="flex justify-end">
                            {role === "MEDECIN" && !item.typeAnesthesie && item.prescriptionId ? (
                              <button
                                type="button"
                                onClick={() => router.push(`/decisions-anesthesie/${encodeURIComponent(item.prescriptionId)}?from=dashboard`)}
                                aria-label={`Décider de l'anesthésie pour ${item.patient}`}
                                className="rounded-xl bg-primary px-3 py-1 text-[10px] font-bold text-white transition-all duration-200 hover:bg-[#005a76] hover:scale-105 active:scale-95"
                              >
                                Décider
                              </button>
                            ) : (
                              <TreatButton
                                patient={item.patient}
                                id={item.id}
                                rendezVousId={item.realId}
                                prescriptionId={item.prescriptionId}
                                patientId={item.patientRealId}
                                procedure={item.procedure}
                              />
                            )}
                          </div>
                        </td>
                      </tr>
                      );
                    }))}
                </tbody>
              </table>
            </div>
          </div>
          </div>

          <div className="col-span-12 lg:col-span-12 lg:mt-4 space-y-5">
            <div className="flex items-center justify-between px-2">
              <div>
                <h4 className="font-headline text-xl font-bold">Salle d&#39;endoscopie</h4>
              </div>
              <button
                onClick={() => setShowAddRoom(true)}
                className="w-8 h-8 bg-primary text-white rounded-xl flex items-center justify-center hover:bg-primary/90 transition-colors"
                title="Ajouter une salle"
              >
                <span className="material-symbols-outlined text-sm">add</span>
              </button>
            </div>

            <div className="space-y-4">
              {validSalles.length === 0 ? (
                <div className="p-6 text-center bg-surface-container-low rounded-2xl">
                  <span className="material-symbols-outlined text-4xl text-on-surface-variant mb-2">meeting_room</span>
                  <p className="text-sm font-medium text-on-surface-variant">Aucune salle configurée</p>
                  <p className="text-xs text-on-surface-variant mt-1">Cliquez sur + pour ajouter une salle</p>
                </div>
              ) : (
                validSalles.map((salle) => {
                  const statusInfo = getSalleStatus(salle);
                  return (
                    <div key={salle.id} className={`p-5 bg-white rounded-2xl shadow-sm border-l-4 ${statusInfo.borderClass} cursor-pointer`}>
                      <div className="flex justify-between items-center mb-3">
                        <span className="font-bold text-on-surface">{salle.nom}</span>
                        <span className={`text-[10px] font-bold uppercase tracking-widest ${statusInfo.statusClass}`}>
                          {statusInfo.status}
                        </span>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-surface-container flex items-center justify-center">
                          <span className="material-symbols-outlined text-on-surface-variant">{statusInfo.icon}</span>
                        </div>
                        <div>
                          <p className="text-xs font-semibold text-on-surface">{salle.numero}</p>
                          <p className="text-[10px] text-on-surface-variant">
                            Capacité: {salle.capacite} • {salle.equipement || "Aucun équipement spécifique"}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Modal d'ajout de salle */}
      {showAddRoom && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl max-w-md w-full max-h-[90vh] overflow-y-auto">
            <div className="p-5">
              <div className="flex items-center justify-between mb-5">
                <h3 className="text-lg font-bold text-on-surface">Ajouter une salle</h3>
                <button
                  onClick={() => setShowAddRoom(false)}
                  className="w-8 h-8 rounded-xl hover:bg-surface-container flex items-center justify-center"
                >
                  <span className="material-symbols-outlined text-sm">close</span>
                </button>
              </div>

              <div className="space-y-4">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[#475569] uppercase tracking-wider">Nom de la salle *</label>
                  <input
                    type="text"
                    value={newSalleData.nom}
                    onChange={(e) => setNewSalleData({ ...newSalleData, nom: e.target.value })}
                    className="w-full px-4 py-2 border border-[#E2E8F0] rounded-xl focus:ring-2 focus:ring-blue-600 focus:border-blue-600 transition-all font-medium text-[#0F172A]"
                    placeholder="ex: Salle Endoscopie 4"
                    autoFocus
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-[#475569] uppercase tracking-wider">Numéro *</label>
                    <input
                      type="text"
                      value={newSalleData.numero}
                      onChange={(e) => setNewSalleData({ ...newSalleData, numero: e.target.value })}
                      className="w-full px-4 py-2 border border-[#E2E8F0] rounded-xl focus:ring-2 focus:ring-blue-600 focus:border-blue-600 transition-all font-medium text-[#0F172A]"
                      placeholder="ex: S04"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-[#475569] uppercase tracking-wider">Capacité</label>
                    <input
                      type="text"
                      value={newSalleData.capacite}
                      onChange={(e) => setNewSalleData({ ...newSalleData, capacite: e.target.value })}
                      className="w-full px-4 py-2 border border-[#E2E8F0] rounded-xl focus:ring-2 focus:ring-blue-600 focus:border-blue-600 transition-all font-medium text-[#0F172A]"
                      placeholder="ex: 2"
                    />
                  </div>
                </div>

                <div className="space-y-1 pt-2">
                  <label className="text-xs font-bold text-[#475569] uppercase tracking-wider">Équipement spécifique (Optionnel)</label>
                  <input
                    type="text"
                    value={newSalleData.equipement}
                    onChange={(e) => setNewSalleData({ ...newSalleData, equipement: e.target.value })}
                    className="w-full px-4 py-2 border border-[#E2E8F0] rounded-xl focus:ring-2 focus:ring-blue-600 focus:border-blue-600 transition-all font-medium text-[#0F172A]"
                    placeholder="ex: Appareil RX Mobile"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 mt-6">
                <button
                  onClick={() => setShowAddRoom(false)}
                  className="px-5 py-2.5 rounded-xl text-sm font-bold text-[#475569] hover:bg-slate-100 transition-all"
                >
                  Annuler
                </button>
                <button
                  onClick={handleSaveSalle}
                  disabled={isSubmitting}
                  className="bg-[#006A8C] text-white rounded-xl px-5 py-2.5 text-sm font-bold transition-all duration-200 hover:scale-105 hover:shadow-lg active:scale-95 flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {isSubmitting ? (
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <span className="material-symbols-outlined text-[18px]">save</span>
                  )}
                  Enregistrer la salle
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Success notification */}
      {isSuccess && (
        <div className="fixed bottom-4 right-4 bg-green-600 text-white px-4 py-3 rounded-xl shadow-lg flex items-center gap-2 z-50">
          <span className="material-symbols-outlined">check_circle</span>
          <span className="text-sm font-medium">Salle ajoutée avec succès !</span>
        </div>
      )}
    </AppShell>
  );
}
