"use client";

/**
 * « Ajouter un examen » pendant l'examen en cours (16/12/2026, suggestion du médecin) :
 * pendant une coloscopie par exemple, le médecin constate qu'une ligature est nécessaire.
 * Il choisit l'examen parmi ceux de l'Endoscopie, indique pourquoi, et peut le commencer
 * tout de suite ; il rejoint la séance (compte rendu comme les examens multiples).
 */
import { useState } from "react";
import { createPortal } from "react-dom";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { TYPES_EXAMEN_ENDOSCOPIE } from "@/lib/examens-endoscopie";

type Props = {
  prescriptionId: string;
  /** Examens déjà présents dans la séance (non proposés une seconde fois). */
  dejaPresents: string[];
  onAjoute: (examen: { id: string; typeExamen: string }) => void;
};

export function AjouterExamenSeance({ prescriptionId, dejaPresents, onAjoute }: Props) {
  const { medecinName } = useAuth();
  const [ouvert, setOuvert] = useState(false);
  const [typeExamen, setTypeExamen] = useState("");
  const [motif, setMotif] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const present = new Set(dejaPresents.map((t) => t.toLowerCase()));
  const choix = TYPES_EXAMEN_ENDOSCOPIE.filter((t) => !present.has(t.value));

  const fermer = () => {
    if (envoi) return;
    setOuvert(false);
    setTypeExamen("");
    setMotif("");
    setErreur(null);
  };

  const valider = async () => {
    if (!typeExamen || !motif.trim()) {
      setErreur("Choisissez l'examen et indiquez pourquoi il est ajouté.");
      return;
    }
    setEnvoi(true);
    setErreur(null);
    try {
      const r = await apiFetch(`/api/prescriptions/${encodeURIComponent(prescriptionId)}/examen-supplementaire`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ typeExamen, motif: motif.trim(), auteur: medecinName || undefined }),
      });
      const data = await r.json().catch(() => null);
      if (!r.ok || !data?.id) throw new Error(data?.message || "Ajout impossible");
      setOuvert(false);
      setTypeExamen("");
      setMotif("");
      onAjoute({ id: data.id, typeExamen: data.typeExamen });
    } catch (e) {
      setErreur(e instanceof Error ? e.message : "Ajout impossible");
    } finally {
      setEnvoi(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOuvert(true)}
        title="Ajouter un examen décidé pendant cet examen"
        className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-[11px] font-bold text-amber-800 transition-all hover:bg-amber-500 hover:text-white"
      >
        <span className="material-symbols-outlined text-[16px]">add_circle</span>
        Ajouter un examen
      </button>

      {/* Fenêtre rendue dans <body> : le bandeau flouté de la page d'examen la coupait. */}
      {ouvert && typeof document !== "undefined" && createPortal(
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-3" onClick={(e) => e.target === e.currentTarget && fermer()}>
          <div role="dialog" aria-modal="true" className="w-full max-w-lg space-y-4 rounded-2xl bg-white p-6 text-[#0F172A] shadow-2xl">
            <div>
              <h3 className="text-lg font-extrabold">Ajouter un examen à la séance</h3>
              <p className="mt-1 text-sm text-[#64748B]">
                L&apos;examen ajouté se fait tout de suite, pour le même patient. Son compte rendu se rédige comme pour les examens multiples.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {choix.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  onClick={() => setTypeExamen(t.value)}
                  className={`rounded-xl border px-3 py-2 text-left text-sm font-semibold transition-colors ${
                    typeExamen === t.value ? "border-[#006A8C] bg-[#006A8C] text-white" : "border-[#E2E8F0] hover:bg-slate-50"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <label className="block">
              <span className="text-xs font-bold uppercase tracking-widest text-[#64748B]">Pourquoi cet examen ? (obligatoire)</span>
              <textarea
                value={motif}
                onChange={(e) => setMotif(e.target.value)}
                rows={3}
                placeholder="Ex. varices œsophagiennes de grade III constatées pendant la fibroscopie"
                className="mt-1 w-full resize-none rounded-xl border border-[#E2E8F0] px-3 py-2 text-sm outline-none focus:border-[#006A8C] focus:ring-2 focus:ring-[#006A8C]/20"
              />
            </label>
            {erreur && <p className="text-sm font-semibold text-red-600">{erreur}</p>}
            <div className="flex justify-end gap-3">
              <button type="button" onClick={fermer} disabled={envoi} className="rounded-xl px-4 py-2 text-sm font-bold text-[#64748B] hover:bg-slate-100">
                Annuler
              </button>
              <button
                type="button"
                onClick={valider}
                disabled={envoi || !typeExamen || !motif.trim()}
                className="rounded-xl bg-[#006A8C] px-5 py-2 text-sm font-bold text-white hover:bg-[#005A78] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {envoi ? "Ajout…" : "Ajouter et commencer"}
              </button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
