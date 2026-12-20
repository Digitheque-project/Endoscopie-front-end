"use client";
import { BoutonDossierPatient } from "@/components/patient-dossier/BoutonDossierPatient";


import { libelleExamen } from "@/lib/examens-endoscopie";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { apiJson, updateRendezVous } from "@/lib/api";
import { usePatient } from "@/contexts/PatientContext";
import { useAuth } from "@/contexts/AuthContext";
import { PriseEnChargeBadge } from "@/components/patient/PriseEnChargeBadge";
import { capitalizeFirst } from "@/components/voice/formatTranscript";

interface PatientDossierContentProps {
  prescriptionId: string;
  /** Onglet du Fil de prescription d'où vient le médecin (restauré après la décision). */
  tab?: string | null;
}

/** Traduit la priorité brute en badge d'urgence — mêmes règles/couleurs que le Fil de prescription. */
function getUrgenceBadge(priorite?: string | null): { label: string; icon: string; className: string } {
  const p = priorite?.trim().toUpperCase();
  if (p === "STAT" || p === "URGENCE VITALE") {
    return { label: "TRES URGENT", icon: "warning", className: "bg-red-600 text-white animate-pulse" };
  }
  if (p === "URGENT" || p === "URGENCE") {
    return { label: "Urgent", icon: "priority_high", className: "bg-[#EA580C] text-white" };
  }
  return { label: "Normale", icon: "check_circle", className: "bg-success-container text-success" };
}

/** Examen d'une prescription multi-examens, avec la décision du médecin. */
type ExamenGroupe = {
  id: string;
  typeExamen: string;
  statut: string;
  typeAnesthesie?: string | null;
  rdvStatut?: string | null;
  motifRefus?: string | null;
};

const versExamen = (p: any): ExamenGroupe => ({
  id: p.id,
  typeExamen: p.typeExamen,
  statut: p.statut,
  typeAnesthesie: p.rendezVous?.typeAnesthesie ?? null,
  rdvStatut: p.rendezVous?.statut ?? null,
  motifRefus: p.motifRefus ?? null,
});

/**
 * Décision du médecin lisible (20/12/2026) : avant, le Major ne voyait que
 * « Confirmé » / « En attente », jamais ce que le médecin avait décidé.
 */
export function decisionMedecin(e: ExamenGroupe): { label: string; className: string } {
  const annule = e.rdvStatut === "Annulé" || e.statut === "Annulé";
  if (annule) return { label: "Refusé par le médecin", className: "bg-red-100 text-red-700" };
  if (e.statut === "Confirmé" || e.rdvStatut === "Confirmé") {
    return {
      label: e.typeAnesthesie ? `Confirmé · anesthésie ${e.typeAnesthesie.toLowerCase()}` : "Confirmé",
      className: "bg-emerald-100 text-emerald-700",
    };
  }
  if (e.typeAnesthesie) return { label: `Décidé · anesthésie ${e.typeAnesthesie.toLowerCase()}`, className: "bg-sky-100 text-sky-800" };
  if (e.statut === "A planifier") return { label: "À planifier", className: "bg-slate-100 text-slate-700" };
  return { label: "En attente de décision", className: "bg-amber-100 text-amber-800" };
}

function computeAge(dateNaissance?: string | null): number | null {
  if (!dateNaissance) return null;
  const birth = new Date(dateNaissance);
  const now = new Date();
  let age = now.getFullYear() - birth.getFullYear();
  const hasHadBirthdayThisYear =
    now.getMonth() > birth.getMonth() ||
    (now.getMonth() === birth.getMonth() && now.getDate() >= birth.getDate());
  if (!hasHadBirthdayThisYear) age -= 1;
  return age;
}

