"use client";

/**
 * Détail d'une prescription archivée : TOUT ce qui a été fait au patient — demande,
 * rendez-vous, dossier CPA, check-list avant, déroulé de l'examen (dictée comprise),
 * check-list après, compte rendu complet (constatations organe par organe, matériel,
 * gestes spécifiques…) et notes du dossier. Lecture seule.
 *
 * Exigence médico-légale (16/12/2026) : aucune information enregistrée ne doit manquer.
 * L'affichage est donc générique : chaque champ reçu du serveur est affiché (libellé
 * français connu, sinon déduit du nom du champ) ; seuls les identifiants techniques sont
 * masqués. Un champ ajouté plus tard apparaîtra donc sans modifier ce fichier.
 */
import { useEffect, useState, type ReactNode } from "react";
import { apiJson } from "@/lib/api";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Donnees = { prescription: any; cpa: any; avant: any; operation: any; apres: any; resultat: any; notes: any[] };

const charger = (chemin: string) => apiJson<any>(chemin).then((d) => d?.data ?? d ?? null).catch(() => null);

const LIBELLES: Record<string, string> = {
  // Demande
  typeExamen: "Examen", motif: "Motif / renseignements", examensComplementaires: "Examens complémentaires",
  motifRefus: "Motif du refus", priorite: "Priorité", statut: "Statut", dateDemande: "Date de la demande",
  serviceSourceName: "Service prescripteur", alertes: "Précautions & alertes", medecinPrescripteur: "Prescripteur",
  // Rendez-vous
  dateHeureDebut: "Début", dateHeureFin: "Fin", typeAnesthesie: "Type d'anesthésie", notesCliniques: "Notes cliniques",
  typeExamenSecondaire: "Examen associé (même séance)", salle: "Salle", nom: "Nom", prenom: "Prénom", prenoms: "Prénoms",
  // CPA
  observations: "Observations", dateValidation: "Validée le", decisionCpa: "Décision", dateCpa: "Date de la CPA", dateVpa: "Date de la VPA",
  // Check-list avant
  identiteVerifiee: "Identité vérifiée", procedureConfirmee: "Procédure confirmée", jeuneRespecte: "Jeûne respecté",
  anticoagulantsArretes: "Anticoagulants arrêtés", antibioprophylaxie: "Antibioprophylaxie", preparationAdequate: "Préparation adéquate",
  risquesVerifies: "Risques vérifiés", materielDisponible: "Matériel disponible", tenueAppropriee: "Tenue appropriée",
  validationCollegiale: "Validation collégiale", constantes_tension: "Tension artérielle", constantes_pouls: "Pouls",
  constantes_saturation: "Saturation (SpO2)", estValide: "Validée",
  // Opération
  observationNotes: "Constatations dictées", medicalNotes: "Notes complémentaires", voiceTranscripts: "Transcription de la dictée",
  prescriptionPostActe: "Prescription post-acte",
  // Check-list après
  confirmationEtiquetage: "Étiquetage des prélèvements confirmé", prescriptionsPostActe: "Prescriptions post-acte faites", remarques: "Remarques",
  // Compte rendu
  doctorName: "Médecin", responsableExamen: "Médecin responsable du compte rendu", mainDiagnosis: "Diagnostic principal",
  reportText: "Compte rendu", biopsy: "Biopsie", complication: "Complication", conclusion: "Conclusion", followUp: "Suivi",
  recommandations: "Recommandations", isPublicShared: "Partagé par lien", sharedAt: "Partagé le",
  responsable: "Patient (compte rendu)", age: "Âge", genre: "Genre", indication: "Indication", prescripteur: "Prescripteur",
  endoscopistes: "Équipe", conditionExamen: "Condition de l'examen", operateur: "Opérateur", infirmieres: "Infirmier(ère)s",
  medecinAnesthesiste: "Médecin anesthésiste", rendezVous: "Matériel et désinfection", endoscope: "Endoscope(s)",
  preDesinfection: "Pré-désinfection", desinfection: "Désinfection", kitLigature: "Kit de ligature",
  elastiquesCharges: "Élastiques chargés", elastiquesUtilises: "Élastiques utilisés", constatations: "Constatations",
  preparationColique: "Préparation colique", toucherRectal: "Toucher rectal", anus: "Anus", rectum: "Rectum", sigmoid: "Sigmoïde",
  colon: "Côlon", caecum: "Cæcum", valvuleIleoCaecaie: "Valvule iléo-cæcale", ileonTerminal: "Iléon terminal",
  oesophage: "Œsophage", cardia: "Cardia", estomac: "Estomac", pylore: "Pylore", bulbe: "Bulbe", duodenum: "Duodénum",
  ligatureSpecifique: "Ligature", gradeVarices: "Grade des varices", nombreLigatures: "Nombre de ligatures",
  saignementActif: "Saignement actif", resultat: "Résultat", injectionSpecifique: "Injection de colle", siteInjection: "Site d'injection",
  typeColle: "Type de colle", volumeInjecte: "Volume injecté", nombreSeances: "Nombre de séances",
  dilatationSpecifique: "Dilatation", localisationStenose: "Localisation de la sténose", calibreAvant: "Calibre avant",
  calibreApres: "Calibre après", typeDilatateur: "Type de dilatateur", extractionSpecifique: "Extraction de corps étranger",
  natureCE: "Nature du corps étranger", localisation: "Localisation", technique: "Technique",
  // Traçabilité
  dateCreation: "Créé le", dateModification: "Dernière modification", auteur: "Auteur", contenu: "Contenu",
};

