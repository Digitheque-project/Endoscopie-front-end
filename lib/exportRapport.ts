// Export du rapport d'activité (copie de l'Accueil) en PDF (jspdf + autotable) ou en
// Excel (.xlsx, exceljs). Les deux formats suivent la même trame : en-tête
// (CHU, titre, période), résumé chiffré, puis une partie par onglet du
// rapport, avec exactement les lignes affichées (filtres actifs compris).
// Bibliothèques chargées à la demande : rien n'alourdit la page tant qu'on
// n'exporte pas.

export interface RapportSection {
  titre: string;
  colonnes: string[];
  lignes: string[][];
}

export interface RapportExport {
  chu: string;
  titre: string;
  periode: string;
  resume: { libelle: string; valeur: number }[];
  sections: RapportSection[];
}

const BLEU_CHU: [number, number, number] = [0, 91, 130];

function nomFichier(model: RapportExport, extension: string): string {
  const periode = model.periode.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
  return `rapport-endoscopie-${periode || 'periode'}.${extension}`;
}

function genereLe(): string {
  return new Date().toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
}

function telecharger(blob: Blob, nom: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nom;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportRapportPdf(model: RapportExport, mode: 'telecharger' | 'imprimer' = 'telecharger'): Promise<void> {
  const [{ jsPDF }, autoTableModule] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const autoTable = autoTableModule.default;
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const marginX = 12;

  // En-tête officiel commun à tous les documents (28/11/2026).
  const { dessinerEnteteOfficiel } = await import('./enteteOfficielPdf');
  const y0 = await dessinerEnteteOfficiel(doc, { margeX: marginX });
  doc.setFontSize(16);
  doc.setTextColor(...BLEU_CHU);
  doc.text(model.titre, doc.internal.pageSize.getWidth() / 2, y0 + 2, { align: 'center' });
  doc.setFontSize(10);
  doc.setTextColor(60);
  doc.text(`Période : ${model.periode}`, marginX, y0 + 9);
  doc.text(`Généré le ${genereLe()}`, doc.internal.pageSize.getWidth() - marginX, y0 + 9, { align: 'right' });

  autoTable(doc, {
    startY: y0 + 14,
    head: [['Indicateur', 'Nombre']],
    body: model.resume.map((r) => [r.libelle, String(r.valeur)]),
    theme: 'grid',
    headStyles: { fillColor: BLEU_CHU },
    columnStyles: { 1: { halign: 'right', cellWidth: 30 } },
    tableWidth: 110,
    margin: { left: marginX },
  });

  for (const section of model.sections) {
    const lastY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 35;
    let y = lastY + 10;
    if (y > doc.internal.pageSize.getHeight() - 30) {
      doc.addPage();
      y = 16;
    }
    doc.setFontSize(12);
    doc.setTextColor(...BLEU_CHU);
    doc.text(`${section.titre} (${section.lignes.length})`, marginX, y);
    autoTable(doc, {
      startY: y + 3,
      head: [section.colonnes],
      body: section.lignes.length ? section.lignes : [[{ content: 'Aucune donnée sur la période', colSpan: section.colonnes.length }]],
      theme: 'striped',
      headStyles: { fillColor: BLEU_CHU },
      styles: { fontSize: 8, cellPadding: 1.5 },
      margin: { left: marginX, right: marginX },
    });
  }

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(140);
    doc.text(`Page ${i} / ${pages}`, doc.internal.pageSize.getWidth() - marginX, doc.internal.pageSize.getHeight() - 6, {
      align: 'right',
    });
  }

  if (mode === 'imprimer') {
    // « Imprimer » imprime ce même PDF (et non la page à l'écran).
    const { imprimerPdf } = await import('./enteteOfficielPdf');
    imprimerPdf(doc);
    return;
  }
  doc.save(nomFichier(model, 'pdf'));
}

export async function exportRapportExcel(model: RapportExport): Promise<void> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = model.chu;
  wb.created = new Date();

  const entete = { bold: true, color: { argb: 'FFFFFFFF' } };
  const fondEntete = { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FF005B82' } };

  const resume = wb.addWorksheet('Résumé');
  resume.addRow([model.chu]).font = { size: 10, color: { argb: 'FF666666' } };
  resume.addRow([model.titre]).font = { size: 14, bold: true, color: { argb: 'FF005B82' } };
  resume.addRow([`Période : ${model.periode}`]);
  resume.addRow([`Généré le ${genereLe()}`]);
  resume.addRow([]);
  const tete = resume.addRow(['Indicateur', 'Nombre']);
  tete.eachCell((c) => {
    c.font = entete;
    c.fill = fondEntete;
  });
  model.resume.forEach((r) => resume.addRow([r.libelle, r.valeur]));
  resume.getColumn(1).width = 34;
  resume.getColumn(2).width = 12;

  for (const section of model.sections) {
    // Nom d'onglet Excel : 31 caractères max, sans : \ / ? * [ ]
    const ws = wb.addWorksheet(section.titre.replace(/[:\\/?*[\]]/g, ' ').slice(0, 31));
    const head = ws.addRow(section.colonnes);
    head.eachCell((c) => {
      c.font = entete;
      c.fill = fondEntete;
    });
    section.lignes.forEach((l) => ws.addRow(l));
    ws.views = [{ state: 'frozen', ySplit: 1 }];
    section.colonnes.forEach((titre, i) => {
      const max = Math.max(titre.length, ...section.lignes.map((l) => (l[i] ?? '').length));
      ws.getColumn(i + 1).width = Math.min(60, Math.max(10, max + 2));
    });
  }

  const buffer = await wb.xlsx.writeBuffer();
  telecharger(
    new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    nomFichier(model, 'xlsx'),
  );
}