export function PatientDossierContent({ prescriptionId, tab }: PatientDossierContentProps) {
  const router = useRouter();
  const { setPatientData } = usePatient();
  const { role } = useAuth();
  const [prescription, setPrescription] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [examensGroupe, setExamensGroupe] = useState<ExamenGroupe[]>([]);
  // Action « Notifier Prescripteur » depuis le détail (décision rendue, anesthésie locale).
  const [confirmationEnCours, setConfirmationEnCours] = useState(false);
  const [erreurAction, setErreurAction] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setIsLoading(true);
      setError(null);
      try {
        const data = await apiJson<any>(`/api/prescriptions/${prescriptionId}`);
        if (!cancelled) setPrescription(data);
      } catch (err) {
        if (!cancelled) setError("Impossible de charger ce dossier.");
        console.error("Erreur chargement dossier patient :", err);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [prescriptionId]);

  // Prescription multi-examens (même prescriptionExternalId) : liste tous les examens
  // demandés dans cette même prescription, pas seulement celui de cette ligne — avec le
  // statut propre à CHAQUE examen (chacun a sa propre décision d'anesthésie/confirmation),
  // pour ne pas afficher "confirmé" pour un examen dont le médecin n'a en fait décidé que
  // pour un autre du même groupe.
  useEffect(() => {
    if (!prescription?.prescriptionExternalId) {
      setExamensGroupe(
        prescription
          ? [versExamen(prescription)]
          : [],
      );
      return;
    }
    let cancelled = false;
    apiJson<any[]>("/api/prescriptions")
      .then((all) => {
        if (cancelled) return;
        const exams = (Array.isArray(all) ? all : [])
          .filter((p) => p.prescriptionExternalId === prescription.prescriptionExternalId)
          .map(versExamen)
          .filter((e) => !!e.typeExamen);
        setExamensGroupe(
          exams.length
            ? exams
            : [versExamen(prescription)],
        );
      })
      .catch((e) => {
        console.error("Erreur chargement des examens groupés :", e);
        setExamensGroupe([versExamen(prescription)]);
      });
    return () => {
      cancelled = true;
    };
  }, [prescription?.prescriptionExternalId, prescription?.typeExamen, prescription?.id, prescription?.statut, prescription?.rendezVous?.typeAnesthesie, prescription?.rendezVous?.statut]);

  if (isLoading) {
    return (
      <section className="bg-white rounded-2xl shadow-sm border border-[#F1F5F9] p-8 animate-pulse space-y-4">
        <div className="h-6 w-48 bg-surface-container rounded" />
        <div className="h-4 w-72 bg-surface-container rounded" />
      </section>
    );
  }

  if (error || !prescription) {
    return (
      <section className="bg-white rounded-2xl shadow-sm border border-[#F1F5F9] p-8 text-center text-on-surface-variant">
        {error || "Dossier introuvable."}
      </section>
    );
  }

  const patient = prescription.patient;
  const urgenceBadge = getUrgenceBadge(prescription.priorite);
  const age = computeAge(patient?.dateNaissance);
  const birthDate = patient?.dateNaissance
    ? new Date(patient.dateNaissance).toLocaleDateString("fr-FR")
    : null;
  const prescripteur = prescription.medecinPrescripteur
    ? `Dr. ${prescription.medecinPrescripteur.prenom} ${prescription.medecinPrescripteur.nom}`
    : "Non spécifié";
  // Même règle que l'onglet « À décider » du Fil de prescription : rendez-vous
  // planifié, non annulé, type d'anesthésie pas encore choisi.
  const aDecider =
    role === "MEDECIN" &&
    !!prescription.rendezVous &&
    prescription.rendezVous.statut !== "Annulé" &&
    !prescription.rendezVous.typeAnesthesie;
  const anesthesiste = prescription.dossierCPA?.anesthesiste
    ? `Dr. ${prescription.dossierCPA.anesthesiste.prenom} ${prescription.dossierCPA.anesthesiste.nom}`
    : null;

  // Décision d'anesthésie rendue par le médecin : mêmes actions que le Fil de
  // prescription, directement depuis le détail (ouvert depuis la notification).
  const decisionRendue = role !== "MEDECIN" && prescription.statut === "Décision rendue";
  const typeAnesthesie = prescription.rendezVous?.typeAnesthesie;
  const handleDemanderCpa = () => {
    const params = new URLSearchParams();
    if (prescription.patientId) params.set("patientId", String(prescription.patientId));
    params.set("prescriptionId", String(prescription.id));
    const patientName = patient ? `${patient.nom} ${patient.prenom}` : "";
    if (patientName) params.set("patientName", patientName);
    if (prescription.typeExamen) params.set("procedure", String(prescription.typeExamen));
    if (prescripteur) params.set("prescriber", prescripteur);
    if (prescription.priorite) params.set("priority", String(prescription.priorite));
    router.push(`/demande-cpa?${params.toString()}`);
  };

  const handleNotifierPrescripteur = async () => {
    if (!prescription.rendezVous?.id) return;
    setConfirmationEnCours(true);
    setErreurAction(null);
    try {
      await updateRendezVous(prescription.rendezVous.id, { statut: "Confirmé" });
      setPrescription({ ...prescription, statut: "Confirmé", rendezVous: { ...prescription.rendezVous, statut: "Confirmé" } });
    } catch (err) {
      setErreurAction(err instanceof Error ? err.message : "Erreur lors de l'envoi de la confirmation.");
    } finally {
      setConfirmationEnCours(false);
    }
  };

  const handlePlanifier = () => {
    const patientName = patient ? `${patient.nom} ${patient.prenom}` : "";
    setPatientData({
      patientId: prescription.patientId,
      prescriptionId: prescription.id,
      patientName,
      procedure: prescription.typeExamen,
      prescriber: prescripteur,
      priority: prescription.priorite,
      age: age != null ? String(age) : "",
    });

    const params = new URLSearchParams();
    params.set("prescriptionId", String(prescription.id));
    if (prescription.medecinId) params.set("medecinId", String(prescription.medecinId));
    if (prescription.patientId) params.set("patientId", String(prescription.patientId));
    if (patientName) params.set("patientName", patientName);
    if (prescription.typeExamen) params.set("procedure", String(prescription.typeExamen));
    if (prescripteur) params.set("prescriber", prescripteur);
    if (prescription.priorite) params.set("priority", String(prescription.priorite));
    params.set("from", "patient-dossier");
    // Prescription multi-examens : sans groupExams, /planification-examens n'affiche pas
    // l'interface "X/Y planifiés" du Fil de prescription — même transmission qu'à partir
    // de là (voir handlePlanifier dans app/prescriptions/page.tsx) pour un rendu identique.
    if (examensGroupe.length > 1) {
      params.set(
        "groupExams",
        JSON.stringify(examensGroupe.map((ex) => ({ id: ex.id, procedure: ex.typeExamen, status: ex.statut }))),
      );
    }

    router.push(`/planification-examens?${params.toString()}`);
  };

  return (
    <>
      <section className="bg-white rounded-2xl shadow-sm border border-[#F1F5F9] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="flex items-center gap-5 min-w-0">
          <div className="w-16 h-16 rounded-2xl bg-primary-fixed flex items-center justify-center text-primary shrink-0">
            <span className="material-symbols-outlined text-3xl">person</span>
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-widest text-on-surface-variant mb-1">Patient</p>
            <h2 className="font-headline text-2xl font-extrabold tracking-tight">
              {patient ? `${patient.nom} ${patient.prenom}` : "Patient inconnu"}
            </h2>
            <PriseEnChargeBadge priseEnChargeId={patient?.priseEnChargeId} className="mt-1" />
            <p className="text-sm text-on-surface-variant mt-1">
              {[birthDate ? `Né(e) le ${birthDate}` : null, age != null ? `${age} ans` : null]
                .filter(Boolean)
                .join(" • ")}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {/* Dossier CHU du patient, lisible sans quitter la page (20/12/2026). */}
          <BoutonDossierPatient prescriptionId={String(prescription.id)} />
          <span className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider shrink-0 ${urgenceBadge.className}`}>
            <span className="material-symbols-outlined text-sm">{urgenceBadge.icon}</span>
            {urgenceBadge.label}
          </span>
        </div>
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-2xl shadow-sm border border-[#F1F5F9] p-6 space-y-4">
          <p className="text-xs font-bold uppercase tracking-widest text-on-surface-variant">DETAILS DE LA PRESCRIPTION</p>

          <div className="space-y-6 text-sm text-on-surface-variant overflow-y-auto max-h-[600px] pr-2 custom-scrollbar">
            <section>
              <h4 className="font-bold text-on-surface mb-2 border-b border-[#F1F5F9] pb-1">Renseignements cliniques</h4>
              <p>{prescription.motif || "Aucun renseignement clinique."}</p>
            </section>

            <section>
              <h4 className="font-bold text-on-surface mb-2 border-b border-[#F1F5F9] pb-1">Examen demandé</h4>
              {examensGroupe.length > 1 ? (
                <ul className="space-y-2">
                  {examensGroupe.map((exam) => {
                    const d = decisionMedecin(exam);
                    return (
                      <li key={exam.id} className="space-y-0.5">
                        <div className="flex items-center justify-between gap-3">
                          <span className="font-bold text-lg text-primary">• {libelleExamen(exam.typeExamen)}</span>
                          <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider ${d.className}`}>
                            {d.label}
                          </span>
                        </div>
                        {exam.motifRefus && (exam.rdvStatut === "Annulé" || exam.statut === "Annulé") && (
                          <p className="pl-4 text-xs text-red-700">Motif : {exam.motifRefus}</p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="space-y-1">
                  <p className="font-bold text-lg text-primary">{libelleExamen(prescription.typeExamen)}</p>
                  {prescription.rendezVous && (() => {
                    const d = decisionMedecin(versExamen(prescription));
                    return (
                      <span className={`inline-block rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider ${d.className}`}>
                        {d.label}
                      </span>
                    );
                  })()}
                  {prescription.motifRefus && prescription.rendezVous?.statut === "Annulé" && (
                    <p className="text-xs text-red-700">Motif : {prescription.motifRefus}</p>
                  )}
                </div>
              )}
            </section>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
        <div className={`bg-white rounded-2xl shadow-sm border border-[#F1F5F9] p-6 space-y-3 flex flex-col ${!prescription.alertes ? "sm:col-span-2" : ""}`}>
          <p className="text-lg font-bold">{prescripteur}</p>
          <p className="text-sm text-on-surface-variant">Médecin prescripteur</p>
          {prescription.serviceSourceName && (
            <>
              <p className="text-lg font-bold mt-3">{prescription.serviceSourceName}</p>
              <p className="text-sm text-on-surface-variant">Service prescripteur</p>
            </>
          )}
          {anesthesiste && (
            <>
              <p className="text-lg font-bold mt-3">{anesthesiste}</p>
              <p className="text-sm text-on-surface-variant">Anesthésiste référent</p>
            </>
          )}
          {prescription.rendezVous?.salle && (
            <>
              <p className="text-lg font-bold mt-3">
                {prescription.rendezVous.salle.nom}
                {prescription.rendezVous.salle.numero ? ` (${prescription.rendezVous.salle.numero})` : ""}
              </p>
              <p className="text-sm text-on-surface-variant">Salle</p>
            </>
          )}
        </div>

        {/* Précautions & alertes saisies par le prescripteur d'origine (allergies,
            contre-indications...) — n'apparaît que si le prescripteur en a réellement
            signalé une ; rien à montrer quand le champ est vide (sécurité patient : ne
            garder que le signal utile, pas un champ vide qui distrait). */}
        {prescription.alertes && (
          <div className="bg-error-container/10 rounded-2xl shadow-sm border-2 border-error/40 p-6 space-y-2 flex flex-col">
            <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-error">
              <span className="material-symbols-outlined text-base">warning</span>
              Précautions &amp; Alertes
            </p>
            <p className="text-lg font-bold text-error whitespace-pre-line">{prescription.alertes}</p>
          </div>
        )}
        </div>
      </section>

      {/* Action principale (Planifier, Décider…) sortie de la carte du prescripteur et
          placée en grand, en bas à droite de la page (20/12/2026, demande du Major). */}
      <section className="flex flex-col items-end gap-1">
      <div className="flex justify-end">
        {aDecider ? (
          // Le médecin décide depuis le détail, sans repasser par la liste (où le
          // patient se perd quand elle est longue).
          <button
            type="button"
            onClick={() =>
              router.push(`/decisions-anesthesie/${encodeURIComponent(prescription.id)}?tab=${encodeURIComponent(tab || "a-decider")}`)
            }
            className="px-8 py-3.5 rounded-2xl shadow-lg bg-primary text-white text-base font-bold uppercase tracking-wider hover:bg-[#005a76] hover:scale-105 active:scale-95 transition-all cursor-pointer"
          >
            Décider
          </button>
        ) : decisionRendue && typeAnesthesie === "Générale" ? (
          <button
            type="button"
            onClick={handleDemanderCpa}
            title="Demander la consultation pré-anesthésique au Bloc"
            className="px-8 py-3.5 rounded-2xl shadow-lg bg-[#EA580C] text-white text-base font-bold uppercase tracking-wider hover:opacity-90 hover:scale-105 active:scale-95 transition-all cursor-pointer"
          >
            Demander CPA
          </button>
        ) : decisionRendue && typeAnesthesie === "Locale" ? (
          <button
            type="button"
            disabled={confirmationEnCours}
            onClick={handleNotifierPrescripteur}
            className="px-8 py-3.5 rounded-2xl shadow-lg bg-emerald-600 text-white text-base font-bold uppercase tracking-wider hover:opacity-90 disabled:opacity-50 transition-all cursor-pointer"
          >
            {confirmationEnCours ? "Envoi…" : "Notifier Prescripteur"}
          </button>
        ) : prescription.statut === "A planifier" ? (
          <button
            type="button"
            onClick={handlePlanifier}
            title="Planifier le rendez-vous de cet examen"
            className="px-8 py-3.5 rounded-2xl shadow-lg bg-primary text-white text-base font-bold uppercase tracking-wider hover:bg-[#005a76] hover:scale-105 active:scale-95 transition-all cursor-pointer"
          >
            Planifier
          </button>
        ) : (
          <span className="px-5 py-2.5 rounded-2xl bg-tertiary-fixed text-tertiary text-sm font-bold uppercase tracking-wider">
            {prescription.statut}
          </span>
        )}
      </div>
      {erreurAction && <p className="mt-2 text-right text-xs font-semibold text-error">{erreurAction}</p>}
      </section>
    </>
  );
}
