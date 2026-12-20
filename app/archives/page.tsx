"use client";

/**
 * Archives Endoscopie (refaites le 20/12/2026) :
 * - une seule ligne par patient, quel que soit le nombre de passages ;
 * - filtres appliqués automatiquement (plus de bouton « Rechercher ») ;
 * - la recherche porte sur tout le texte de l'archive (patient, examen, compte rendu,
 *   check-lists, dictée, notes…) ;
 * - le détail montre tout le parcours du patient, replié par passage et par examen.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { regrouperParPatient } from "@/lib/regrouperParPatient";
import { AppShell, PAGE_CONTENT_CLASS } from "@/components/layout/AppShell";
import { PageToolbar } from "@/components/layout/PageToolbar";
import { apiJson } from "@/lib/api";
import DetailArchivePatient, { passagesDe, type LigneArchive } from "@/components/archives/DetailArchivePatient";
import { PriseEnChargeBadge, priseEnChargeStripeClass } from "@/components/patient/PriseEnChargeBadge";
import { getExamTypeBadgeClass } from "@/lib/exam-type-colors";
import { libelleExamen } from "@/lib/examens-endoscopie";

interface ArchiveRow extends LigneArchive {
  statutPrescription: string;
  checklistAvantValide: boolean;
  checklistApresValide: boolean;
}

function exportCsv(rows: ArchiveRow[]) {
  const header = ["Date", "Patient", "Examen", "Anesthésie", "Prescripteur", "Statut CPA", "Compte rendu", "Statut global"];
  const lines = rows.map((r) => [
    new Date(r.dateSeance || r.dateDemande).toLocaleDateString("fr-FR"),
    `${r.patientNom} ${r.patientPrenom}`,
    libelleExamen(r.typeExamen),
    r.typeAnesthesie || "",
    r.prescripteur || "",
    r.cpaStatut || "",
    r.resultatDisponible ? "Disponible" : "En attente",
    r.statutGlobal,
  ]);
  const csv = [header, ...lines]
    .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
    .join("\n");
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `archives-${new Date().toLocaleDateString("sv-SE")}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

const ANESTHESIE_OPTIONS = ["Locale", "Générale"];
const EMPTY_FILTERS = { q: "", dateFrom: "", dateTo: "", typeExamen: "", typeAnesthesie: "" };
const filtreClasse = "rounded-xl border border-[#E2E8F0] bg-white px-3 py-2.5 text-sm text-[#0F172A] outline-none transition-all focus:border-[#006A8C] focus:ring-4 focus:ring-[#006A8C]/10";

export default function ArchivesPage() {
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [rows, setRows] = useState<ArchiveRow[]>([]);
  const [detail, setDetail] = useState<ArchiveRow | null>(null);
  const [examTypes, setExamTypes] = useState<string[]>([]);
  const [premierChargement, setPremierChargement] = useState(true);
  const [enCours, setEnCours] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requete = useRef(0);

  useEffect(() => {
    apiJson<string[]>("/api/archives/types-examen")
      .then((data) => setExamTypes(Array.isArray(data) ? data : []))
      .catch(() => setExamTypes([]));
  }, []);

  // Filtres appliqués automatiquement, avec un court délai pendant la frappe.
  useEffect(() => {
    const numero = ++requete.current;
    const t = setTimeout(async () => {
      setEnCours(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (filters.q.trim()) params.set("q", filters.q.trim());
        if (filters.dateFrom) params.set("dateFrom", filters.dateFrom);
        if (filters.dateTo) params.set("dateTo", filters.dateTo);
        if (filters.typeExamen) params.set("typeExamen", filters.typeExamen);
        if (filters.typeAnesthesie) params.set("typeAnesthesie", filters.typeAnesthesie);
        const data = await apiJson<ArchiveRow[]>(`/api/archives?${params.toString()}`);
        if (numero === requete.current) setRows(Array.isArray(data) ? data : []);
      } catch (err) {
        console.error("Erreur chargement archives :", err);
        if (numero === requete.current) setError("Impossible de charger les archives.");
      } finally {
        if (numero === requete.current) {
          setEnCours(false);
          setPremierChargement(false);
        }
      }
    }, filters.q ? 350 : 0);
    return () => clearTimeout(t);
  }, [filters]);

  // Une seule ligne par patient, patients du plus récent au plus ancien.
  const groupes = useMemo(
    () => regrouperParPatient(rows, (r) => r.patientId, (r) => r.dateSeance || r.dateDemande),
    [rows],
  );

  const filtresActifs = Object.values(filters).some(Boolean);
  // Noms complets dédoublonnés pour le filtre « Examen » (plusieurs écritures possibles du même examen).
  const optionsExamen = useMemo(() => {
    const vus = new Map<string, string>();
    examTypes.forEach((t) => { if (!vus.has(libelleExamen(t))) vus.set(libelleExamen(t), t); });
    return [...vus.entries()].sort((a, b) => a[0].localeCompare(b[0], "fr"));
  }, [examTypes]);

  return (
    <AppShell>
      <div className={PAGE_CONTENT_CLASS}>
        <PageToolbar />

        {/* Recherche et filtres */}
        <section className="rounded-3xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
            <label className="flex min-w-0 flex-1 flex-col gap-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">Rechercher dans l&apos;archive</span>
              <span className="relative">
                <span className="material-symbols-outlined pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#94A3B8]">search</span>
                <input
                  type="search"
                  value={filters.q}
                  onChange={(e) => setFilters({ ...filters, q: e.target.value })}
                  placeholder="Nom du patient, examen, constatation, conclusion, médecin…"
                  className={`${filtreClasse} w-full pl-10`}
                  autoFocus
                />
              </span>
            </label>
            <div className="flex flex-wrap items-end gap-2">
              <label className="flex flex-col gap-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">Du</span>
                <input type="date" value={filters.dateFrom} onChange={(e) => setFilters({ ...filters, dateFrom: e.target.value })} className={filtreClasse} />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">Au</span>
                <input type="date" value={filters.dateTo} onChange={(e) => setFilters({ ...filters, dateTo: e.target.value })} className={filtreClasse} />
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">Examen</span>
                <select value={filters.typeExamen} onChange={(e) => setFilters({ ...filters, typeExamen: e.target.value })} className={`${filtreClasse} max-w-[14rem]`}>
                  <option value="">Tous les examens</option>
                  {optionsExamen.map(([nom, valeur]) => (
                    <option key={valeur} value={valeur}>{nom}</option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">Anesthésie</span>
                <select value={filters.typeAnesthesie} onChange={(e) => setFilters({ ...filters, typeAnesthesie: e.target.value })} className={filtreClasse}>
                  <option value="">Toutes</option>
                  {ANESTHESIE_OPTIONS.map((a) => (
                    <option key={a} value={a}>{a}</option>
                  ))}
                </select>
              </label>
              {filtresActifs && (
                <button type="button" onClick={() => setFilters(EMPTY_FILTERS)} className="rounded-xl px-3 py-2.5 text-sm font-bold text-[#64748B] hover:bg-[#F1F5F9]">
                  Effacer
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Résultats */}
        <section className="rounded-3xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <h2 className="font-headline text-lg font-bold text-[#0F172A]">
                {groupes.length} patient{groupes.length > 1 ? "s" : ""}
              </h2>
              <span className="text-sm text-[#64748B]">· {rows.length} examen{rows.length > 1 ? "s" : ""} archivé{rows.length > 1 ? "s" : ""}</span>
              {enCours && !premierChargement && <span className="material-symbols-outlined animate-spin text-[18px] text-[#94A3B8]">progress_activity</span>}
            </div>
            <button
              type="button"
              onClick={() => exportCsv(rows)}
              disabled={rows.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#E2E8F0] px-4 py-2 text-sm font-semibold text-[#334155] hover:bg-[#F8FAFC] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <span className="material-symbols-outlined text-[18px]">download</span>
              Exporter
            </button>
          </div>

          {error && <p className="mb-4 text-sm text-red-600">{error}</p>}

          {premierChargement ? (
            <div className="space-y-3 animate-pulse">
              {[0, 1, 2, 3].map((i) => <div key={i} className="h-20 rounded-2xl bg-[#F1F5F9]" />)}
            </div>
          ) : groupes.length === 0 ? (
            <div className="py-14 text-center text-[#64748B]">
              <span className="material-symbols-outlined mb-2 block text-5xl opacity-30">inventory_2</span>
              Aucun dossier trouvé pour ces critères.
            </div>
          ) : (
            <ul className="space-y-3">
              {groupes.map((g) => {
                const r = g.derniere;
                const passages = passagesDe(g.elements);
                const examens = [...new Set(g.elements.map((e) => libelleExamen(e.typeExamen)))];
                const enAttente = g.elements.filter((e) => !e.resultatDisponible).length;
                const derniereDate = new Date(passages[0]?.date || r.dateDemande).toLocaleDateString("fr-FR");
                return (
                  <li key={g.cle}>
                    <button
                      type="button"
                      onClick={() => setDetail(r)}
                      className={`group flex w-full flex-col gap-3 rounded-2xl border border-[#E2E8F0] bg-white p-4 text-left transition-all hover:border-[#006A8C]/40 hover:shadow-md sm:flex-row sm:items-center ${priseEnChargeStripeClass(!!r.priseEnChargeId)}`}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-4">
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#E6F2F6] text-base font-extrabold text-[#006A8C]">
                          {(r.patientNom[0] ?? "") + (r.patientPrenom[0] ?? "")}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-base font-bold text-[#0F172A]">
                            {r.patientNom} <span className="font-semibold text-[#334155]">{r.patientPrenom}</span>
                          </p>
                          <p className="text-xs text-[#64748B]">
                            Dernier passage le {derniereDate} · {passages.length} passage{passages.length > 1 ? "s" : ""} · {g.elements.length} examen{g.elements.length > 1 ? "s" : ""}
                          </p>
                          <PriseEnChargeBadge priseEnChargeId={r.priseEnChargeId} className="mt-1" />
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5 sm:max-w-[40%] sm:justify-end">
                        {examens.map((nom) => (
                          <span key={nom} className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${getExamTypeBadgeClass(nom)}`}>{nom}</span>
                        ))}
                      </div>
                      <div className="flex shrink-0 items-center gap-3 sm:w-56 sm:justify-end">
                        <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${enAttente ? "bg-amber-100 text-amber-700" : "bg-emerald-100 text-emerald-700"}`}>
                          {enAttente ? `${enAttente} compte${enAttente > 1 ? "s" : ""} rendu${enAttente > 1 ? "s" : ""} en attente` : "Comptes rendus disponibles"}
                        </span>
                        <span className="material-symbols-outlined text-[#94A3B8] transition-transform group-hover:translate-x-0.5 group-hover:text-[#006A8C]">chevron_right</span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
      {detail && <DetailArchivePatient ligne={detail} onFermer={() => setDetail(null)} />}
    </AppShell>
  );
}
