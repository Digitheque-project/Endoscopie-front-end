"use client";


import { libelleExamen } from "@/lib/examens-endoscopie";
import { Suspense, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { AppShell, PAGE_CONTENT_CLASS } from "@/components/layout/AppShell";
import { apiJson, verifierStatutCpa, renvoyerCpaAuBloc } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import toast from "react-hot-toast";
import { PriseEnChargeBadge } from "@/components/patient/PriseEnChargeBadge";
import { getExamTypeBadgeClass } from "@/lib/exam-type-colors";
import { libelleStatut } from '@/lib/libelle-statut';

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

const DECISION_STYLES: Record<string, { label: string; className: string; icon: string }> = {
  APTE: { label: "Apte", className: "bg-emerald-100 text-emerald-700", icon: "check_circle" },
  INAPTE: { label: "Inapte", className: "bg-error-container text-error", icon: "cancel" },
  REPORT: { label: "Reportée", className: "bg-amber-100 text-amber-700", icon: "schedule" },
};

function DossierCpaContent() {
  const router = useRouter();
  const { role } = useAuth();
  const params = useParams<{ id: string }>();
  const dossierId = params.id;
  const [dossier, setDossier] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isResending, setIsResending] = useState(false);

  const load = async () => {
    setError(null);
    try {
      const data = await apiJson<any>(`/api/dossiers-cpa/${dossierId}`);
      setDossier(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Impossible de charger ce dossier CPA.");
    }
  };

  useEffect(() => {
    if (!dossierId) return;
    setIsLoading(true);
    load().finally(() => setIsLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dossierId]);

  const handleVerifier = async () => {
    setIsVerifying(true);
    try {
      const result = await verifierStatutCpa(dossierId);
      if (result.blocSync === "en_attente") {
        toast("Le Bloc Opératoire n'a pas encore rendu de décision pour cette CPA.", { icon: "⏳" });
      } else if (result.blocSync === "erreur_bloc" || result.blocSync === "erreur_reseau") {
        toast.error("Impossible de contacter le Bloc Opératoire pour le moment. Réessayez plus tard.");
      } else if (result.blocSync === "synchronise") {
        toast.success("Statut CPA mis à jour.");
      }
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erreur lors de la vérification du statut CPA.");
    } finally {
      setIsVerifying(false);
    }
  };

  const handleRenvoyer = async () => {
    setIsResending(true);
    try {
      await renvoyerCpaAuBloc(dossierId);
      toast.success("Demande CPA envoyée au Bloc Opératoire.");
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Échec de l'envoi au Bloc Opératoire.");
    } finally {
      setIsResending(false);
    }
  };

  const decision = dossier?.decisionCpa ? DECISION_STYLES[dossier.decisionCpa] : null;

  if (role !== "MAJOR" && role !== "MEDECIN") {
    return (
      <AppShell>
        <div className={PAGE_CONTENT_CLASS}>
          <div className="bg-white p-10 rounded-2xl border border-[#F1F5F9] shadow-sm text-center space-y-4">
            <span className="material-symbols-outlined text-4xl text-error">block</span>
            <h3 className="text-xl font-bold text-on-surface">Accès non autorisé</h3>
            <Link
              href="/"
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-bold text-white bg-primary hover:bg-primary/90 transition-all"
            >
              Retour au tableau de bord
            </Link>
          </div>
        </div>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <div className={PAGE_CONTENT_CLASS}>
        <>
          <div className="flex items-center justify-between gap-4">
            <h1 className="font-headline text-2xl font-extrabold text-on-surface tracking-tight">
              Résultat de la CPA
            </h1>
            <button
              type="button"
              onClick={() => router.push("/prescriptions")}
              className="inline-flex items-center gap-2 rounded-xl border border-[#F1F5F9] px-4 py-2 text-sm font-semibold text-on-surface-variant hover:text-primary hover:border-primary transition-all"
            >
              <span className="material-symbols-outlined text-lg">arrow_back</span>
              Retour au fil de prescription
            </button>
          </div>

          {isLoading ? (
            <div className="bg-white rounded-2xl shadow-sm border border-[#F1F5F9] p-6 animate-pulse space-y-4">
              <div className="h-6 w-48 bg-surface-container rounded" />
              <div className="h-4 w-72 bg-surface-container rounded" />
            </div>
          ) : error || !dossier ? (
            <div className="bg-white rounded-2xl shadow-sm border border-[#F1F5F9] p-6 text-center text-on-surface-variant">
              {error || "Dossier CPA introuvable."}
            </div>
          ) : (
            <>
              <section className="bg-white rounded-2xl shadow-sm border border-[#F1F5F9] p-4 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-on-surface-variant mb-0.5">Patient</p>
                  <h2 className="font-headline text-lg font-extrabold tracking-tight">
                    {dossier.patient ? `${dossier.patient.nom} ${dossier.patient.prenom}` : "Patient inconnu"}
                  </h2>
                  <PriseEnChargeBadge priseEnChargeId={dossier.patient?.priseEnChargeId} className="mt-1" />
                  <p className="text-xs text-on-surface-variant mt-0.5">
                    {(() => {
                      const age = computeAge(dossier.patient?.dateNaissance);
                      return age != null ? `${age} ans` : null;
                    })()}
                  </p>
                  {dossier.prescription?.typeExamen && (
                    <span className={`inline-block mt-2 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${getExamTypeBadgeClass(dossier.prescription.typeExamen)}`}>
                      {libelleExamen(dossier.prescription.typeExamen)}
                    </span>
                  )}
                </div>
              </section>

              <section className="bg-white rounded-2xl shadow-md border-2 border-primary/20 p-6 space-y-5">
                <div className="flex items-center justify-between flex-wrap gap-4">
                  <p className="text-base font-bold uppercase tracking-widest text-on-surface">Décision du Bloc Opératoire</p>
                  {decision ? (
                    <span className={`inline-flex items-center gap-2 px-4 py-2 rounded-full text-base font-bold ${decision.className}`}>
                      <span className="material-symbols-outlined text-xl">{decision.icon}</span>
                      {decision.label}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-amber-50 text-amber-700 text-base font-semibold">
                      <span className="material-symbols-outlined text-xl">hourglass_empty</span>
                      En attente de décision
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <h4 className="font-bold text-on-surface mb-1 border-b border-[#F1F5F9] pb-1">Date de la CPA</h4>
                    <p className="text-sm text-on-surface-variant">
                      {dossier.dateCpa
                        ? new Date(dossier.dateCpa).toLocaleDateString("fr-FR", { dateStyle: "long" })
                        : "Non renseignée"}
                    </p>
                  </div>
                  <div>
                    <h4 className="font-bold text-on-surface mb-1 border-b border-[#F1F5F9] pb-1">Anesthésiste</h4>
                    <p className="text-sm text-on-surface-variant">
                      {dossier.anesthesiste ? `Dr. ${dossier.anesthesiste.prenom} ${dossier.anesthesiste.nom}` : "Non renseigné"}
                    </p>
                  </div>
                  <div>
                    <h4 className="font-bold text-on-surface mb-1 border-b border-[#F1F5F9] pb-1">Visite pré-anesthésique (VPA)</h4>
                    <p className="text-sm text-on-surface-variant">
                      {dossier.dateVpa
                        ? `Réalisée le ${new Date(dossier.dateVpa).toLocaleDateString("fr-FR", { dateStyle: "long" })}`
                        : "Non encore réalisée"}
                    </p>
                  </div>
                  <div>
                    <h4 className="font-bold text-on-surface mb-1 border-b border-[#F1F5F9] pb-1">Statut du dossier</h4>
                    <p className="text-sm text-on-surface-variant">{libelleStatut(dossier.statut)}</p>
                  </div>
                </div>

                {/* Ce qui compte une fois la CPA faite : la date de l'examen tient-elle ? */}
                {(dossier.bloc?.decisionOperation || decision) && (() => {
                  const rdv = dossier.prescription?.rendezVous?.dateHeureDebut;
                  // Heure enregistrée telle que saisie à l'Endoscopie : lue sans conversion.
                  const dateExamen = rdv
                    ? new Date(rdv).toLocaleString("fr-FR", { timeZone: "UTC", dateStyle: "long", timeStyle: "short" })
                    : null;
                  const op = dossier.bloc?.decisionOperation as string | null | undefined;
                  const etat =
                    op === "RETENUE"
                      ? { texte: "Date de l'examen maintenue", classe: "border-emerald-200 bg-emerald-50 text-emerald-800", icone: "event_available" }
                      : op === "REPORTEE"
                        ? { texte: "Examen à reporter : choisir une nouvelle date", classe: "border-amber-200 bg-amber-50 text-amber-800", icone: "event_repeat" }
                        : op === "REFUSEE"
                          ? { texte: "Examen impossible : refusé par le Bloc", classe: "border-red-200 bg-red-50 text-red-800", icone: "event_busy" }
                          : { texte: "Le Bloc n'a pas encore précisé si la date est maintenue", classe: "border-slate-200 bg-slate-50 text-slate-700", icone: "help" };
                  return (
                    <div className={`rounded-xl border-2 p-4 flex items-start gap-3 ${etat.classe}`}>
                      <span className="material-symbols-outlined text-2xl">{etat.icone}</span>
                      <div>
                        <p className="text-base font-extrabold">{etat.texte}</p>
                        {dateExamen && <p className="text-sm mt-0.5">Examen prévu le {dateExamen}</p>}
                        {op !== "RETENUE" && dossier.bloc?.motifRefus && (
                          <p className="text-sm mt-1 font-semibold">Motif : {dossier.bloc.motifRefus}</p>
                        )}
                      </div>
                    </div>
                  );
                })()}

                <div>
                  <h4 className="font-bold text-on-surface mb-2 border-b border-[#F1F5F9] pb-1">Observations</h4>
                  <p className="text-sm text-on-surface-variant whitespace-pre-wrap">
                    {dossier.observations || dossier.bloc?.observations || "Aucune observation."}
                  </p>
                </div>

                {/* Ce que le Bloc a saisi, lu en direct au Bloc (rien de stocké ici). */}
                {dossier.bloc && (() => {
                  const b = dossier.bloc;
                  const jour = (v?: string | null) =>
                    v ? new Date(v).toLocaleDateString("fr-FR", { timeZone: "UTC", dateStyle: "long" }) : null;
                  const libelleStatut: Record<string, string> = {
                    EN_ATTENTE: "En attente de planification",
                    CPA_PLANIFIEE: "CPA planifiée",
                    CPA_REALISEE: "CPA réalisée",
                    VPA_PLANIFIEE: "Vérification veille planifiée",
                    VPA_REALISEE: "Vérification veille réalisée",
                    CONFIRMEE: "Confirmée",
                    REPORTEE: "Reportée",
                    ANNULEE: "Annulée",
                  };
                  const lignes: [string, string | null][] = [
                    ["Statut au Bloc", b.statut ? libelleStatut[b.statut] ?? b.statut : null],
                    ["CPA planifiée le", jour(b.dateCpaPlanifiee)],
                    ["CPA réalisée le", jour(b.dateCpa)],
                    ["Vérification veille planifiée le", jour(b.dateVpaPlanifiee)],
                    ["Décision du Bloc", b.decision],
                    ["Motif (inapte / report)", b.motifRefus],
                    ["Observations du Bloc", b.observations && b.observations !== dossier.observations ? b.observations : null],
                  ];
                  const visibles = lignes.filter(([, v]) => v);
                  if (visibles.length === 0) return null;
                  return (
                    <div className="rounded-xl border border-primary/15 bg-primary/5 p-4">
                      <h4 className="font-bold text-on-surface mb-3 flex items-center gap-2">
                        <span className="material-symbols-outlined text-primary text-lg">local_hospital</span>
                        Informations du Bloc opératoire
                      </h4>
                      <dl className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {visibles.map(([label, valeur]) => (
                          <div key={label}>
                            <dt className="text-xs font-bold uppercase tracking-wide text-on-surface-variant">{label}</dt>
                            <dd className={`text-sm whitespace-pre-wrap ${label.startsWith("Motif") ? "font-semibold text-error" : "text-on-surface"}`}>{valeur}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  );
                })()}

                {role === "MAJOR" && !dossier.blocDemandeId && (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex items-center justify-between gap-4 flex-wrap">
                    <p className="text-sm text-amber-800 flex items-center gap-2">
                      <span className="material-symbols-outlined text-lg">warning</span>
                      Cette demande n&apos;a pas encore été reçue par le Bloc Opératoire.
                    </p>
                    <button
                      type="button"
                      disabled={isResending}
                      onClick={handleRenvoyer}
                      className="inline-flex items-center gap-2 rounded-xl bg-amber-600 px-5 py-2.5 text-sm font-bold text-white hover:opacity-90 transition-opacity disabled:opacity-50"
                    >
                      <span className="material-symbols-outlined text-lg">send</span>
                      {isResending ? "Envoi…" : "Renvoyer au Bloc"}
                    </button>
                  </div>
                )}

                {/* Une fois la CPA réalisée (décision rendue), il n'y a plus rien à vérifier au Bloc. */}
                {role === "MAJOR" && !decision && (
                  <div className="flex justify-end pt-2">
                    <button
                      type="button"
                      disabled={isVerifying}
                      onClick={handleVerifier}
                      className="inline-flex items-center gap-2 rounded-xl bg-primary px-6 py-3 text-sm font-bold text-white hover:bg-[#005a76] transition-opacity disabled:opacity-50"
                    >
                      <span className="material-symbols-outlined text-lg">refresh</span>
                      {isVerifying ? "Vérification…" : "Vérifier à nouveau auprès du Bloc"}
                    </button>
                  </div>
                )}
              </section>
            </>
          )}
        </>
      </div>
    </AppShell>
  );
}

export default function DossierCpaPage() {
  return (
    <Suspense fallback={null}>
      <DossierCpaContent />
    </Suspense>
  );
}
