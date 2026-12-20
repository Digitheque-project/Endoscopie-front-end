"use client";


import { libelleExamen } from "@/lib/examens-endoscopie";
import { useState, useEffect, use, Suspense } from "react";
import { AppShell, PAGE_CONTENT_CLASS } from "@/components/layout/AppShell";
import { RequireRole } from "@/components/auth/RequireRole";
import { useRouter } from "next/navigation";
import WorkflowProgressIndicator from "@/components/workflow/WorkflowProgressIndicator";
import { apiFetch, apiJson, apiUrl } from "@/lib/api";
import { usePatient } from "@/contexts/PatientContext";
import { fetchSessionSiblings, type SessionInfo } from "@/lib/exam-session";
import { getExamTypeBadgeClass } from "@/lib/exam-type-colors";
import { capitalizeFirst } from "@/components/voice/formatTranscript";
import { FUSEAU_NAIF } from "@/lib/date-naive";

const checklistItems = [
  {
    icon: "how_to_reg",
    title: "Identite du patient verifiee",
    buttons: ["OUI", "NON"],
    primary: true,
  },
  {
    icon: "medical_information",
    title: "Type d'endoscopie confirme",
    buttons: ["OUI", "NON"],
    primary: true,
  },
  {
    icon: "inventory",
    title: "Materiel dispo. (Endo/Anesth)",
    buttons: ["OUI", "NON"],
  },
  {
    icon: "report_problem",
    title: "Risques (Allergie, Intub, Saignement)",
    buttons: ["OUI", "NON"],
    danger: true,
  },
  {
    icon: "no_meals",
    title: "Patient a jeun",
    buttons: ["OUI", "NON"],
    primary: true,
  },
  {
    icon: "sanitizer",
    title: "Preparation adequate",
    buttons: ["OUI", "NON"],
  },
  {
    icon: "groups",
    title: "Validation collégiale clinique",
    buttons: ["OUI", "NON"],
  },
  {
    icon: "medication",
    title: "Gestion des antiagrégants/anticoagulants",
    buttons: ["OUI", "NON", "NA"],
  },
  {
    icon: "vaccines",
    title: "Antibioprophylaxie",
    buttons: ["OUI", "NON", "NA"],
  },
  {
    icon: "checkroom",
    title: "Tenue du patient",
    buttons: ["OUI", "NON"],
  },
];

// La CPA (consultation pré-anesthésique) doit être favorable avant de pouvoir
// valider la checklist avant-examen — sécurité patient.
const BLOCKING_CPA_DECISIONS = new Set(["INAPTE", "REPORT"]);

