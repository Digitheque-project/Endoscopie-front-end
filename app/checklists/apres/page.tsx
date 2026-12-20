"use client";


import { libelleExamen } from "@/lib/examens-endoscopie";
import { AppShell, PAGE_CONTENT_CLASS } from "@/components/layout/AppShell";
import { RequireRole } from "@/components/auth/RequireRole";
import { useRouter } from "next/navigation";
import { use, Suspense, useState, useEffect } from "react";
import { apiFetch, apiJson, apiUrl } from "@/lib/api";
import { usePatient } from "@/contexts/PatientContext";
import { fetchSessionSiblings, type SessionInfo } from "@/lib/exam-session";
import { autresExamensDuJour, type AutreExamen } from "@/lib/examens-endoscopie";
import { getExamTypeBadgeClass } from "@/lib/exam-type-colors";
import { capitalizeFirst } from "@/components/voice/formatTranscript";

const checklistItems = [
  {
    icon: "label",
    title: "Confirmation & Étiquetage",
    description: "Confirmation orale du nom de l'acte et étiquetage rigoureux des prélèvements.",
    buttons: ["OUI", "NON", "NA"],
  },
  {
    icon: "history_edu",
    title: "Prescriptions Post-Acte",
    description: "Saisie et vérification des prescriptions médicales pour la phase de réveil.",
    buttons: ["OUI", "NON"],
  },
];

