/* eslint-disable @typescript-eslint/no-explicit-any */
import { apiJson } from "./api";

/** Examens d'endoscopie possibles — même liste que le formulaire de prescription (Clinique). */
export const TYPES_EXAMEN_ENDOSCOPIE = [
  { value: "fibroscopie", label: "Fibroscopie digestive haute (FOGD)" },
  { value: "coloscopie", label: "Coloscopie" },
  { value: "recto-sigmo", label: "Recto-sigmoïdoscopie" },
  { value: "ligature-varices", label: "Ligature de varices œsophagiennes" },
  { value: "dilatation-oeso", label: "Dilatation oesophagienne" },
  { value: "extraction-corps", label: "Extraction de corps étranger" },
  { value: "gpe", label: "GPE (Gastrostomie percutanée endoscopique)" },
  { value: "injection-colle", label: "Injection de colle biologique" },
];

export type AutreExamen = { id: string; patientId: string; typeExamen: string; heure: string | null };

/**
 * Autres examens du même patient prévus aujourd'hui et pas encore terminés — pour enchaîner
 * sans repasser par le Fil de travail (16/12/2026), même quand ils ne sont pas sur le même
 * créneau (la séance groupée, elle, s'enchaîne déjà toute seule).
 */
export async function autresExamensDuJour(patientId: string, exclure: string[]): Promise<AutreExamen[]> {
  if (!patientId) return [];
  const data = await apiJson<any>("/api/prescriptions").catch(() => []);
  const liste: any[] = Array.isArray(data) ? data : Array.isArray(data?.data) ? data.data : [];
  // Heures Endoscopie enregistrées « naïves » (heure murale en UTC) : le jour se lit tel quel.
  const aujourdhui = new Date().toLocaleDateString("sv-SE");
  return liste
    .filter(
      (p) =>
        p.patientId === patientId &&
        !exclure.includes(p.id) &&
        !["Terminé", "Annulé", "RESULTAT_DISPONIBLE"].includes(p.statut) &&
        typeof p.rendezVous?.dateHeureDebut === "string" &&
        p.rendezVous.dateHeureDebut.slice(0, 10) === aujourdhui &&
        !p.checklistApres?.estValide,
    )
    .map((p) => ({ id: p.id, patientId: p.patientId, typeExamen: p.typeExamen, heure: p.rendezVous.dateHeureDebut.slice(11, 16) }))
    .sort((a, b) => String(a.heure).localeCompare(String(b.heure)));
}
