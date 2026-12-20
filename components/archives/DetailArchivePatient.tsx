"use client";

/**
 * Archive complète d'UN patient (20/12/2026) : une seule ligne par patient dans la liste
 * des archives, et ici tout son parcours en Endoscopie — chaque passage (séance) et,
 * dans chaque passage, chaque examen avec tout ce qui a été écrit, du rendez-vous au
 * compte rendu. Passages et examens se replient pour faciliter la lecture.
 */
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { apiJson } from "@/lib/api";
import { ContenuExamen } from "@/components/archives/DetailArchiveEndoscopie";
import { PrescriptionsChuTab } from "@/components/patient-dossier/dossier-tabs/PrescriptionsChuTab";
import { PriseEnChargeBadge } from "@/components/patient/PriseEnChargeBadge";
import { getExamTypeBadgeClass } from "@/lib/exam-type-colors";
import { libelleExamen } from "@/lib/examens-endoscopie";
import { FUSEAU_NAIF } from "@/lib/date-naive";

/* eslint-disable @typescript-eslint/no-explicit-any */
export interface LigneArchive {
  prescriptionId: string;
  patientId: string;
  patientNom: string;
  patientPrenom: string;
  priseEnChargeId: string | null;
  typeExamen: string;
  typeAnesthesie: string | null;
  dateDemande: string;
  dateSeance?: string | null;
  prescripteur: string | null;
  cpaStatut: string | null;
  resultatDisponible: boolean;
  statutGlobal: string;
}

type Passage = { cle: string; date: string; examens: LigneArchive[] };

/** Regroupe les examens faits ensemble (même rendez-vous) en un passage, du plus récent au plus ancien. */
export function passagesDe(lignes: LigneArchive[]): Passage[] {
  const map = new Map<string, Passage>();
  for (const l of lignes) {
    const date = l.dateSeance || l.dateDemande;
    const cle = l.dateSeance ? `s-${String(l.dateSeance).slice(0, 16)}` : `d-${String(l.dateDemande).slice(0, 10)}`;
    const p = map.get(cle) ?? { cle, date, examens: [] };
    p.examens.push(l);
    map.set(cle, p);
  }
  return [...map.values()].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
}

// Heures de séance enregistrées « naïves » (heure murale) : lues sans décalage.
const dateSeance = (v: string, avecHeure: boolean) =>
  new Date(v).toLocaleString("fr-FR", {
    weekday: "long", day: "numeric", month: "long", year: "numeric",
    ...(avecHeure ? { hour: "2-digit", minute: "2-digit" } : {}),
    ...FUSEAU_NAIF,
  });

function age(dateNaissance?: string | null): number | null {
  if (!dateNaissance) return null;
  const n = new Date(dateNaissance);
  const a = new Date();
  let x = a.getFullYear() - n.getFullYear();
  if (a.getMonth() < n.getMonth() || (a.getMonth() === n.getMonth() && a.getDate() < n.getDate())) x--;
  return x;
}

function Repli({
  ouvert, onBasculer, entete, children, niveau,
}: { ouvert: boolean; onBasculer: () => void; entete: React.ReactNode; children: React.ReactNode; niveau: 1 | 2 }) {
  return (
    <div className={niveau === 1 ? "overflow-hidden rounded-2xl border border-[#CFE3EA] bg-white shadow-sm" : "overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]"}>
      <button
        type="button"
        onClick={onBasculer}
        aria-expanded={ouvert}
        className={`flex w-full items-center gap-3 text-left transition-colors ${niveau === 1 ? "bg-gradient-to-r from-[#E6F2F6] to-white px-5 py-4 hover:from-[#D5EBF2]" : "px-4 py-3 hover:bg-white"}`}
      >
        <span className={`material-symbols-outlined text-[#006A8C] transition-transform ${ouvert ? "rotate-90" : ""}`}>chevron_right</span>
        <div className="min-w-0 flex-1">{entete}</div>
      </button>
      {ouvert && <div className={niveau === 1 ? "space-y-3 border-t border-[#E2E8F0] p-4" : "border-t border-[#E2E8F0] p-3"}>{children}</div>}
    </div>
  );
}