function ChecklistApresContent() {
  const router = useRouter();
  const { patientId, prescriptionId, patientName, procedure, setPatientData } = usePatient();
  const [examensSuivants, setExamensSuivants] = useState<AutreExamen[] | null>(null);

  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [remarques, setRemarques] = useState("");
  // Session groupée — le patient peut avoir plusieurs procédures à faire alors que cette
  // checklist ne porte que sur l'une d'elles : on affiche toutes les procédures du groupe.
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
    "Confirmation & Étiquetage": "confirmationEtiquetage",
    "Prescriptions Post-Acte": "prescriptionsPostActe",
  };

  useEffect(() => {
    async function loadData() {
      if (!prescriptionId) return;
      try {
        const data = await apiJson<any>(`/api/checklists/apres/${prescriptionId}`).catch(() => null);
        const mappedAnswers: Record<string, string> = {};
        if (data) {
          Object.entries(titleToDbKey).forEach(([title, key]) => {
            if (data[key]) mappedAnswers[title] = data[key];
          });
        }

        // Détection automatique : reflète à chaque chargement si le médecin a rédigé la
        // prescription post-acte dans l'opération — se resynchronise même si une valeur
        // (éventuellement obsolète, ex. "NON" déduit avant la rédaction) était déjà enregistrée.
        const previousAnswer = mappedAnswers["Prescriptions Post-Acte"];
        const operation = await apiJson<any>(`/api/operations/${prescriptionId}`).catch(() => null);
        const derivedAnswer = operation?.prescriptionPostActe?.trim() ? "OUI" : "NON";
        mappedAnswers["Prescriptions Post-Acte"] = derivedAnswer;

        setAnswers(mappedAnswers);
        setRemarques(data?.remarques || "");
        if (derivedAnswer !== previousAnswer) {
          saveChecklist(mappedAnswers, data?.remarques || "");
        }
      } catch (err) {
        console.error("Erreur chargement checklist après:", err);
      }
    }
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prescriptionId]);

  const saveChecklist = async (newAnswers: Record<string, string>, newRemarques: string, valider = false) => {
    if (!prescriptionId || !patientId) return;

    const payload = {
      prescriptionId,
      patientId,
      confirmationEtiquetage: newAnswers["Confirmation & Étiquetage"] || null,
      prescriptionsPostActe: newAnswers["Prescriptions Post-Acte"] || null,
      remarques: newRemarques,
      // « Valider et terminer » valide la checklist (20/12/2026) : avant, elle ne l'était que
      // si chaque item avait été cliqué, d'où une checklist après tantôt cochée, tantôt non.
      estValide: valider || Object.keys(titleToDbKey).every(title => !!newAnswers[title]),
    };

    try {
      await apiFetch('/api/checklists/apres', {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    } catch (err) {
      console.error("Erreur sauvegarde:", err);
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
    saveChecklist(nextAnswers, remarques);
  };

  const handleRemarquesChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setRemarques(e.target.value);
  };

  const handleRemarquesBlur = () => {
    saveChecklist(answers, remarques);
  };

  const handleValiderEtTerminer = async () => {
    await saveChecklist(answers, remarques, true);
    // Le patient apparaît désormais automatiquement dans "Comptes rendus" (voir
    // getPendingReports côté backend, déjà basé sur la checklist après validée) — plus
    // besoin de choisir ici, on retourne directement au tableau de bord pour enchaîner
    // sur les autres patients.
    // Autre examen du même patient aujourd'hui (pas sur le même créneau) : on le propose
    // tout de suite au lieu de repasser par le Fil de travail pour le rechercher (16/12).
    const seance = session?.sameSlot ? session.exams.map((e) => e.id) : [];
    const autres = await autresExamensDuJour(patientId || "", [...seance, prescriptionId || ""]);
    if (autres.length > 0) {
      setExamensSuivants(autres);
      return;
    }
    router.push('/');
  };

  const commencerExamen = (examen: AutreExamen) => {
    setPatientData({ patientId: examen.patientId, prescriptionId: examen.id, patientName: patientName || "", procedure: examen.typeExamen });
    if (typeof window !== "undefined") sessionStorage.setItem("workflowStep", "Check-list Avant Endoscopie");
    router.push('/checklists/avant');
  };

  return (
    <RequireRole role="MEDECIN">
    {examensSuivants && (
      <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-3">
        <div role="dialog" aria-modal="true" className="w-full max-w-md space-y-4 rounded-2xl bg-white p-6 shadow-2xl">
          <div>
            <h3 className="text-lg font-extrabold text-[#0F172A]">Examen terminé</h3>
            <p className="mt-1 text-sm text-[#64748B]">
              {patientName || "Ce patient"} a encore {examensSuivants.length > 1 ? `${examensSuivants.length} examens` : "un examen"} aujourd&apos;hui.
            </p>
          </div>
          <div className="space-y-2">
            {examensSuivants.map((e) => (
              <button
                key={e.id}
                type="button"
                onClick={() => commencerExamen(e)}
                className="flex w-full items-center justify-between rounded-xl border border-[#E2E8F0] px-4 py-3 text-left hover:border-[#006A8C] hover:bg-[#F0F7FF]"
              >
                <span className="text-sm font-bold text-[#0F172A]">{libelleExamen(e.typeExamen)}{e.heure ? ` — prévu à ${e.heure.replace(':', ' h ')}` : ''}</span>
                <span className="text-xs font-bold text-[#006A8C]">Commencer</span>
              </button>
            ))}
          </div>
          <div className="flex justify-end">
            <button type="button" onClick={() => router.push('/')} className="rounded-xl px-4 py-2 text-sm font-bold text-[#64748B] hover:bg-slate-100">
              Plus tard (retour à l&apos;accueil)
            </button>
          </div>
        </div>
      </div>
    )}
    <div className="bg-surface text-on-surface pb-24">
      <div className="flex justify-center pt-8 px-4">
        <div className="max-w-[56rem] w-full space-y-5">
          <section className="bg-white rounded-xl p-5 border border-[#E2E8F0] border-l-4 border-l-blue-300 shadow-sm flex items-center justify-between">
            <div className="flex items-center gap-6">
              <div className="w-16 h-16 bg-primary-fixed rounded-xl flex items-center justify-center text-[#004A66]">
                <span className="material-symbols-outlined text-3xl">person</span>
              </div>
              <div>
                <h3 className="font-headline text-xl text-[#004A66]">{patientName}</h3>
              </div>
            </div>
            <div className="text-right px-4 py-2 bg-surface-container-low rounded-xl border-l-4 border-blue-700">
              <p className="text-[10px] font-bold text-[#004A66] uppercase tracking-widest">
                {session?.sameSlot && session.exams.length > 1 ? "Types d'examen" : "Type d'examen"}
              </p>
              {session?.sameSlot && session.exams.length > 1 ? (
                <div className="flex flex-wrap justify-end gap-1.5 mt-1">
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
                <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-bold mt-1 ${getExamTypeBadgeClass(procedure || "")}`}>
                  {libelleExamen(procedure)}
                </span>
              )}
            </div>
          </section>

          <div className="flex items-center gap-4">
            <div className="h-px flex-1 bg-slate-200" />
            <h2 className="font-headline text-[#004A66] text-xl text-center px-4">2. APRÈS L'ENDOSCOPIE</h2>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 text-[#475569] text-xs font-bold whitespace-nowrap">
              <span className="material-symbols-outlined text-sm">checklist</span>
              {Object.keys(answers).filter((k) => answers[k]).length} / {checklistItems.length} complétés
            </span>
            <div className="h-px flex-1 bg-slate-200" />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {checklistItems.map((item, index) => {
              const isAnswered = !!answers[item.title];
              const borderAccent = index === 0 ? "border-l-amber-300" : "border-l-indigo-300";
              return (
              <div key={item.title} className={`relative bg-white rounded-xl p-5 border border-[#E2E8F0] border-l-4 ${borderAccent} shadow-sm space-y-5`}>
                {isAnswered && (
                  <span className="absolute top-3 right-3 flex items-center justify-center w-5 h-5 rounded-full bg-emerald-100 text-emerald-600" title="Renseigné">
                    <span className="material-symbols-outlined text-[14px]">check</span>
                  </span>
                )}
                <div className="flex items-start gap-4 pr-6">
                  <div className="p-2 bg-secondary-container rounded-xl">
                    <span className="material-symbols-outlined text-on-secondary-fixed-variant">{item.icon}</span>
                  </div>
                  <div>
                    <h4 className="font-headline text-on-surface">{item.title}</h4>
                    <p className="text-xs text-[#64748B] mt-1">{item.description}</p>
                  </div>
                </div>
                <div className="flex gap-2">
                  {item.buttons.map((button) => {
                    const isSelected = answers[item.title] === button;
                    return (
                      <button
                        key={button}
                        onClick={() => updateAnswer(item.title, button)}
                        className={`flex-1 py-2.5 text-center rounded-xl border transition-all font-medium ${
                          isSelected
                            ? "bg-primary text-white border-primary shadow-sm"
                            : "bg-[#F8F9FB] text-[#475569] border-[#E2E8F0] hover:bg-slate-100"
                        }`}
                      >
                        {button}
                      </button>
                    );
                  })}
                </div>
              </div>
              );
            })}

            <div className="md:col-span-2 bg-white rounded-xl p-5 border border-[#E2E8F0] border-l-4 border-l-slate-300 shadow-sm space-y-4">
              <div className="flex items-center gap-4">
                <div className="p-2 bg-surface-container-low rounded-xl">
                  <span className="material-symbols-outlined text-[#475569]">rate_review</span>
                </div>
                <h4 className="font-headline text-on-surface">Remarques ou écarts constatés</h4>
              </div>
              <textarea
                value={remarques}
                onChange={handleRemarquesChange}
                onBlur={handleRemarquesBlur}
                className="w-full bg-surface-container-low border-0 border-b-2 border-[#E2E8F0] focus:border-blue-900 focus:ring-0 rounded-t-lg text-sm transition-all"
                placeholder="Décrivez d'éventuelles complications, anomalies ou notes cliniques importantes..."
                rows={4}
              />
            </div>
          </div>
        </div>
      </div>

      <footer className="fixed bottom-0 right-0 w-full lg:w-[calc(100%-16rem)] bg-white border-t border-[#E2E8F0] p-4 shadow-xl z-50">
        <div className="max-w-[896px] mx-auto flex items-center justify-end">

          <button
            onClick={async () => {
              await saveChecklist(answers, remarques);
              // La Prescription Post-Acte (page dédiée) précède désormais directement
              // cette check-list — voir prescription-workflow/page.tsx.
              router.push('/prescription-post-acte');
            }}
            className="px-6 py-3 border border-[#E2E8F0] text-[#475569] rounded-xl font-semibold flex items-center gap-2 transition-all duration-200 hover:scale-105 hover:shadow-lg active:scale-95 hover:bg-slate-50 mr-4"
          >
            <span className="material-symbols-outlined">arrow_back</span>
            Retour à la Prescription Post-Acte
          </button>
          <button onClick={handleValiderEtTerminer} className="px-8 py-3 bg-gradient-to-r from-[#006A8C] to-[#0A7EA4] text-white rounded-xl shadow-lg shadow-blue-900/20 font-semibold flex items-center gap-2 transition-all duration-200 hover:scale-105 hover:shadow-lg active:scale-95 hover:opacity-90">
            Valider et Terminer
            <span className="material-symbols-outlined">arrow_forward</span>
          </button>
        </div>
      </footer>
    </div>
    </RequireRole>
  );
}

export default function ChecklistApresPage() {
  return (
    <AppShell>
      <div className={PAGE_CONTENT_CLASS}>
        <Suspense fallback={<div className="py-8 text-center text-[#64748B] font-bold uppercase tracking-widest">Chargement de la check-list...</div>}>
          <ChecklistApresContent />
        </Suspense>
      </div>
    </AppShell>
  );
}
