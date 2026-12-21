"use client";

import { alerteModale } from "../../lib/boite-dialogue";
import { libelleExamen } from "@/lib/examens-endoscopie";
import { AppShell, PAGE_CONTENT_CLASS } from "@/components/layout/AppShell";
import { useEffect, useState } from "react";
import { apiJson } from "@/lib/api";
import { getExamTypeBadgeClass } from "@/lib/exam-type-colors";
import { capitalizeFirst } from "@/components/voice/formatTranscript";
import { cleJour } from "@/lib/date-naive";
import { decodeJwt } from "@/lib/auth";
import { useAuth } from "@/contexts/AuthContext";
import RapportService from "@/components/RapportService";
import { exportRapportExcel, exportRapportPdf, type RapportExport } from "@/lib/exportRapport";

type Period = "week" | "month";

interface RapportStats {
  periode: { type: Period; start: string; end: string; label: string };
  totalPatients: number;
  parGenre: { homme: number; femme: number; enfant: number; nonRenseigne: number };
  parTypeExamen: { typeExamen: string; count: number }[];
}

/** Examens réalisés de la période, avec une colonne par type d'examen rencontré. */
async function chargerRapport(du: string, au: string) {
  const examens = await apiJson<{ date: string; typeExamen: string; genre: string }[]>(`/api/rapport/journal?du=${du}&au=${au}`);
  const types = [...new Set(examens.map((e) => libelleExamen(e.typeExamen)))].sort((a, b) => a.localeCompare(b, "fr"));
  return {
    colonnes: [
      { cle: "total", titre: "Examens réalisés" },
      ...types.map((t) => ({ cle: `type:${t}`, titre: t })),
      { cle: "homme", titre: "Hommes" },
      { cle: "femme", titre: "Femmes" },
      { cle: "enfant", titre: "Enfants" },
    ],
    faits: examens.map((e) => ({ date: e.date, cles: ["total", `type:${libelleExamen(e.typeExamen)}`, e.genre] })),
  };
}

function shiftDate(date: Date, period: Period, direction: 1 | -1): Date {
  const next = new Date(date);
  if (period === "month") {
    next.setMonth(next.getMonth() + direction);
  } else {
    next.setDate(next.getDate() + direction * 7);
  }
  return next;
}