export default function DetailArchivePatient({ ligne, onFermer }: { ligne: LigneArchive; onFermer: () => void }) {
  const [lignes, setLignes] = useState<LigneArchive[] | null>(null);
  const [patient, setPatient] = useState<any>(null);
  const [ouverts, setOuverts] = useState<Set<string>>(new Set());
  const [ordonnancesOuvertes, setOrdonnancesOuvertes] = useState(false);

  // Toutes les archives du patient, sans les filtres de la liste (tout son parcours).
  useEffect(() => {
    apiJson<LigneArchive[]>(`/api/archives?patientId=${encodeURIComponent(ligne.patientId)}`)
      .then((d) => setLignes(Array.isArray(d) && d.length ? d : [ligne]))
      .catch(() => setLignes([ligne]));
  }, [ligne]);

  const passages = useMemo(() => passagesDe(lignes ?? []), [lignes]);

  // Par défaut : le passage le plus récent et son premier examen sont dépliés.
  useEffect(() => {
    if (!passages.length) return;
    setOuverts(new Set([passages[0].cle, `${passages[0].cle}|${passages[0].examens[0].prescriptionId}`]));
  }, [passages]);

  useEffect(() => {
    const f = (e: KeyboardEvent) => e.key === "Escape" && onFermer();
    document.addEventListener("keydown", f);
    const debordement = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", f);
      document.body.style.overflow = debordement;
    };
  }, [onFermer]);

  const basculer = (cle: string) =>
    setOuverts((o) => {
      const n = new Set(o);
      if (n.has(cle)) n.delete(cle);
      else n.add(cle);
      return n;
    });
  const toutesCles = passages.flatMap((p) => [p.cle, ...p.examens.map((e) => `${p.cle}|${e.prescriptionId}`)]);
  const toutDeplier = () => setOuverts(new Set(toutesCles));
  const toutReplier = () => setOuverts(new Set());
  const imprimer = () => {
    toutDeplier();
    setOrdonnancesOuvertes(true);
    // Laisse le temps aux examens dépliés de charger leur contenu avant l'impression.
    setTimeout(() => window.print(), 2500);
  };

  const nbExamens = lignes?.length ?? 0;
  const a = age(patient?.dateNaissance);
  const identite: [string, string | null | undefined][] = patient
    ? [
        ["Né(e) le", patient.dateNaissance ? new Date(patient.dateNaissance).toLocaleDateString("fr-FR", { timeZone: "UTC" }) : null],
        ["Âge", a != null ? `${a} ans` : null],
        ["Sexe", patient.sexe === "M" ? "Homme" : patient.sexe === "F" ? "Femme" : patient.sexe],
        ["Téléphone", patient.telephone],
        ["Contact d'urgence", patient.contactUrgence],
        ["Adresse", patient.adresse],
        ["Profession", patient.profession],
        ["CIN", patient.cin],
      ]
    : [];

  const contenu = (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-2 sm:p-4 print:static print:block print:bg-white print:p-0" onClick={(e) => e.target === e.currentTarget && onFermer()}>
      <div role="dialog" aria-modal="true" className="flex max-h-[94vh] w-full max-w-5xl flex-col overflow-hidden rounded-3xl bg-[#F4F7FA] shadow-2xl print:max-h-none print:overflow-visible print:shadow-none">
        {/* En-tête patient */}
        <div className="bg-gradient-to-r from-[#004A66] to-[#0A7EA4] px-6 py-5 text-white">
          <div className="flex items-start justify-between gap-4">
            <div className="flex min-w-0 items-center gap-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/15 text-xl font-extrabold">
                {(ligne.patientNom[0] ?? "") + (ligne.patientPrenom[0] ?? "")}
              </div>
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-white/70">Archive Endoscopie</p>
                <h3 className="truncate text-2xl font-extrabold">{ligne.patientNom} {ligne.patientPrenom}</h3>
                <p className="text-sm text-white/80">
                  {passages.length} passage{passages.length > 1 ? "s" : ""} · {nbExamens} examen{nbExamens > 1 ? "s" : ""}
                </p>
              </div>
            </div>
            <button type="button" onClick={onFermer} aria-label="Fermer" className="rounded-xl p-1 text-white/80 hover:bg-white/10 hover:text-white print:hidden">
              <span className="material-symbols-outlined">close</span>
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-6 print:overflow-visible">
          {/* Identité du patient */}
          {patient && (
            <section className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h4 className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-wider text-[#006A8C]">
                  <span className="material-symbols-outlined text-[18px]">badge</span>
                  Identité du patient
                </h4>
                <PriseEnChargeBadge priseEnChargeId={patient.priseEnChargeId} />
              </div>
              <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 sm:grid-cols-4">
                {identite.filter(([, v]) => v).map(([k, v]) => (
                  <div key={k}>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#94A3B8]">{k}</p>
                    <p className="text-sm font-semibold text-[#0F172A]">{v}</p>
                  </div>
                ))}
              </div>
            </section>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
            <p className="text-xs font-bold uppercase tracking-wider text-[#64748B]">Passages en Endoscopie</p>
            <div className="flex gap-2">
              <button type="button" onClick={toutDeplier} className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-bold text-[#006A8C] hover:bg-[#F0F7FA]">Tout déplier</button>
              <button type="button" onClick={toutReplier} className="rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-xs font-bold text-[#64748B] hover:bg-[#F8FAFC]">Tout replier</button>
            </div>
          </div>

          {!lignes ? (
            <p className="text-sm text-[#94A3B8]">Chargement de l&apos;archive…</p>
          ) : (
            passages.map((p, i) => (
              <Repli
                key={p.cle}
                niveau={1}
                ouvert={ouverts.has(p.cle)}
                onBasculer={() => basculer(p.cle)}
                entete={
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="text-base font-extrabold capitalize text-[#0F172A]">{dateSeance(p.date, p.cle.startsWith("s-"))}</span>
                    {i === 0 && <span className="rounded-full bg-[#006A8C] px-2 py-0.5 text-[10px] font-bold uppercase text-white">Dernier passage</span>}
                    <span className="flex flex-wrap gap-1.5">
                      {p.examens.map((e) => (
                        <span key={e.prescriptionId} className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${getExamTypeBadgeClass(e.typeExamen)}`}>{libelleExamen(e.typeExamen)}</span>
                      ))}
                    </span>
                  </div>
                }
              >
                {p.examens.map((e) => {
                  const cle = `${p.cle}|${e.prescriptionId}`;
                  return (
                    <Repli
                      key={cle}
                      niveau={2}
                      ouvert={ouverts.has(cle)}
                      onBasculer={() => basculer(cle)}
                      entete={
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                          <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${getExamTypeBadgeClass(e.typeExamen)}`}>{libelleExamen(e.typeExamen)}</span>
                          {e.typeAnesthesie && <span className="text-[#475569]">Anesthésie {e.typeAnesthesie.toLowerCase()}</span>}
                          {e.prescripteur && <span className="text-[#64748B]">· prescrit par {e.prescripteur}</span>}
                          <span className={`ml-auto rounded-full px-2 py-0.5 text-[11px] font-bold ${e.resultatDisponible ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>
                            {e.resultatDisponible ? "Compte rendu disponible" : "Compte rendu en attente"}
                          </span>
                        </div>
                      }
                    >
                      <ContenuExamen
                        prescriptionId={e.prescriptionId}
                        onCharge={(d) => { if (!patient && d.prescription?.patient) setPatient(d.prescription.patient); }}
                      />
                    </Repli>
                  );
                })}
              </Repli>
            ))
          )}

          {/* Ordonnances et autres prescriptions du CHU (dont celles faites avec « Prescrire »). */}
          <Repli
            niveau={1}
            ouvert={ordonnancesOuvertes}
            onBasculer={() => setOrdonnancesOuvertes((v) => !v)}
            entete={<span className="text-base font-extrabold text-[#0F172A]">Ordonnances et prescriptions du CHU</span>}
          >
            <PrescriptionsChuTab patientId={ligne.patientId} />
          </Repli>
        </div>

        <div className="flex justify-end gap-3 border-t border-[#E2E8F0] bg-white px-6 py-3 print:hidden">
          <button type="button" onClick={onFermer} className="rounded-xl px-5 py-2 text-sm font-bold text-[#64748B] hover:bg-[#F8FAFC]">Fermer</button>
          <button type="button" onClick={imprimer} className="inline-flex items-center gap-1.5 rounded-xl bg-[#006A8C] px-5 py-2 text-sm font-bold text-white hover:bg-[#005A78]">
            <span className="material-symbols-outlined text-[18px]">print</span>
            Imprimer tout le dossier
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== "undefined" ? createPortal(contenu, document.body) : null;
}
