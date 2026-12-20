"use client";


import { libelleExamen } from "@/lib/examens-endoscopie";
import { AjouterExamenSeance } from "@/components/endoscopie/AjouterExamenSeance";
import { BoutonDossierPatient } from "@/components/patient-dossier/BoutonDossierPatient";
import { BoutonPrescrire } from "@/components/endoscopie/BoutonPrescrire";
import { useState, useRef, use, useEffect, useMemo, Suspense } from "react";
import { useRouter } from "next/navigation";
import { appendFinalSegment, capitalizeFirst, ensureEndsWithPunctuation } from "@/components/voice/formatTranscript";
import { AppShell, PAGE_CONTENT_CLASS } from "@/components/layout/AppShell";
import { RequireRole } from "@/components/auth/RequireRole";
import VoiceRecorder from "@/components/voice/VoiceRecorder";
import TranscriptionEditor, { type SavedTranscriptionEntry } from "@/components/voice/TranscriptionEditor";
import { truncateText } from "@/components/voice/formatTranscript";
import HistoryModal from "@/components/ui/HistoryModal";
import { apiFetch, apiJson, apiUrl } from "@/lib/api";
import { usePatient } from "@/contexts/PatientContext";
import { mapProcedureToExamType, getConstatationsFields, type ConstatationField } from "@/lib/examOrgans";
import { fetchSessionSiblings, type SessionInfo } from "@/lib/exam-session";
import { getExamTypeBadgeClass } from "@/lib/exam-type-colors";

/**
 * Insère la réponse dictée à la fin du BLOC de l'organe donné (entre son libellé et
 * celui de l'organe suivant qui le suit dans le texte, ou la fin du texte) plutôt qu'à
 * la toute fin du document — indispensable pour recliquer sur un organe déjà décrit
 * (jumpToOrgan) : la dictée doit reprendre là où est ce bloc, pas systématiquement en
 * bas de tout le texte.
 */
function insertAnswerIntoOrganBlock(
  cur: string,
  fields: ConstatationField[],
  fieldIndex: number,
  answer: string,
): string {
  const field = fields[fieldIndex];
  // Recherche sur "Label :" SANS exiger l'espace de fin : un organe resté vide puis
  // quitté voit son "Label : " converti en "Label :." par la ponctuation automatique
  // (voir l'effet d'écriture plus bas) — les deux-points sont le seul repère fiable,
  // présent que le contenu soit vide, ponctué, ou déjà rempli.
  const labelPrefix = `${field.label} :`;
  const labelStart = cur.indexOf(labelPrefix);
  if (labelStart === -1) {
    // Le libellé n'est pas encore écrit (ne devrait pas arriver, l'effet d'écriture
    // automatique le précède toujours) — repli sur l'ajout en fin de texte.
    return cur.endsWith(' ') || !cur ? cur + answer : `${cur} ${answer}`;
  }

  // Fin du bloc de cet organe = début du prochain libellé d'organe qui apparaît après
  // lui dans le texte (n'importe lequel des autres organes, peu importe l'ordre visité),
  // ou la fin du texte s'il n'y en a pas.
  const afterLabel = labelStart + labelPrefix.length;
  let blockEnd = cur.length;
  for (const other of fields) {
    if (other.key === field.key) continue;
    const otherPrefix = `\n${other.label} :`;
    const pos = cur.indexOf(otherPrefix, afterLabel);
    if (pos !== -1 && pos < blockEnd) blockEnd = pos;
  }

  const before = cur.slice(0, blockEnd);
  const after = cur.slice(blockEnd);
  const needsSpace = before.length > 0 && !before.endsWith(' ') && !before.endsWith('\n');
  return `${before}${needsSpace ? ' ' : ''}${answer}${after}`;
}