export default function RapportPage() {
  const [period, setPeriod] = useState<Period>("week");
  const [refDate, setRefDate] = useState(() => new Date());
  const [stats, setStats] = useState<RapportStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exportOuvert, setExportOuvert] = useState(false);
  const { accessToken } = useAuth();
  const [exportEnCours, setExportEnCours] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setError(null);
    const dateParam = cleJour(refDate);
    apiJson<RapportStats>(`/api/rapport/stats?period=${period}&date=${dateParam}`)
      .then((data) => {
        if (!cancelled) setStats(data);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Erreur de chargement du rapport.");
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [period, refDate]);

  const totalGenre = stats
    ? stats.parGenre.homme + stats.parGenre.femme + stats.parGenre.enfant + stats.parGenre.nonRenseigne
    : 0;
  // Nom du CHU lu dans le jeton de l'agent (jamais écrit en dur).
  const chu =
    (accessToken ? decodeJwt(accessToken) : null)?.services?.find(
      (sv) => sv.serviceName?.trim().toLowerCase() === "endoscopie",
    )?.chu?.name ?? "";
  // Même export que les autres services (Accueil) : en-tête officiel, résumé, détail par examen.
  const construireExport = (): RapportExport | null => {
    if (!stats) return null;
    const total = stats.parTypeExamen.reduce((n, e) => n + e.count, 0);
    return {
      chu,
      titre: "Rapport d'activité — Endoscopie",
      periode: stats.periode.label,
      resume: [
        { libelle: "Patients reçus", valeur: stats.totalPatients },
        { libelle: "Hommes", valeur: stats.parGenre.homme },
        { libelle: "Femmes", valeur: stats.parGenre.femme },
        { libelle: "Enfants", valeur: stats.parGenre.enfant },
        { libelle: "Genre non renseigné", valeur: stats.parGenre.nonRenseigne },
      ],
      sections: [
        {
          titre: "Examens par type",
          colonnes: ["Examen", "Nombre", "Part"],
          lignes: stats.parTypeExamen.map((e) => [
            libelleExamen(e.typeExamen),
            String(e.count),
            total ? `${Math.round((e.count / total) * 100)} %` : "—",
          ]),
        },
      ],
    };
  };

  const exporter = async (format: "pdf" | "excel" | "imprimer") => {
    setExportOuvert(false);
    const modele = construireExport();
    if (!modele) return;
    setExportEnCours(true);
    try {
      await (format === "excel" ? exportRapportExcel(modele) : exportRapportPdf(modele, format === "imprimer" ? "imprimer" : "telecharger"));
    } catch (e) {
      console.error("Export du rapport impossible", e);
      alerteModale("L'export du rapport a échoué. Réessayez.");
    } finally {
      setExportEnCours(false);
    }
  };

  const maxExamCount = stats ? Math.max(1, ...stats.parTypeExamen.map((e) => e.count)) : 1;

  return (
    <AppShell>
      <div className={PAGE_CONTENT_CLASS}>
        <RapportService
          service="Endoscopie"
          chu={chu}
          charger={chargerRapport}
          note="Un examen est compté le jour où sa checklist après examen est validée. Enfants : moins de 18 ans."
        />
        <section className="flex flex-wrap items-center justify-between gap-4 bg-surface-container-low p-5 rounded-xl">
          <div className="flex items-center gap-2 bg-white rounded-full p-1 border border-[#F1F5F9]">
            <button
              onClick={() => setPeriod("week")}
              className={`px-4 py-2 rounded-full text-sm font-bold transition-all ${
                period === "week" ? "bg-primary text-white" : "text-on-surface-variant"
              }`}
            >
              Semaine
            </button>
            <button
              onClick={() => setPeriod("month")}
              className={`px-4 py-2 rounded-full text-sm font-bold transition-all ${
                period === "month" ? "bg-primary text-white" : "text-on-surface-variant"
              }`}
            >
              Mois
            </button>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => setRefDate((d) => shiftDate(d, period, -1))}
              className="w-9 h-9 flex items-center justify-center rounded-full border border-[#F1F5F9] bg-white text-on-surface-variant hover:bg-surface-container-high transition-colors"
              aria-label="Période précédente"
            >
              <span className="material-symbols-outlined">chevron_left</span>
            </button>
            <p className="min-w-[16rem] text-center text-sm font-bold text-on-surface">
              {stats?.periode.label ?? "…"}
            </p>
            <button
              onClick={() => setRefDate((d) => shiftDate(d, period, 1))}
              className="w-9 h-9 flex items-center justify-center rounded-full border border-[#F1F5F9] bg-white text-on-surface-variant hover:bg-surface-container-high transition-colors"
              aria-label="Période suivante"
            >
              <span className="material-symbols-outlined">chevron_right</span>
            </button>
            <button
              onClick={() => setRefDate(new Date())}
              className="text-xs font-bold text-primary px-3 py-2 rounded-xl hover:bg-primary/10 transition-colors"
            >
              Aujourd&apos;hui
            </button>
          </div>

          <div className="relative print:hidden">
            <button
              type="button"
              onClick={() => setExportOuvert((o) => !o)}
              disabled={exportEnCours || !stats}
              className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-xs font-bold text-white shadow-sm transition-all hover:bg-[#005a76] disabled:opacity-60"
            >
              <span className="material-symbols-outlined text-[18px]">{exportEnCours ? "hourglass_top" : "print"}</span>
              {exportEnCours ? "Export en cours…" : "Imprimer / Exporter"}
              <span className="material-symbols-outlined text-[16px]">expand_more</span>
            </button>
            {exportOuvert && (
              <div className="absolute right-0 z-20 mt-1 w-52 overflow-hidden rounded-xl border border-[#F1F5F9] bg-white py-1 shadow-lg">
                <button type="button" onClick={() => void exporter("imprimer")} className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-on-surface hover:bg-slate-50">
                  <span className="material-symbols-outlined text-[18px] text-slate-400">print</span> Imprimer
                </button>
                <button type="button" onClick={() => void exporter("pdf")} className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-on-surface hover:bg-slate-50">
                  <span className="material-symbols-outlined text-[18px] text-red-500">picture_as_pdf</span> Exporter en PDF
                </button>
                <button type="button" onClick={() => void exporter("excel")} className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-semibold text-on-surface hover:bg-slate-50">
                  <span className="material-symbols-outlined text-[18px] text-emerald-600">table_view</span> Exporter en Excel
                </button>
              </div>
            )}
          </div>
        </section>

        {error ? (
          <div className="rounded-xl border border-error/20 bg-error-container/10 p-6 text-center">
            <span className="material-symbols-outlined text-4xl text-error mb-2">cloud_off</span>
            <h4 className="text-lg font-bold text-error">Erreur de connexion</h4>
            <p className="text-on-surface-variant">{error}</p>
          </div>
        ) : (
          <>
            <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-primary text-white p-5 rounded-xl shadow-sm flex flex-col justify-between">
                <p className="text-sm font-medium opacity-80 mb-1">Patients reçus</p>
                <h3 className="text-4xl font-headline font-bold">
                  {isLoading ? "…" : stats?.totalPatients ?? 0}
                </h3>
                <p className="text-[10px] opacity-70 mt-1">Examens terminés (checklist après validée) sur la période</p>
              </div>

              <div className="bg-white p-5 rounded-xl shadow-sm border border-[#F1F5F9] flex flex-col justify-between">
                <p className="text-sm text-on-surface-variant font-medium mb-1">Hommes</p>
                <h3 className="text-3xl font-headline font-bold text-on-surface">
                  {isLoading ? "…" : stats?.parGenre.homme ?? 0}
                </h3>
              </div>

              <div className="bg-white p-5 rounded-xl shadow-sm border border-[#F1F5F9] flex flex-col justify-between">
                <p className="text-sm text-on-surface-variant font-medium mb-1">Femmes</p>
                <h3 className="text-3xl font-headline font-bold text-on-surface">
                  {isLoading ? "…" : stats?.parGenre.femme ?? 0}
                </h3>
              </div>

              <div className="bg-white p-5 rounded-xl shadow-sm border border-[#F1F5F9] flex flex-col justify-between">
                <p className="text-sm text-on-surface-variant font-medium mb-1">Enfants</p>
                <h3 className="text-3xl font-headline font-bold text-on-surface">
                  {isLoading ? "…" : stats?.parGenre.enfant ?? 0}
                </h3>
              </div>
            </section>

            <section className="bg-white rounded-xl shadow-sm border border-[#F1F5F9] p-5 space-y-4">
              <h4 className="font-headline font-bold text-on-surface">Examens par type</h4>

              {isLoading ? (
                <p className="text-sm text-on-surface-variant">Chargement…</p>
              ) : !stats || stats.parTypeExamen.length === 0 ? (
                <p className="text-sm text-on-surface-variant">Aucun examen sur cette période.</p>
              ) : (
                <div className="space-y-3">
                  {stats.parTypeExamen.map((row) => (
                    <div key={row.typeExamen} className="flex items-center gap-4">
                      <span className={`w-56 shrink-0 truncate rounded-full px-2.5 py-1 text-center text-[11px] font-bold ${getExamTypeBadgeClass(row.typeExamen)}`}>
                        {libelleExamen(row.typeExamen)}
                      </span>
                      <div className="flex-1 h-2.5 rounded-full bg-surface-container-high overflow-hidden">
                        <div
                          className="h-full rounded-full bg-primary"
                          style={{ width: `${(row.count / maxExamCount) * 100}%` }}
                        />
                      </div>
                      <p className="w-10 text-right text-sm font-bold text-on-surface">{row.count}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {!isLoading && stats && stats.parGenre.nonRenseigne > 0 && (
              <p className="text-xs text-on-surface-variant">
                {stats.parGenre.nonRenseigne} patient(s) sans genre renseigné (non compté dans Hommes/Femmes/Enfants),
                sur {totalGenre} au total.
              </p>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
