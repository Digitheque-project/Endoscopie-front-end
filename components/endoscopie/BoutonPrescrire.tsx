"use client";

/**
 * « Prescrire » sur la page d'examen (20/12/2026) : ordonnance médicamenteuse
 * seulement, dans une fenêtre par-dessus l'examen (on ne quitte pas la page).
 * Même module de prescription que les autres services (features/prescription).
 */
import { useState } from "react";
import { createPortal } from "react-dom";
import PrescriptionModule from "@/features/prescription/PrescriptionModule";

export function BoutonPrescrire({ patientId }: { patientId: string }) {
  const [ouvert, setOuvert] = useState(false);
  if (!patientId) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOuvert(true)}
        title="Prescription médicamenteuse"
        className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2 text-[11px] font-bold text-emerald-800 transition-all hover:bg-emerald-600 hover:text-white"
      >
        <span className="material-symbols-outlined text-[16px]">medication</span>
        Prescrire
      </button>
      {ouvert && typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-slate-900/50 p-2 sm:p-6"
            onClick={(e) => e.target === e.currentTarget && setOuvert(false)}
          >
            <div role="dialog" aria-modal="true" aria-label="Prescription médicamenteuse" className="w-full max-w-6xl">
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
              <div className="rounded-2xl bg-white p-3 text-[#0F172A] shadow-2xl">
                <PrescriptionModule patientId={patientId} patientType="consultation_externe" scope="medicamenteuse" />
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
