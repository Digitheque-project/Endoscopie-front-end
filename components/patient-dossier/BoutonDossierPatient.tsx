"use client";

/**
 * Bouton « Dossier patient » présenté comme dans la Consultation externe (16/12/2026) :
 * pastille libellée avec icône de dossier, qui ouvre le dossier CHU (lecture seule) dans
 * une fenêtre par-dessus la page en cours — on ne quitte plus l'examen pour le consulter.
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { PatientDossierInfoContent } from "@/components/patient-dossier/PatientDossierInfoContent";

export function BoutonDossierPatient({ prescriptionId, className = "" }: { prescriptionId: string; className?: string }) {
  const [ouvert, setOuvert] = useState(false);

  useEffect(() => {
    if (!ouvert) return;
    const f = (e: KeyboardEvent) => e.key === "Escape" && setOuvert(false);
    document.addEventListener("keydown", f);
    const debordement = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", f);
      document.body.style.overflow = debordement;
    };
  }, [ouvert]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOuvert(true)}
        title="Consulter le dossier patient (lecture seule)"
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#006A8C]/20 bg-[#CFE9EF] px-3.5 py-2 text-[11px] font-bold text-[#006A8C] transition-all hover:bg-[#006A8C] hover:text-white ${className}`}
      >
        <span className="material-symbols-outlined text-[16px]">folder_open</span>
        Dossier patient
      </button>

      {/* Fenêtre rendue dans <body> (20/12/2026) : dans un bandeau flouté
          (backdrop-blur), un « fixed » restait enfermé et coupé dans le bandeau. */}
      {ouvert && typeof document !== "undefined" && createPortal(
        <div
          className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-slate-900/50 p-2 sm:p-6"
          onClick={(e) => e.target === e.currentTarget && setOuvert(false)}
        >
          <div role="dialog" aria-modal="true" aria-label="Dossier patient" className="w-full max-w-5xl">
            <div className="mb-2 flex justify-end">
              <button
                type="button"
                onClick={() => setOuvert(false)}
                className="inline-flex items-center gap-1 rounded-xl bg-white px-3 py-1.5 text-xs font-bold text-[#64748B] shadow hover:text-[#0F172A]"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
                Fermer
              </button>
            </div>
            <PatientDossierInfoContent prescriptionId={prescriptionId} />
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
