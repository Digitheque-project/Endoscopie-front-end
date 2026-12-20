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

/**
 * Nom complet d'un examen, sans abréviation (20/12/2026, demande du médecin) :
 * « dilatation-oeso » → « Dilatation œsophagienne », « gpe » → « Gastrostomie percutanée
 * endoscopique »… Même nom sur tous les écrans (opération, compte rendu, archives…).
 */
const NOMS_COMPLETS: { cles: string[]; nom: string }[] = [
  { cles: ["recto", "sigmo"], nom: "Recto-sigmoïdoscopie" },
  { cles: ["ligature"], nom: "Ligature de varices œsophagiennes" },
  { cles: ["dilatation"], nom: "Dilatation œsophagienne" },
  { cles: ["extraction"], nom: "Extraction de corps étranger" },
  { cles: ["gpe", "gastrostomie"], nom: "Gastrostomie percutanée endoscopique" },
  { cles: ["injection", "colle"], nom: "Injection de colle biologique" },
  { cles: ["coloscopie"], nom: "Coloscopie" },
  { cles: ["fibroscopie", "fogd"], nom: "Fibroscopie" },
];

export function libelleExamen(type?: string | null): string {
  const brut = String(type ?? "").trim();
  if (!brut) return "";
  const t = brut.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const trouve = NOMS_COMPLETS.find((n) => n.cles.some((c) => t.includes(c)));
  return trouve ? trouve.nom : brut.charAt(0).toUpperCase() + brut.slice(1);
}
