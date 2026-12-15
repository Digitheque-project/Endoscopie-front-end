"use client";

/**
 * Prescriptions du patient dans TOUS les services du CHU (historique commun de
 * prescription_back), en lecture seule — comme l'historique des prescriptions
 * de la Clinique. Avant, l'Endoscopie ne voyait que ses propres demandes.
 */
import { useEffect, useMemo, useState } from "react";
import { lireTokenStocke } from "@/dossier/lib/auth/central-session";
import { PRESCRIPTION_API_URL } from "@/dossier/lib/gateway";

type Item = Record<string, any> & { _type: string; id?: string; createdAt?: string };

const LIBELLES: Record<string, string> = {
  medicale: "Médicamenteuse",
  nonMedicale: "Non médicamenteuse",
  soinsInfirmier: "Soins infirmiers",
  surveillance: "Surveillance",
  transfusion: "Transfusion sanguine",
  bloc: "Intervention chirurgicale",
  cpa: "CPA",
  labo: "Laboratoire",
  imagerie: "Imagerie",
  anapath: "Anatomie pathologique",
  eeg: "EEG",
  ecg: "ECG",
  tdrPalu: "TDR Palu",
  polysomnographie: "Polysomnographie",
  orl: "ORL",
  actesOrl: "Actes ORL",
  kine: "Kinésithérapie",
  dialyse: "Dialyse",
  endoscopie: "Endoscopie",
};

const STATUTS: Record<string, string> = {
  CREEE: "Créée",
  EN_ATTENTE: "En attente",
  EN_COURS: "En cours",
  ACCEPTEE: "Acceptée",
  VALIDEE: "Validée",
  TERMINEE: "Terminée",
  REFUSEE: "Refusée",
  ANNULEE: "Annulée",
  ARRETEE: "Arrêtée",
};

const texte = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** Résumé lisible d'une prescription (jamais d'objet brut). */
function resume(item: Item): string[] {
  const lignes: string[] = [];
  if (Array.isArray(item.medicaments)) {
    for (const m of item.medicaments) {
      const nom = [texte(m?.nom), texte(m?.dose) || texte(m?.dosage)].filter(Boolean).join(" ");
      const poso = [texte(m?.posologie), texte(m?.frequence), m?.duree ? `${m.duree} j` : ""]
        .filter(Boolean)
        .join(" · ");
      if (nom) lignes.push(poso ? `${nom} — ${poso}` : nom);
    }
  }
  if (Array.isArray(item.cocktails)) {
    for (const c of item.cocktails) lignes.push(`Cocktail${texte(c?.nom) ? ` ${texte(c.nom)}` : ""}`);
  }
  if (Array.isArray(item.items)) {
    for (const s of item.items) {
      const l = texte(s?.libelle) || texte(s?.nom) || texte(s?.acte);
      if (l) lignes.push(l);
    }
  }
  if (Array.isArray(item.examens)) {
    for (const e of item.examens) {
      const l = typeof e === "string" ? e : texte(e?.nom) || texte(e?.examen) || texte(e?.libelle);
      if (l) lignes.push(l);
    }
  }
  if (Array.isArray(item.demandes)) {
    for (const d of item.demandes) {
      const l = texte(d?.acte) || texte(d?.libelle) || texte(d?.typeExamen) || texte(d?.nom);
      if (l) lignes.push(l);
    }
  }
  for (const cle of ["intervention", "examen", "analyse", "parametre", "produit", "type", "motif", "description"]) {
    const v = texte(item[cle]);
    if (v && lignes.length === 0) lignes.push(v);
  }
  const rens = texte(item.renseignements);
  if (rens) lignes.push(`Renseignements : ${rens}`);
  const res = texte(item.resultat) || texte(item.interpretation);
  if (res) lignes.push(`Résultat : ${res}`);
  return lignes;
}

export function PrescriptionsChuTab({ patientId }: { patientId: string }) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [erreur, setErreur] = useState(false);
  const [filtre, setFiltre] = useState("tous");

  useEffect(() => {
    let annule = false;
    setItems(null);
    setErreur(false);
    const jeton = lireTokenStocke();
    fetch(`${PRESCRIPTION_API_URL}/prescriptions/historique/patient/${encodeURIComponent(patientId)}`, {
      headers: jeton ? { Authorization: `Bearer ${jeton}` } : {},
    })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((data) => {
        if (annule) return;
        const liste: Item[] = Array.isArray(data) ? data : [];
        liste.sort((a, b) => new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime());
        setItems(liste);
      })
      .catch(() => {
        if (!annule) {
          setErreur(true);
          setItems([]);
        }
      });
    return () => {
      annule = true;
    };
  }, [patientId]);

  const types = useMemo(() => [...new Set((items ?? []).map((i) => i._type))], [items]);
  const visibles = (items ?? []).filter((i) => filtre === "tous" || i._type === filtre);

  if (items === null) return <p className="text-xs text-on-surface-variant">Chargement des prescriptions…</p>;

  return (
    <div className="space-y-3">
      {erreur && (
        <p className="rounded-xl border border-error/20 bg-error-container/10 px-3 py-2 text-xs text-error">
          Impossible de charger les prescriptions pour l&apos;instant — réessayez plus tard.
        </p>
      )}
      {types.length > 1 && (
        <div className="flex flex-wrap gap-1.5">
          {["tous", ...types].map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setFiltre(t)}
              className={`rounded-full px-3 py-1 text-xs font-bold ${
                filtre === t ? "bg-primary text-white" : "bg-surface-container text-on-surface-variant"
              }`}
            >
              {t === "tous" ? "Toutes" : LIBELLES[t] ?? t}
            </button>
          ))}
        </div>
      )}
      {visibles.length === 0 ? (
        <p className="text-xs text-on-surface-variant">Aucune prescription pour ce patient.</p>
      ) : (
        <ul className="space-y-2">
          {visibles.map((item, i) => {
            const lignes = resume(item);
            const statut = texte(item.statut);
            const service = texte(item.serviceNameSource) || texte(item.prescripteurService);
            return (
              <li key={`${item._type}-${item.id ?? i}`} className="rounded-xl border border-[#F1F5F9] p-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-primary">
                      {LIBELLES[item._type] ?? item._type}
                    </span>
                    {statut && (
                      <span className="rounded-full bg-surface-container px-2 py-0.5 text-[10px] font-bold text-on-surface-variant">
                        {STATUTS[statut] ?? statut.replace(/_/g, " ").toLowerCase()}
                      </span>
                    )}
                    {service && <span className="text-on-surface-variant">{service}</span>}
                  </div>
                  {item.createdAt && (
                    <span className="text-on-surface-variant">
                      {new Date(item.createdAt).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })}
                    </span>
                  )}
                </div>
                {lignes.length > 0 && (
                  <ul className="mt-2 space-y-0.5 text-on-surface">
                    {lignes.map((l, k) => (
                      <li key={k} className="whitespace-pre-wrap">
                        {l}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