function PrescriptionWorkflowContent() {
  const router = useRouter();
  const { patientId, prescriptionId, patientName, procedure, setPatientData } = usePatient();
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [medicalNotes, setMedicalNotes] = useState("");
  const [transcriptText, setTranscriptText] = useState("");
  const [savedMedicalNotes, setSavedMedicalNotes] = useState<SavedTranscriptionEntry[]>([]);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  // Chargée/renvoyée telle quelle (édition déplacée vers /prescription-post-acte) — juste
  // pour ne pas l'écraser à null quand cette page enregistre le reste (saveOperation
  // envoie systématiquement tous les champs, jamais une fusion partielle côté backend).
  const [prescriptionPostActe, setPrescriptionPostActe] = useState("");
  const [organIndex, setOrganIndex] = useState(0);
const lastSavedTranscriptionRef = useRef("");
  const controlsRef = useRef<{ start: () => void; stop: () => void; restart: () => void; pause: () => void; resume: () => void } | null>(null);
  const observationTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Liste des organes à décrire pour ce type d'examen — dictée guidée organe par
  // organe (voir handleFinalTranscript) : même source que le compte rendu, pour que
  // les deux restent alignés.
  const examType = useMemo(() => mapProcedureToExamType(procedure), [procedure]);
  const organFields = useMemo(() => (examType ? getConstatationsFields(examType) : []), [examType]);
  const currentOrgan = organFields[organIndex];
  // VoiceRecorder ne reconstruit son écouteur SpeechRecognition qu'au démarrage de
  // l'écoute (pas à chaque re-render) : onFinalTranscript reste donc figé sur les
  // valeurs de son closure d'origine pendant toute une session d'écoute continue.
  // On passe par des refs, synchronisées pendant le rendu (pas via un effet, qui
  // laisserait une fenêtre où la ref serait encore vide/obsolète), pour toujours lire
  // l'organe courant à l'instant de l'appel plutôt que celui capturé au démarrage.
  const organIndexRef = useRef(organIndex);
  organIndexRef.current = organIndex;
  const organFieldsRef = useRef(organFields);
  organFieldsRef.current = organFields;
  // Ancienne minuterie d'avancement sur silence (retirée : on ne change d'organe que sur
  // demande du médecin) — gardée pour annuler proprement tout délai en cours.
  const organAdvanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Écrit automatiquement le nom de l'organe directement dans le champ "Observation
  // durant l'examen" dès que c'est son tour — le médecin n'a plus qu'à dicter
  // l'observation pour compléter la ligne (voir handleFinalTranscript). Vérifie la
  // présence de "Label :" (sans l'espace de fin) plutôt que "Label : " exact : un organe
  // resté vide puis quitté voit son "Label : " converti en "Label :." par la ponctuation
  // ci-dessous — chercher avec l'espace ne le retrouvait plus et le réécrivait en double
  // à la fin du texte à chaque nouveau passage.
  useEffect(() => {
    if (!currentOrgan) return;
    const labelPrefix = `${currentOrgan.label} :`;
    const label = `${currentOrgan.label} : `;
    setTranscriptText((cur) => {
      if (cur.includes(labelPrefix)) return cur;
      if (!cur.trim()) return label;
      const withPunctuation = ensureEndsWithPunctuation(cur.replace(/\s+$/, ''));
      return `${withPunctuation}\n${label}`;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentOrgan]);

  useEffect(() => {
    async function loadData() {
      if (!prescriptionId) return;
      // Pas de reset ici : l'effet d'écriture automatique de l'organe (ci-dessus)
      // dépend de currentOrgan et s'exécute dans le même rendu quand on change
      // d'examen (voir handleNextExam) — remettre transcriptText à "" ici, après lui,
      // écraserait le libellé du premier organe qu'il vient d'écrire.
      try {
        const opData = await apiJson<any>(`/api/operations/${prescriptionId}`).catch(() => null);
        if (opData) {
          if (opData.observationNotes) setTranscriptText(opData.observationNotes);
          setMedicalNotes(opData.medicalNotes || "");
          setSavedMedicalNotes(opData.voiceTranscripts || []);
          setPrescriptionPostActe(opData.prescriptionPostActe || "");
        }
      } catch (err) {
        console.error("Erreur chargement operation:", err);
      }
    }
    loadData();
  }, [prescriptionId]);

  // Session groupée (plusieurs examens du même patient sur le même créneau, voir
  // getSameSlotSiblings côté backend) — permet d'enchaîner la dictée procédure par
  // procédure sans quitter la page opération tant qu'il en reste.
  useEffect(() => {
    if (!prescriptionId) {
      setSession(null);
      return;
    }
    let cancelled = false;
    fetchSessionSiblings(prescriptionId)
      .then((s) => { if (!cancelled) setSession(s); })
      .catch(() => { if (!cancelled) setSession(null); });
    return () => { cancelled = true; };
  }, [prescriptionId]);

  const saveOperation = async (postActeOverride?: string) => {
    if (!prescriptionId || !patientId) return;
    const payload = {
      prescriptionId,
      patientId,
      observationNotes: transcriptText || null,
      medicalNotes,
      voiceTranscripts: savedMedicalNotes,
      prescriptionPostActe: (postActeOverride ?? prescriptionPostActe) || null,
    };
    try {
      await apiFetch('/api/operations', {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    } catch (err) {
      console.error("Erreur sauvegarde:", err);
    }
  };

  // Auto-save : enregistre les notes si l'utilisateur quitte la page sans cliquer
  useEffect(() => {
    const handleBeforeUnload = () => {
      if (!prescriptionId || !patientId) return;
      const payload = JSON.stringify({ prescriptionId, patientId, observationNotes: transcriptText || null, medicalNotes, voiceTranscripts: savedMedicalNotes, prescriptionPostActe: prescriptionPostActe || null });
      navigator.sendBeacon('/api/operations', new Blob([payload], { type: 'application/json' }));
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [prescriptionId, patientId, medicalNotes, savedMedicalNotes, prescriptionPostActe]);

  const handleFinalTranscript = (text: string, meta?: { startsAfterPause?: boolean }) => {
    const normalized = text.trim();
    if (!normalized) return;

    const fields = organFieldsRef.current;
    const organ = fields[organIndexRef.current];

    if (organ) {
      // Dictée guidée : le nom de l'organe est déjà écrit dans le champ (voir l'effet
      // ci-dessus) — on complète SON bloc avec l'observation dictée (pas forcément la
      // fin du texte : après un clic sur un organe déjà décrit, ce bloc peut être suivi
      // d'autres organes déjà remplis).
      // On reste sur cet organe, même après un long silence : on ne passe au suivant
      // qu'à la pause du micro, au bouton « Organe suivant » ou au clic sur un organe.
      const answer = capitalizeFirst(normalized);
      setTranscriptText((cur) => insertAnswerIntoOrganBlock(cur, fields, organIndexRef.current, answer));
      return;
    }

    setTranscriptText((cur) => appendFinalSegment(cur, normalized, Boolean(meta?.startsAfterPause)));
  };

  const clearOrganAdvanceTimer = () => {
    if (organAdvanceTimerRef.current) {
      clearTimeout(organAdvanceTimerRef.current);
      organAdvanceTimerRef.current = null;
    }
  };

  // Avance vers l'organe suivant — à la pause du micro ou via le bouton "Organe suivant".
  const advanceToNextOrgan = () => {
    clearOrganAdvanceTimer();
    const fields = organFieldsRef.current;
    const nextIndex = Math.min(organIndexRef.current + 1, fields.length);
    organIndexRef.current = nextIndex;
    setOrganIndex(nextIndex);
    // Curseur placé tout de suite sur l'organe suivant (20/12/2026) : le médecin peut
    // taper sans recliquer dans le champ (voir l'effet « curseurEnAttente » ci-dessous).
    curseurEnAttenteRef.current = nextIndex;
  };

  // Organe dont le curseur doit être placé dès que son libellé est écrit dans le champ.
  const curseurEnAttenteRef = useRef<number | null>(null);
  useEffect(() => {
    const index = curseurEnAttenteRef.current;
    if (index === null) return;
    const field = organFieldsRef.current[index];
    const textarea = observationTextareaRef.current;
    if (!field || !textarea) {
      curseurEnAttenteRef.current = null;
      return;
    }
    const labelPrefix = `${field.label} :`;
    const labelStart = transcriptText.indexOf(labelPrefix);
    if (labelStart === -1) return; // libellé pas encore écrit : on attend le rendu suivant
    curseurEnAttenteRef.current = null;
    let blockEnd = transcriptText.length;
    for (const other of organFieldsRef.current) {
      if (other.key === field.key) continue;
      const pos = transcriptText.indexOf(`\n${other.label} :`, labelStart + labelPrefix.length);
      if (pos !== -1 && pos < blockEnd) blockEnd = pos;
    }
    requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(blockEnd, blockEnd);
      textarea.scrollTop = Math.max(0, textarea.scrollHeight * (blockEnd / Math.max(1, transcriptText.length)) - textarea.clientHeight / 2);
    });
  }, [transcriptText, organIndex]);

  // Clic direct sur un organe de la liste — permet au médecin de revenir sur un organe
  // déjà décrit (ou d'en sauter un) sans attendre l'avancement automatique. Même geste
  // que "Organe suivant" (annule l'avancement programmé), juste vers un index choisi
  // plutôt que +1. La dictée qui suit s'insère désormais dans le bloc de cet organe
  // (voir insertAnswerIntoOrganBlock), pas en fin de texte — on place aussi le curseur
  // visuellement au même endroit, pour que la frappe manuelle suive la même règle.
  const jumpToOrgan = (index: number) => {
    clearOrganAdvanceTimer();
    organIndexRef.current = index;
    setOrganIndex(index);
    // Même placement du curseur que « Organe suivant » (effet curseurEnAttente).
    curseurEnAttenteRef.current = index;
  };

  // Pause du micro : simple pause, on reste sur l'organe en cours. On ne passe à
  // l'organe suivant que si le médecin le veut (bouton « Organe suivant » ou clic sur
  // un organe de la liste).
  const handleManualPause = () => {
    clearOrganAdvanceTimer();
  };

  // Le médecin recommence à parler (résultat intermédiaire non vide) avant la fin du
  // délai de silence : il n'a pas fini de décrire l'organe en cours, on annule
  // l'avancement programmé plutôt que de couper sa phrase.
  const handleObservationActivity = (data: { final?: string; interim?: string }) => {
    if (data.interim && data.interim.trim()) {
      clearOrganAdvanceTimer();
    }
  };

  useEffect(() => clearOrganAdvanceTimer, []);

  // Bascule vers un autre examen de la même session groupée — même remise à zéro que le
  // bouton "Examen suivant" du pied de page, déclenchée ici depuis la case à cocher du
  // type d'examen correspondant plutôt qu'automatiquement en fin de dictée.
  // Examens de la séance déjà terminés (bouton « Examen suivant »), gardés pour la
  // séance du navigateur : l'ordre des examens est libre, le 2ᵉ peut passer avant le 1ᵉʳ.
  // Par patient (et non par liste d'examens) : un examen ajouté en cours de séance change la
  // liste, il ne doit pas faire oublier ceux déjà terminés.
  const cleTermines = patientId ? `endo_examens_termines_${patientId}` : "";
  const lireTermines = (): string[] => {
    if (!cleTermines || typeof window === "undefined") return [];
    try {
      return JSON.parse(window.sessionStorage.getItem(cleTermines) || "[]");
    } catch {
      return [];
    }
  };
  const marquerTermine = (id: string) => {
    if (!cleTermines) return;
    const deja = lireTermines();
    if (!deja.includes(id)) window.sessionStorage.setItem(cleTermines, JSON.stringify([...deja, id]));
  };
  const examenRestant = (exams: SessionInfo["exams"] | undefined, courant: string | null) => {
    const termines = new Set(lireTermines());
    return exams?.find((e) => e.id !== courant && !termines.has(e.id)) ?? null;
  };

  // Examen fait = compte rendu enregistré, ou dictée terminée (« Examen suivant ») : il
  // reste coché dans la liste des examens de la séance.
  const examenFait = (exam: SessionInfo["exams"][number]) => exam.hasResultat || lireTermines().includes(exam.id);

  // À l'arrivée sur la page, le premier examen de la séance pas encore fait est
  // sélectionné par défaut (20/12/2026), quel que soit l'examen choisi dans la liste.
  const premierChoixFaitRef = useRef(false);
  useEffect(() => {
    if (premierChoixFaitRef.current || !session?.sameSlot || !prescriptionId) return;
    if (!session.exams.some((e) => e.id === prescriptionId)) return;
    premierChoixFaitRef.current = true;
    const premier = session.exams.find((e) => !examenFait(e));
    if (!premier || premier.id === prescriptionId) return;
    // Rien n'a encore été dicté : bascule simple, sans enregistrer l'examen quitté.
    setTranscriptText("");
    setMedicalNotes("");
    setSavedMedicalNotes([]);
    setPrescriptionPostActe("");
    organIndexRef.current = 0;
    setOrganIndex(0);
    setPatientData({ prescriptionId: premier.id, procedure: premier.typeExamen });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session, prescriptionId]);

  const handleSwitchExam = async (exam: SessionInfo["exams"][number]) => {
    if (!prescriptionId || exam.id === prescriptionId) return;
    await saveOperation();
    setTranscriptText("");
    setMedicalNotes("");
    setSavedMedicalNotes([]);
    setPrescriptionPostActe("");
    organIndexRef.current = 0;
    setOrganIndex(0);
    setPatientData({ prescriptionId: exam.id, procedure: exam.typeExamen });
  };

  const handleAudioReady = (_blob: Blob) => {
    // audio blob ready for upload if needed
  };

  const handleSaveTranscription = (text: string) => {
    const normalized = text.trim();
    if (!normalized) return;

    if (lastSavedTranscriptionRef.current === normalized) {
      return;
    }

    const newEntry: SavedTranscriptionEntry = {
      id: Date.now().toString(),
      content: normalized,
      timestamp: new Date().toLocaleString("fr-FR"),
    };

    setSavedMedicalNotes((prev) => [newEntry, ...prev]);
    lastSavedTranscriptionRef.current = normalized;
  };

  const handleDeleteSavedTranscription = (id: string) => {
    setSavedMedicalNotes((prev) => prev.filter((entry) => entry.id !== id));
  };

  const handleClearEditor = () => {
    organIndexRef.current = 0;
    setOrganIndex(0);
    const firstOrgan = organFieldsRef.current[0];
    setTranscriptText(firstOrgan ? `${firstOrgan.label} : ` : "");
  };

  
  const handleNotesFinalTranscript = (text: string, meta?: { startsAfterPause?: boolean }) => {
    const normalized = text.trim();
    if (!normalized) return;

    setMedicalNotes((cur) => {
      const out = appendFinalSegment(cur, normalized, Boolean(meta?.startsAfterPause));
      return out;
    });
  };

  const handleCancelEdit = () => {
    setTranscriptText("");
  };

  const setControls = (c: { start: () => void; stop: () => void; restart: () => void; pause: () => void; resume: () => void } | null) => {
    controlsRef.current = c;
  };

  const latestSavedNote = savedMedicalNotes[0];
  const latestHistories = savedMedicalNotes.slice(0, 2);

  return (
    <AppShell>
      <RequireRole role="MEDECIN">
      <div className={PAGE_CONTENT_CLASS}>
        <div className="space-y-5">
          <section className="overflow-hidden rounded-3xl border border-white/70 bg-white/90 shadow-[0_18px_60px_rgba(15,23,42,0.08)] backdrop-blur-xl">
            <div className="bg-gradient-to-r from-blue-950 via-blue-900 to-sky-700 px-6 py-6 text-white lg:px-8">
              <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
                <div className="max-w-3xl space-y-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.24em] text-white/90">
                      <span className="material-symbols-outlined text-[18px]">clinical_notes</span>
                      Opération Endoscopie
                    </div>
                    {session?.sameSlot && (
                      <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-xs font-semibold text-white/90">
                        <span className="material-symbols-outlined text-[16px]">layers</span>
                        Examen {session.exams.findIndex((e) => e.id === prescriptionId) + 1} / {session.exams.length}
                      </div>
                    )}
                  </div>
                  <div className="space-y-2">
                    {session?.sameSlot && session.exams.length > 1 ? (
                      // Examens multiples sur la même séance : à cocher plutôt qu'un simple
                      // badge de position — permet de voir et de choisir directement le type
                      // d'examen en cours de dictée, sans attendre "Examen suivant" en pied de page.
                      <div className="flex flex-wrap items-center gap-2">
                        {session.exams.map((exam) => (
                          // Même couleur par type d'examen que partout ailleurs (Fil de
                          // prescription, badges de procédure...) — l'anneau blanc marque
                          // seulement lequel est actif, la couleur elle-même ne change pas.
                          // Taille réduite (pas le grand titre) pour que toutes les
                          // procédures tiennent sans défilement horizontal.
                          <label
                            key={exam.id}
                            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold uppercase tracking-wide transition-all ${getExamTypeBadgeClass(exam.typeExamen)} ${
                              exam.id === prescriptionId ? "ring-2 ring-white shadow-md" : examenFait(exam) ? "opacity-90 hover:opacity-100" : "opacity-70 hover:opacity-100"
                            }`}
                            title={examenFait(exam) && exam.id !== prescriptionId ? "Examen déjà fait" : undefined}
                          >
                            <input
                              type="checkbox"
                              checked={exam.id === prescriptionId || examenFait(exam)}
                              onChange={() => handleSwitchExam(exam)}
                              className="h-3.5 w-3.5 rounded"
                            />
                            {libelleExamen(exam.typeExamen)}
                          </label>
                        ))}
                      </div>
                    ) : (
                      <p className={`inline-flex items-center rounded-2xl px-4 py-2 text-2xl lg:text-3xl font-black uppercase tracking-wide ${getExamTypeBadgeClass(procedure || "")}`}>
                        {libelleExamen(procedure) || "Non renseignée"}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
                  <AjouterExamenSeance
                    prescriptionId={prescriptionId}
                    dejaPresents={session?.sameSlot ? session.exams.map((e) => e.typeExamen) : [procedure || ""]}
                    onAjoute={async (examen) => {
                      // L'examen en cours est considéré comme fait : on passe tout de suite au
                      // nouvel examen ; « Examen suivant » ramènera aux autres examens restants.
                      marquerTermine(prescriptionId);
                      await handleSwitchExam({ id: examen.id, patientId: patientId || "", typeExamen: examen.typeExamen, hasOperation: false, hasResultat: false });
                    }}
                  />
                  <BoutonDossierPatient prescriptionId={prescriptionId} />
                  <BoutonPrescrire patientId={patientId || ""} />
                </div>
              </div>
            </div>
          </section>



          <section className="space-y-5">
            <div className="rounded-3xl border border-slate-200/70 bg-white p-5 shadow-[0_12px_30px_rgba(15,23,42,0.05)] lg:p-6">
              {organFields.length > 0 ? (
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap gap-2">
                    {organFields.map((field, i) => (
                      <button
                        key={field.key}
                        type="button"
                        onClick={() => jumpToOrgan(i)}
                        title={`Revenir sur « ${field.label} »`}
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold transition-colors cursor-pointer hover:opacity-80 ${
                          i === organIndex
                            ? "bg-[#006A8C] text-white"
                            : i < organIndex
                              ? "bg-emerald-100 text-emerald-700"
                              : "bg-slate-100 text-[#64748B]"
                        }`}
                      >
                        {i < organIndex && <span className="material-symbols-outlined text-[14px]">check</span>}
                        {field.label}
                      </button>
                    ))}
                  </div>
                  {currentOrgan && (
                    <button
                      type="button"
                      onClick={advanceToNextOrgan}
                      title="Passer à l'organe suivant — dictez librement, avec toutes les pauses nécessaires, puis cliquez ici quand vous avez fini de décrire cet organe"
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[#006A8C] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#005a76] transition-colors shrink-0"
                    >
                      Organe suivant
                      <span className="material-symbols-outlined text-[16px]">arrow_forward</span>
                    </button>
                  )}
                </div>
              ) : procedure ? (
                <p className="mb-4 text-xs text-amber-600">
                  Type d&apos;examen « {procedure} » non reconnu — dictée guidée par organe indisponible pour cette procédure.
                </p>
              ) : null}

              <div className="mb-6">
                <VoiceRecorder
                  hideTextArea
                  statusIdleText="Observation durant l'examen"
                  onFinalTranscript={handleFinalTranscript}
                  onTranscriptChange={handleObservationActivity}
                  // Pause = simple pause, jamais de changement d'organe (voir handleManualPause).
                  onManualPause={handleManualPause}
                  onAudio={handleAudioReady}
                  exposeControls={setControls}
                />
              </div>

              <textarea
                ref={observationTextareaRef}
                className="min-h-56 w-full rounded-2xl border border-[#E2E8F0] bg-[#F8F9FB] px-4 py-3 text-sm text-[#334155] outline-none transition-all placeholder:text-slate-400 focus:border-blue-400 focus:bg-white focus:ring-4 focus:ring-blue-100"
                placeholder=""
                rows={8}
                onChange={(event) => {
                  const suivant = event.target.value;
                  // Les noms d'organes (« Label : ») écrits automatiquement ne se
                  // modifient pas : une frappe qui en abîme un est ignorée.
                  const abime = organFieldsRef.current.some(
                    (f) => transcriptText.includes(`${f.label} :`) && !suivant.includes(`${f.label} :`),
                  );
                  if (!abime) setTranscriptText(suivant);
                }}
                value={transcriptText}
              />

              <div className="mt-4 flex flex-wrap gap-2 items-center justify-end border-t border-[#F1F5F9] pt-4">
                <button onClick={handleClearEditor} type="button" className="rounded-xl border border-slate-300 px-4 py-2 text-sm hover:bg-slate-50 transition-colors">Effacer la transcription</button>
                <button onClick={() => handleSaveTranscription(transcriptText)} type="button" className="rounded-xl bg-slate-700 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 transition-colors">Enregistrer la transcription</button>
              </div>
            </div>
          </section>

          <section className="rounded-3xl border border-slate-200/70 bg-white p-5 shadow-[0_12px_30px_rgba(15,23,42,0.05)] lg:p-6">
            <div className="mb-6">
              <VoiceRecorder hideTextArea statusIdleText="Notes complémentaires" onFinalTranscript={handleNotesFinalTranscript} />
            </div>

            <textarea
              className="min-h-56 w-full rounded-2xl border border-[#E2E8F0] bg-[#F8F9FB] px-4 py-3 text-sm text-[#334155] outline-none transition-all placeholder:text-slate-400 focus:border-blue-400 focus:bg-white focus:ring-4 focus:ring-blue-100"
              placeholder=""
              rows={8}
              onChange={(event) => setMedicalNotes(event.target.value)}
              value={medicalNotes}
            />

            <div className="mt-4 flex flex-wrap gap-2 items-center justify-end border-t border-[#F1F5F9] pt-4">
              <button
                type="button"
                onClick={() => setMedicalNotes("")}
                className="rounded-xl border border-slate-300 px-4 py-2 text-sm hover:bg-slate-50 transition-colors"
              >
                Effacer la note
              </button>
              <button
                type="button"
                onClick={() => handleSaveTranscription(medicalNotes)}
                className="rounded-xl bg-slate-700 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-800 transition-colors"
              >
                Enregistrer la note
              </button>
            </div>
          </section>
        </div>
      </div>

      <footer className="fixed bottom-0 right-0 w-full lg:w-[calc(100%-16rem)] bg-white border-t border-[#E2E8F0] p-4 shadow-xl z-50">
        <div className="max-w-[896px] mx-auto flex items-center justify-end">

          <button
            onClick={async () => {
              await saveOperation();
              router.push('/checklists/avant');
            }}
            className="px-6 py-3 border border-[#E2E8F0] text-[#475569] rounded-xl font-semibold flex items-center gap-2 transition-all duration-200 hover:scale-105 hover:shadow-lg active:scale-95 hover:bg-slate-50 mr-4"
          >
            <span className="material-symbols-outlined text-[20px]">arrow_back</span>
            Retour Check-list Avant
          </button>
          <button
            onClick={async () => {
              await saveOperation();
              // Session groupée : enchaîne sur l'examen suivant DE LA LISTE (position dans
              // session.exams), pas "le premier sans dictée enregistrée" — hasOperation
              // devient vrai dès qu'une ligne existe en base, y compris juste en passant sur
              // un examen sans rien y dicter (saveOperation à chaque navigation), ce qui
              // sautait à tort "Passer Prescription Post-Acte" alors qu'il restait des
              // examens à décrire.
              const freshSession = prescriptionId ? await fetchSessionSiblings(prescriptionId).catch(() => null) : null;
              // Examen en cours terminé ; le suivant est n'importe quel examen de la séance
              // pas encore terminé, quel que soit l'ordre dans lequel on les fait.
              if (prescriptionId) marquerTermine(prescriptionId);
              const next = freshSession?.sameSlot ? examenRestant(freshSession.exams, prescriptionId) : null;
              if (next) {
                // Reset synchrone AVANT de changer d'examen : l'effet d'écriture automatique
                // de l'organe (dépend de currentOrgan) doit repartir d'un champ vide, pas
                // continuer à ajouter à la suite du texte de l'examen précédent.
                setTranscriptText("");
                setMedicalNotes("");
                setSavedMedicalNotes([]);
                setPrescriptionPostActe("");
                organIndexRef.current = 0;
                setOrganIndex(0);
                setPatientData({ prescriptionId: next.id, procedure: next.typeExamen });
                return;
              }
              // La Prescription Post-Acte suit désormais l'opération, avant la
              // Check-list Après (page dédiée — voir /prescription-post-acte).
              router.push('/prescription-post-acte');
            }}
            className="px-8 py-3 bg-gradient-to-r from-[#006A8C] to-[#0A7EA4] text-white rounded-xl shadow-lg shadow-blue-900/20 font-semibold flex items-center gap-2 transition-all duration-200 hover:scale-105 hover:shadow-lg active:scale-95 hover:opacity-90"
          >
            {(() => {
              const hasNext = !!session?.sameSlot && !!examenRestant(session.exams, prescriptionId);
              return hasNext ? "Examen suivant" : "Passer Prescription Post-Acte";
            })()}
            <span className="material-symbols-outlined text-[20px]">arrow_forward</span>
          </button>
        </div>
      </footer>
      </RequireRole>
    </AppShell>
  );
}

export default function PrescriptionWorkflowPage() {
  return (
    <Suspense fallback={<div>Chargement...</div>}>
      <PrescriptionWorkflowContent />
    </Suspense>
  );
}
