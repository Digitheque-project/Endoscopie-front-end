"use client";

/**
 * Détail d'une prescription archivée (28/11/2026) : tout ce qui a été fait au
 * patient — dossier CPA, check-list avant, déroulé de l'acte, check-list
 * après, résultat et notes du dossier. Lecture seule.
 */
import { useEffect, useState, type ReactNode } from "react";
import { apiJson } from "@/lib/api";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Donnees = { cpa: any; avant: any; operation: any; apres: any; resultat: any; notes: any[] };

const charger = (chemin: string) => apiJson<any>(chemin).then((d) => d?.data ?? d ?? null).catch(() => null);

const dateHeure = (v?: string | null) =>
  v ? new Date(v).toLocaleString("fr-FR", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : null;

const ouiNon = (v: unknown) => (v === true || v === "OUI" ? "Oui" : v === false || v === "NON" ? "Non" : v === "NA" ? "Non applicable" : v ? String(v) : null);

function Ligne({ libelle, valeur }: { libelle: string; valeur: ReactNode }) {
  if (valeur === null || valeur === undefined || valeur === "") return null;
  return (
    <div className="grid grid-cols-[180px_1fr] gap-3 py-1.5 text-sm">
      <span className="font-semibold text-[#64748B]">{libelle}</span>
      <span className="whitespace-pre-line text-[#0F172A]">{valeur}</span>
    </div>
  );
}

function Section({ titre, vide, children }: { titre: string; vide: boolean; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-[#F1F5F9] bg-[#F8FAFC]/60 p-4">
      <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#006A8C]">{titre}</h4>
      {vide ? <p className="text-sm italic text-[#94A3B8]">Non renseigné.</p> : <div className="divide-y divide-[#F1F5F9]">{children}</div>}
    </section>
  );
}

export default function DetailArchiveEndoscopie({
  prescriptionId,
  titre,
  sousTitre,
  onFermer,
}: {
  prescriptionId: string;
  titre: string;
  sousTitre: string;
  onFermer: () => void;
}) {
  const [d, setD] = useState<Donnees | null>(null);

  useEffect(() => {
    const id = encodeURIComponent(prescriptionId);
    Promise.all([
      charger(`/api/dossiers-cpa/prescription/${id}`),
      charger(`/api/checklists/avant/${id}`),
      charger(`/api/operations/${id}`),
      charger(`/api/checklists/apres/${id}`),
      charger(`/api/resultats/${id}`),
      charger(`/api/notes-dossier/${id}`),
    ]).then(([cpa, avant, operation, apres, resultat, notes]) =>
      setD({ cpa, avant, operation, apres, resultat, notes: Array.isArray(notes) ? notes : [] }),
    );
  }, [prescriptionId]);

  useEffect(() => {
    const f = (e: KeyboardEvent) => e.key === "Escape" && onFermer();
    document.addEventListener("keydown", f);
    return () => document.removeEventListener("keydown", f);
  }, [onFermer]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" onClick={(e) => e.target === e.currentTarget && onFermer()}>
      <div role="dialog" aria-modal="true" className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-[#F1F5F9] bg-[#F8FAFC] px-6 py-4">
          <div>
            <h3 className="text-lg font-extrabold text-[#0F172A]">{titre}</h3>
            <p className="text-sm text-[#64748B]">{sousTitre}</p>
          </div>
          <button type="button" onClick={onFermer} aria-label="Fermer" className="text-2xl leading-none text-[#94A3B8] hover:text-[#0F172A]">×</button>
        </div>
        <div className="space-y-4 overflow-y-auto p-6">
          {!d ? (
            <p className="text-sm text-[#94A3B8]">Chargement du dossier…</p>
          ) : (
            <>
              <Section titre="Consultation pré-anesthésique (CPA)" vide={!d.cpa}>
                <Ligne libelle="Statut" valeur={d.cpa?.statut} />
                <Ligne libelle="Type d'anesthésie" valeur={d.cpa?.typeAnesthesie} />
                <Ligne libelle="Date de la CPA" valeur={dateHeure(d.cpa?.dateCpa)} />
                <Ligne libelle="Décision" valeur={d.cpa?.decisionCpa} />
                <Ligne libelle="Date de la VPA" valeur={dateHeure(d.cpa?.dateVpa)} />
                <Ligne libelle="Validée le" valeur={dateHeure(d.cpa?.dateValidation)} />
                <Ligne libelle="Observations" valeur={d.cpa?.observations} />
              </Section>

              <Section titre="Check-list avant l'examen" vide={!d.avant}>
                <Ligne libelle="Identité vérifiée" valeur={ouiNon(d.avant?.identiteVerifiee)} />
                <Ligne libelle="Procédure confirmée" valeur={ouiNon(d.avant?.procedureConfirmee)} />
                <Ligne libelle="Jeûne respecté" valeur={ouiNon(d.avant?.jeuneRespecte)} />
                <Ligne libelle="Anticoagulants arrêtés" valeur={ouiNon(d.avant?.anticoagulantsArretes)} />
                <Ligne libelle="Antibioprophylaxie" valeur={ouiNon(d.avant?.antibioprophylaxie)} />
                <Ligne libelle="Préparation adéquate" valeur={ouiNon(d.avant?.preparationAdequate)} />
                <Ligne libelle="Risques vérifiés" valeur={ouiNon(d.avant?.risquesVerifies)} />
                <Ligne libelle="Matériel disponible" valeur={ouiNon(d.avant?.materielDisponible)} />
                <Ligne libelle="Tenue appropriée" valeur={ouiNon(d.avant?.tenueAppropriee)} />
                <Ligne libelle="Validation collégiale" valeur={ouiNon(d.avant?.validationCollegiale)} />
                <Ligne
                  libelle="Constantes"
                  valeur={[
                    d.avant?.constantes_tension && `TA ${d.avant.constantes_tension}`,
                    d.avant?.constantes_pouls && `Pouls ${d.avant.constantes_pouls}`,
                    d.avant?.constantes_saturation && `SpO2 ${d.avant.constantes_saturation}`,
                  ].filter(Boolean).join(" · ") || null}
                />
                <Ligne libelle="Observations" valeur={d.avant?.observations} />
                <Ligne libelle="Validée" valeur={d.avant ? ouiNon(d.avant.estValide) : null} />
              </Section>

              <Section titre="Déroulé de l'examen" vide={!d.operation}>
                <Ligne libelle="Observations" valeur={d.operation?.observationNotes} />
                <Ligne libelle="Notes médicales" valeur={d.operation?.medicalNotes} />
                <Ligne libelle="Prescription post-acte" valeur={d.operation?.prescriptionPostActe} />
              </Section>

              <Section titre="Check-list après l'examen" vide={!d.apres}>
                <Ligne libelle="Étiquetage confirmé" valeur={ouiNon(d.apres?.confirmationEtiquetage)} />
                <Ligne libelle="Prescriptions post-acte" valeur={ouiNon(d.apres?.prescriptionsPostActe)} />
                <Ligne libelle="Remarques" valeur={d.apres?.remarques} />
                <Ligne libelle="Validée" valeur={d.apres ? ouiNon(d.apres.estValide) : null} />
              </Section>

              <Section titre="Résultat" vide={!d.resultat}>
                <Ligne libelle="Médecin" valeur={d.resultat?.doctorName} />
                <Ligne libelle="Diagnostic principal" valeur={d.resultat?.mainDiagnosis} />
                <Ligne libelle="Observations" valeur={d.resultat?.observations} />
                <Ligne libelle="Détails" valeur={d.resultat?.details} />
                <Ligne libelle="Compte rendu" valeur={d.resultat?.reportText} />
                <Ligne libelle="Biopsie" valeur={d.resultat?.biopsy} />
                <Ligne libelle="Complication" valeur={d.resultat?.complication} />
                <Ligne libelle="Conclusion" valeur={d.resultat?.conclusion} />
                <Ligne libelle="Suivi" valeur={d.resultat?.followUp} />
                <Ligne libelle="Rédigé le" valeur={dateHeure(d.resultat?.dateCreation)} />
              </Section>

              <Section titre="Notes du dossier" vide={d.notes.length === 0}>
                {d.notes.map((n, i) => (
                  <Ligne key={n.id ?? i} libelle={`${dateHeure(n.dateCreation) ?? ""}${n.auteur ? ` — ${n.auteur}` : ""}`} valeur={n.contenu} />
                ))}
              </Section>
            </>
          )}
        </div>
        <div className="flex justify-end gap-3 border-t border-[#F1F5F9] bg-[#F8FAFC] px-6 py-3">
          <button type="button" onClick={onFermer} className="rounded-xl px-5 py-2 text-sm font-bold text-[#64748B] hover:bg-white">Fermer</button>
          <button type="button" onClick={() => window.print()} className="rounded-xl bg-[#006A8C] px-5 py-2 text-sm font-bold text-white hover:bg-[#005A78]">Imprimer</button>
        </div>
      </div>
    </div>
  );
}