function ChecklistAvantContent() {
  const router = useRouter();
  const { patientId, prescriptionId, patientName, procedure } = usePatient();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [cpaDecision, setCpaDecision] = useState<string | null>(null);
  // Rendez-vous et prescripteur réels (à la place des valeurs d'exemple d'origine).
  const [rdvInfo, setRdvInfo] = useState<{
    date: string | null;
    salle: string | null;
    prescripteur: string | null;
    serviceSource: string | null;
  } | null>(null);
  const isCpaBlocked = BLOCKING_CPA_DECISIONS.has(cpaDecision || "");
  // Session groupée (plusieurs examens du même patient sur le même créneau) — le patient
  // peut avoir plusieurs procédures à faire alors que cette checklist ne porte que sur
  // l'une d'elles : on affiche donc toutes les procédures du groupe, pas seulement celle
  // de la prescription courante.
  const [session, setSession] = useState<SessionInfo | null>(null);

  useEffect(() => {
    if (!prescriptionId) {
      setSession(null);
      return;
    }
    let cancelled = false;
    fetchSessionSiblings(prescriptionId)
      .then((s) => { if (!cancelled) setSession(s); })
      .catch(() => { if (!cancelled) setSession(null); });
    return () => { cancelled = true; };
  }, [prescriptionId]);

  const titleToDbKey: Record<string, string> = {
    "Identite du patient verifiee": "identiteVerifiee",
    "Type d'endoscopie confirme": "procedureConfirmee",
    "Materiel dispo. (Endo/Anesth)": "materielDisponible",
    "Risques (Allergie, Intub, Saignement)": "risquesVerifies",
    "Patient a jeun": "jeuneRespecte",
    "Preparation adequate": "preparationAdequate",
    "Validation collégiale clinique": "validationCollegiale",
    "Gestion des antiagrégants/anticoagulants": "anticoagulantsArretes",
    "Antibioprophylaxie": "antibioprophylaxie",
    "Tenue du patient": "tenueAppropriee",
  };

  useEffect(() => {
    async function loadData() {
      if (!prescriptionId) {
        setIsLoading(false);
        return;
      }
      try {
        const [data, prescription] = await Promise.all([
          apiJson<any>(`/api/checklists/avant/${prescriptionId}`),
          apiJson<any>(`/api/prescriptions/${prescriptionId}`).catch(() => null),
        ]);
        if (data) {
          const mappedAnswers: Record<string, string> = {};
          Object.entries(titleToDbKey).forEach(([title, key]) => {
            const value = data[key];
            // "Antibioprophylaxie" / "Gestion des antiagrégants..." : stockés en texte
            // ("OUI"/"NON"/"NA", voir saveChecklist) — les autres items restent des
            // booléens classiques.
            if (typeof value === "string") {
              if (value === "OUI" || value === "NON" || value === "NA") mappedAnswers[title] = value;
            } else if (value === true) mappedAnswers[title] = "OUI";
            else if (value === false) mappedAnswers[title] = "NON";
          });
          setAnswers(mappedAnswers);
        }
        setCpaDecision(prescription?.dossierCPA?.decisionCpa ?? null);
        if (prescription) {
          const rdv = prescription.rendezVous;
          const medecin = prescription.medecinPrescripteur;
          setRdvInfo({
            date: rdv?.dateHeureDebut
              ? new Date(rdv.dateHeureDebut).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short", ...FUSEAU_NAIF })
              : null,
            salle: rdv?.salle ? `${rdv.salle.nom}${rdv.salle.numero ? ` (${rdv.salle.numero})` : ""}` : null,
            prescripteur: medecin ? `Dr. ${medecin.prenom ?? ""} ${medecin.nom ?? ""}`.replace(/\s+/g, " ").trim() : null,
            serviceSource: prescription.serviceSourceName ?? null,
          });
        }
      } catch (err) {
        console.error("Erreur lors du chargement de la checklist:", err);
      } finally {
        setIsLoading(false);
      }
    }
    loadData();
  }, [prescriptionId]);

  const saveChecklist = async (newAnswers: Record<string, string>) => {
    if (!prescriptionId || !patientId) {
      console.error("Impossible de sauvegarder: identifiants manquants", { prescriptionId, patientId });
      return;
    }

    const payload: any = {
      prescriptionId: prescriptionId,
      rendezVousId: null,
      patientId: patientId,
      identiteVerifiee: newAnswers["Identite du patient verifiee"] === "OUI",
      procedureConfirmee: newAnswers["Type d'endoscopie confirme"] === "OUI",
      materielDisponible: newAnswers["Materiel dispo. (Endo/Anesth)"] === "OUI",
      risquesVerifies: newAnswers["Risques (Allergie, Intub, Saignement)"] === "OUI",
      jeuneRespecte: newAnswers["Patient a jeun"] === "OUI",
      preparationAdequate: newAnswers["Preparation adequate"] === "OUI",
      validationCollegiale: newAnswers["Validation collégiale clinique"] === "OUI",
      // Texte brut ("OUI"/"NON"/"NA") — pas de coercion en booléen ici, sinon "NA"
      // (non applicable à ce patient) redevient indiscernable de "NON" (voir estValide
      // ci-dessous, et schema.prisma pour le pourquoi de ce choix).
      anticoagulantsArretes: newAnswers["Gestion des antiagrégants/anticoagulants"] || null,
      antibioprophylaxie: newAnswers["Antibioprophylaxie"] || null,
      tenueAppropriee: newAnswers["Tenue du patient"] === "OUI",
      // "Valide" = chaque item a une réponse concluante : "OUI", ou "NA" pour les deux
      // items qui l'autorisent (non applicable à ce patient — pas un oubli). "NON" reste
      // bloquant : un vrai risque signalé ne doit pas se fondre dans "checklist complète".
      // Checklist « validée » = remplie : chaque item a reçu une réponse (20/12/2026). Un
      // « NON » est une réponse (risque signalé, affiché en rouge dans le dossier de séance)
      // et non un oubli : avant, un seul « NON » laissait la checklist « jamais cochée ».
      estValide: checklistItems.every((item) => {
        const answer = newAnswers[item.title];
        return !!answer && item.buttons.includes(answer);
      }),
    };

    try {
      const resp = await apiFetch('/api/checklists/avant', {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!resp.ok) {
        const errorData = await resp.json();
        console.error("Erreur serveur lors de la sauvegarde:", errorData);
      }
    } catch (err) {
      console.error("Erreur réseau lors de la sauvegarde:", err);
    }
  };

  const updateAnswer = (itemTitle: string, selected: string) => {
    const isSameSelection = answers[itemTitle] === selected;
    const nextAnswers = {
      ...answers,
      [itemTitle]: isSameSelection ? "" : selected,
    };

    if (isSameSelection) {
      delete nextAnswers[itemTitle];
    }

    setAnswers(nextAnswers);
    saveChecklist(nextAnswers);
  };

  const handleRetourWorkflow = () => {
    router.push('/');
  };

  return (
    <RequireRole role="MEDECIN">
    <div className="bg-surface text-on-surface pb-16">
      <div className="flex justify-center">
        <div className="max-w-[56rem] w-full space-y-4">
          <WorkflowProgressIndicator />

          {isCpaBlocked && (
            <div className="flex items-center gap-3 rounded-xl border border-error/30 bg-error-container/20 p-4 text-error">
              <span className="material-symbols-outlined text-2xl">report_problem</span>
              <div>
                <p className="font-bold">
                  {cpaDecision === "REPORT" ? "CPA reportée" : "CPA défavorable"}
                </p>
                <p className="text-sm">
                  Le parcours ne peut pas continuer tant que la consultation pré-anesthésique
                  n&apos;est pas favorable. La validation de la checklist est désactivée.
                </p>
              </div>
            </div>
          )}

          <section className="bg-white rounded-xl shadow-sm border border-[#F1F5F9] p-3">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="flex items-start gap-3 pl-3 border-l-4 border-l-blue-300">
                <div className="w-9 h-9 rounded-full bg-primary-fixed flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[18px] text-on-primary-fixed-variant">person</span>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-widest text-[#64748B] font-bold mb-0.5">Patient</p>
                  <h2 className="font-headline text-base text-[#004A66]">{patientName}</h2>
                </div>
              </div>
              <div className="space-y-2 pl-3 border-l-4 border-l-slate-200">
                <div>
                  <p className="text-[10px] uppercase tracking-widest text-[#64748B] font-bold mb-0.5">
                    {session?.sameSlot && session.exams.length > 1 ? "Procédures" : "Procédure"}
                  </p>
                  {session?.sameSlot && session.exams.length > 1 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {session.exams.map((exam) => (
                        <span
                          key={exam.id}
                          className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-bold ${getExamTypeBadgeClass(exam.typeExamen)}`}
                        >
                          {libelleExamen(exam.typeExamen)}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-bold ${getExamTypeBadgeClass(procedure || "")}`}>
                      {libelleExamen(procedure)}
                    </span>
                  )}
                  <p className="text-sm text-[#475569] mt-1">Date : {rdvInfo?.date ?? "non planifiée"}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-widest text-[#64748B] font-bold mb-0.5">Salle</p>
                  <p className="text-sm text-[#0F172A]">{rdvInfo?.salle ?? "Non renseignée"}</p>
                </div>
              </div>
              <div className="space-y-2 pl-3 border-l-4 border-l-violet-200">
                <div>
                  <p className="text-[10px] uppercase tracking-widest text-[#64748B] font-bold mb-0.5">Médecin prescripteur</p>
                  <p className="text-sm text-[#0F172A]">{rdvInfo?.prescripteur ?? "Non renseigné"}</p>
                </div>
                {rdvInfo?.serviceSource && (
                  <div>
                    <p className="text-[10px] uppercase tracking-widest text-[#64748B] font-bold mb-0.5">Service prescripteur</p>
                    <p className="text-sm text-[#0F172A]">{rdvInfo.serviceSource}</p>
                  </div>
                )}
              </div>
            </div>
          </section>

          <section className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="w-8 h-8 rounded-full bg-blue-900 text-white flex items-center justify-center font-bold">1</span>
                <h3 className="font-headline text-xl text-[#004A66]">1. AVANT L'ENDOSCOPIE</h3>
              </div>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 text-[#475569] text-xs font-bold">
                <span className="material-symbols-outlined text-sm">checklist</span>
                {Object.keys(answers).filter((k) => answers[k]).length} / {checklistItems.length} complétés
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {checklistItems.map((item) => {
                const isAnswered = !!answers[item.title];
                const borderAccent = item.danger ? "border-l-red-300" : "border-l-blue-300";
                return (
                <div key={item.title} className={`relative bg-white p-4 rounded-xl border border-[#F1F5F9] border-l-4 ${borderAccent} shadow-sm flex flex-col justify-between hover:shadow-md transition-shadow`}>
                  {isAnswered && (
                    <span className="absolute top-2.5 right-2.5 flex items-center justify-center w-5 h-5 rounded-full bg-emerald-100 text-emerald-600" title="Renseigné">
                      <span className="material-symbols-outlined text-[14px]">check</span>
                    </span>
                  )}
                  <div className="flex items-start gap-3 mb-2 pr-6">
                    <span className={`material-symbols-outlined ${item.danger ? "text-error" : "text-blue-700"}`}>{item.icon}</span>
                    <span className="text-sm font-medium text-[#0F172A]">{item.title}</span>
                  </div>
                  <div className={`flex gap-2 ${item.buttons.length === 3 ? "gap-1" : ""}`}>
                    {item.buttons.map((label) => {
                      const isSelected = answers[item.title] === label;
                      let buttonColorClass = "border-slate-200 text-slate-600 bg-white hover:bg-slate-50";

                      if (isSelected) {
                        if (item.danger) {
                          if (label === "OUI") buttonColorClass = "border-red-500 bg-red-500 text-white shadow-md shadow-red-500/20";
                          else if (label === "NON") buttonColorClass = "border-emerald-500 bg-emerald-500 text-white shadow-md shadow-emerald-500/20";
                        } else {
                          if (label === "OUI") buttonColorClass = "border-blue-600 bg-blue-600 text-white shadow-md shadow-blue-600/20";
                          else if (label === "NON") buttonColorClass = "border-slate-500 bg-slate-500 text-white shadow-md shadow-slate-500/20";
                          else if (label === "N/A" || label === "NA") buttonColorClass = "border-slate-600 bg-slate-600 text-white shadow-md shadow-slate-600/20";
                        }
                      }

                      return (
                        <button
                          key={label}
                          type="button"
                          disabled={isCpaBlocked}
                          onClick={() => updateAnswer(item.title, label)}
                          className={`flex-1 py-1.5 text-center rounded-xl border text-sm font-semibold transition-all duration-200 hover:scale-105 hover:shadow-lg active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:scale-100 disabled:hover:shadow-none ${buttonColorClass}`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>
                );
              })}
            </div>
          </section>
        </div>
      </div>

      <footer className="fixed bottom-0 right-0 w-full lg:w-[calc(100%-16rem)] bg-white border-t border-[#E2E8F0] p-4 shadow-xl z-50">
        <div className="max-w-[896px] mx-auto flex items-center justify-end">

          <button onClick={handleRetourWorkflow} className="px-6 py-3 border border-[#E2E8F0] text-[#475569] rounded-xl font-semibold flex items-center gap-2 transition-all duration-200 hover:scale-105 hover:shadow-lg active:scale-95 hover:bg-slate-50 mr-4">
            <span className="material-symbols-outlined">arrow_back</span>
            Retour au programme du jour
          </button>
          <button
            disabled={isCpaBlocked}
            onClick={async () => {
              await saveChecklist(answers);
              router.push('/prescription-workflow');
            }}
            className="px-8 py-3 bg-gradient-to-r from-[#006A8C] to-[#0A7EA4] text-white rounded-xl shadow-lg shadow-blue-900/20 font-semibold flex items-center gap-2 transition-all duration-200 hover:scale-105 hover:shadow-lg active:scale-95 hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:scale-100 disabled:hover:shadow-none"
          >
            Passer à l'opération
            <span className="material-symbols-outlined">arrow_forward</span>
          </button>
        </div>
      </footer>
    </div>
    </RequireRole>
  );
}

export default function ChecklistAvantPage() {
  return (
    <AppShell>
      <div className={PAGE_CONTENT_CLASS}>
        <Suspense fallback={<div className="py-8 text-center text-[#64748B] font-bold uppercase tracking-widest">Chargement des données...</div>}>
          <ChecklistAvantContent />
        </Suspense>
      </div>
    </AppShell>
  );
}