const VALEURS: Record<string, string> = {
  anesthesie_locale: "Anesthésie locale", anesthesie_generale: "Anesthésie générale",
  OUI: "Oui", NON: "Non", NA: "Non applicable",
};

// Identifiants et données techniques : jamais affichés (règle du projet).
const estTechnique = (cle: string) =>
  cle === "id" || /Id$/.test(cle) || cle === "publicToken" || cle === "details" || cle === "patient";

const libelle = (cle: string) =>
  LIBELLES[cle] ?? cle.replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());

const DATE_ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const dateHeure = (v: string) =>
  new Date(v).toLocaleString("fr-FR", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

const estVide = (v: unknown): boolean =>
  v === null || v === undefined || v === "" ||
  (Array.isArray(v) && v.every(estVide)) ||
  (typeof v === "object" && !Array.isArray(v) && Object.entries(v as object).every(([k, x]) => estTechnique(k) || estVide(x)));

/** Analyse une chaîne JSON enregistrée telle quelle (dictée, alertes…) pour l'afficher lisiblement. */
function deplier(v: unknown): unknown {
  if (typeof v !== "string") return v;
  const t = v.trim();
  if (!(t.startsWith("{") || t.startsWith("["))) return v;
  try { return JSON.parse(t); } catch { return v; }
}

function Valeur({ v }: { v: unknown }): ReactNode {
  const x = deplier(v);
  if (typeof x === "boolean") return x ? "Oui" : "Non";
  if (typeof x === "number") return String(x);
  if (typeof x === "string") return DATE_ISO.test(x) ? dateHeure(x) : VALEURS[x] ?? x;
  if (Array.isArray(x)) {
    const elems = x.filter((e) => !estVide(e));
    if (elems.every((e) => typeof e !== "object")) return elems.map((e) => (typeof e === "string" ? VALEURS[e] ?? e : String(e))).join(", ");
    return <div className="space-y-2">{elems.map((e, i) => <div key={i} className="rounded-lg border border-[#E2E8F0] bg-white p-2"><Champs objet={e} /></div>)}</div>;
  }
  if (x && typeof x === "object") return <div className="rounded-lg border border-[#E2E8F0] bg-white p-2"><Champs objet={x} /></div>;
  return null;
}

function Champs({ objet, exclure = [] }: { objet: any; exclure?: string[] }) {
  const entrees = Object.entries(objet ?? {}).filter(([k, v]) => !estTechnique(k) && !exclure.includes(k) && !estVide(v));
  return (
    <div className="divide-y divide-[#F1F5F9]">
      {entrees.map(([k, v]) => (
        <div key={k} className="grid grid-cols-1 gap-1 py-1.5 text-sm sm:grid-cols-[200px_1fr] sm:gap-3">
          <span className="font-semibold text-[#64748B]">{libelle(k)}</span>
          <span className="min-w-0 whitespace-pre-line break-words text-[#0F172A]"><Valeur v={v} /></span>
        </div>
      ))}
    </div>
  );
}

function Section({ titre, objet, exclure = [] }: { titre: string; objet: any; exclure?: string[] }) {
  const vide = !objet || Object.entries(objet).every(([k, v]) => estTechnique(k) || exclure.includes(k) || estVide(v));
  return (
    <section className="break-inside-avoid rounded-xl border border-[#F1F5F9] bg-[#F8FAFC]/60 p-4">
      <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#006A8C]">{titre}</h4>
      {vide ? <p className="text-sm italic text-[#94A3B8]">Non renseigné.</p> : <Champs objet={objet} exclure={exclure} />}
    </section>
  );
}

// Relations de la prescription déjà présentées dans leur propre section.
const RELATIONS = ["checklistAvant", "checklistApres", "dossierCPA", "resultatEndoscopie", "operationEndoscopie", "rendezVous", "notes"];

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
      charger(`/api/prescriptions/${id}`),
      charger(`/api/dossiers-cpa/prescription/${id}`),
      charger(`/api/checklists/avant/${id}`),
      charger(`/api/operations/${id}`),
      charger(`/api/checklists/apres/${id}`),
      charger(`/api/resultats/${id}`),
      charger(`/api/notes-dossier/${id}`),
    ]).then(([prescription, cpa, avant, operation, apres, resultat, notes]) =>
      setD({
        prescription,
        cpa: cpa ?? prescription?.dossierCPA ?? null,
        avant: avant ?? prescription?.checklistAvant ?? null,
        operation: operation ?? prescription?.operationEndoscopie ?? null,
        apres: apres ?? prescription?.checklistApres ?? null,
        resultat: resultat ?? prescription?.resultatEndoscopie ?? null,
        notes: Array.isArray(notes) ? notes : Array.isArray(prescription?.notes) ? prescription.notes : [],
      }),
    );
  }, [prescriptionId]);

  useEffect(() => {
    const f = (e: KeyboardEvent) => e.key === "Escape" && onFermer();
    document.addEventListener("keydown", f);
    return () => document.removeEventListener("keydown", f);
  }, [onFermer]);

  const prescripteur = d?.prescription?.medecinPrescripteur;
  const demande = d?.prescription
    ? {
        ...d.prescription,
        medecinPrescripteur:
          prescripteur && typeof prescripteur === "object"
            ? [prescripteur.nom, prescripteur.prenom].filter(Boolean).join(" ") || null
            : prescripteur ?? null,
      }
    : null;
  const rdv = d?.prescription?.rendezVous
    ? { ...d.prescription.rendezVous, salle: d.prescription.rendezVous.salle?.nom ?? null }
    : null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-2 sm:p-4" onClick={(e) => e.target === e.currentTarget && onFermer()}>
      <div role="dialog" aria-modal="true" className="flex max-h-[94vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-[#F1F5F9] bg-[#F8FAFC] px-6 py-4">
          <div>
            <h3 className="text-lg font-extrabold text-[#0F172A]">{titre}</h3>
            <p className="text-sm text-[#64748B]">{sousTitre}</p>
          </div>
          <button type="button" onClick={onFermer} aria-label="Fermer" className="text-2xl leading-none text-[#94A3B8] hover:text-[#0F172A]">×</button>
        </div>
        <div className="space-y-4 overflow-y-auto p-4 sm:p-6">
          {!d ? (
            <p className="text-sm text-[#94A3B8]">Chargement du dossier…</p>
          ) : (
            <>
              <Section titre="Demande d'examen" objet={demande} exclure={RELATIONS} />
              <Section titre="Rendez-vous" objet={rdv} />
              <Section titre="Consultation pré-anesthésique (CPA)" objet={d.cpa} exclure={["prescription", "rendezVous"]} />
              <Section titre="Check-list avant l'examen" objet={d.avant} exclure={["prescription"]} />
              <Section titre="Déroulé de l'examen" objet={d.operation} exclure={["prescription"]} />
              <Section titre="Check-list après l'examen" objet={d.apres} exclure={["prescription"]} />
              <Section titre="Compte rendu" objet={d.resultat} exclure={["prescription"]} />
              <section className="break-inside-avoid rounded-xl border border-[#F1F5F9] bg-[#F8FAFC]/60 p-4">
                <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[#006A8C]">Notes du dossier</h4>
                {d.notes.length === 0 ? (
                  <p className="text-sm italic text-[#94A3B8]">Aucune note.</p>
                ) : (
                  <div className="space-y-2">
                    {d.notes.map((n, i) => (
                      <div key={n.id ?? i} className="rounded-lg border border-[#E2E8F0] bg-white p-2"><Champs objet={n} /></div>
                    ))}
                  </div>
                )}
              </section>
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
