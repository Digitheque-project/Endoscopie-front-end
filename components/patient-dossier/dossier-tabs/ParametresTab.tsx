"use client";

import { useEffect, useState } from "react";
import { dossierPatientApi } from "@/dossier/lib/clinical/dossier-patient-api";
import { decoderToken, lireTokenStocke } from "@/dossier/lib/auth/central-session";
import { AccordionSection } from "./AccordionSection";

const LIBELLES: Record<string, string> = {
  temperature: "Température",
  pouls: "Pouls",
  frequenceCardiaque: "Fréquence cardiaque",
  frequenceRespiratoire: "Fréquence respiratoire",
  tensionArterielle: "Tension artérielle",
  taSystolique: "TA systolique",
  taDiastolique: "TA diastolique",
  saturation: "SpO₂",
  spo2: "SpO₂",
  glycemie: "Glycémie",
  poids: "Poids",
  taille: "Taille",
  diurese: "Diurèse",
  eva: "EVA",
  glasgow: "Glasgow",
};

/** Libellé lisible d'une clé (« frequenceCardiaque » → « Fréquence cardiaque »). */
function libelleParametre(cle: string): string {
  if (LIBELLES[cle]) return LIBELLES[cle];
  const t = cle.replace(/[_-]+/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Valeur affichable : jamais d'objet brut. */
function valeurLisible(v: unknown): string {
  if (v == null || v === "") return "—";
  if (typeof v !== "object") return String(v);
  const o = v as Record<string, unknown>;
  const val = o.valeur ?? o.value ?? o.resultat;
  if (val != null && typeof val !== "object") return `${val}${o.unite ? ` ${o.unite}` : ""}`;
  return Object.entries(o)
    .filter(([, x]) => x != null && typeof x !== "object")
    .map(([k, x]) => `${libelleParametre(k)} ${x}`)
    .join(", ") || "—";
}

interface ParametresTabProps {
  patientId: string;
}

export function ParametresTab({ patientId }: ParametresTabProps) {
  const [parametres, setParametres] = useState<any[] | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setIsLoading(true);
    setHasError(false);
    // Tout le CHU (serviceId omis), comme le dossier de la Clinique.
    const jeton = lireTokenStocke();
    const chuId = (jeton && decoderToken(jeton)?.services?.[0]?.chu?.id) || undefined;
    dossierPatientApi
      .get(`/patients/${encodeURIComponent(patientId)}/parametres`, { params: { chuId } })
      .then((res) => {
        const data = res.data?.data ?? res.data;
        setParametres(Array.isArray(data) ? data : []);
      })
      .catch(() => {
        setHasError(true);
        setParametres([]);
      })
      .finally(() => setIsLoading(false));
  }, [patientId]);

  const sorted = parametres
    ? [...parametres].sort((a, b) => new Date(b.mesureAt ?? b.createdAt ?? 0).getTime() - new Date(a.mesureAt ?? a.createdAt ?? 0).getTime())
    : [];

  if (isLoading) {
    return <p className="text-xs text-on-surface-variant">Chargement des paramètres…</p>;
  }

  return (
    <>
      {hasError && (
        <p className="mb-3 rounded-xl border border-error/20 bg-error-container/10 px-3 py-2 text-xs text-error">
          Impossible de contacter le service Dossier Patient CHU pour l&apos;instant — réessayez plus tard.
        </p>
      )}
      <AccordionSection number="01" title="Relevés de paramètres" subtitle="Cliquez pour ouvrir" isComplete={false} defaultOpen>
      {sorted.length === 0 ? (
        <p className="text-xs text-on-surface-variant">Aucun paramètre relevé pour ce patient.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="text-left text-[10px] font-bold uppercase tracking-wider text-on-surface-variant border-b border-[#F1F5F9]">
                <th className="py-2 pr-2">Date</th>
                <th className="py-2 pr-2">Origine</th>
                <th className="py-2 pr-2">Valeurs</th>
                <th className="py-2">Note</th>
              </tr>
            </thead>
            <tbody>
              {sorted.map((p, i) => (
                <tr key={p.id ?? i} className="border-b border-[#F1F5F9]">
                  <td className="py-2 pr-2 whitespace-nowrap">
                    {p.mesureAt ? new Date(p.mesureAt).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : "—"}
                  </td>
                  <td className="py-2 pr-2 text-on-surface-variant">{p.origine === "RELEVE_MANUEL" ? "Manuel" : p.origine || "—"}</td>
                  <td className="py-2 pr-2">
                    {p.valeurs && typeof p.valeurs === "object" ? Object.entries(p.valeurs).map(([k, v]) => `${libelleParametre(k)} : ${valeurLisible(v)}`).join(" · ") : "—"}
                  </td>
                  <td className="py-2 text-on-surface-variant">{p.note || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      </AccordionSection>
    </>
  );
}
