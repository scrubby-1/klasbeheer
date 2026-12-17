// Leest Smartschool-syntheserapporten (PDF) in de browser en haalt per leerling de cijfers per vak eruit.
// De PDF verlaat de browser niet. Het uitlezen gebeurt op basis van de positie van elk stukje tekst,
// zodat een cijfer altijd in de juiste kolom (DW, PW, TOT, KG) terechtkomt, ook als vakjes leeg zijn.
import type { ImportedReport, ReportSubject } from './types.ts';

export interface TextItem {
  str: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ParsedStudentReport extends ImportedReport {
  studentName: string;
  className: string;
}

const NUM = /^\d{1,3}(?:[.,]\d+)?$/;
const toNum = (s: string) => Number(s.replace(',', '.'));
const center = (i: TextItem) => i.x + i.w / 2;

interface Column {
  key: string; // uren, DW1, PW1, TOT1, KG1, DW2, PW2, PW3, TOT2, KG2
  c: number;
}

/** Herkent de kolommen in de koprij ("Vakken uren DW 1 PW 1 TOT KG DW 2 PW 2 PW 3 TOT KG"). */
function columns(header: TextItem[]): Column[] {
  const cols: Column[] = [];
  let tot = 0;
  let kg = 0;
  for (const it of [...header].sort((a, b) => a.x - b.x)) {
    const t = it.str.trim().toUpperCase().replace(/\s+/g, ' ');
    let key = '';
    if (t === 'UREN') key = 'uren';
    else if (/^(DW|PW) ?\d$/.test(t)) key = t.replace(' ', '');
    else if (t === 'TOT') key = `TOT${++tot}`;
    else if (t === 'KG') key = `KG${++kg}`;
    if (key) cols.push({ key, c: center(it) });
  }
  return cols;
}

/** Eén pagina met de puntentabel van één leerling uitlezen. Andere pagina's geven null. */
export function parseReportPage(items: TextItem[]): ParsedStudentReport | null {
  const clean = items.filter((i) => i.str.trim());
  const vakken = clean.find((i) => /^vakken$/i.test(i.str.trim()));
  if (!vakken) return null;
  const headerY = vakken.y;
  const header = clean.filter((i) => Math.abs(i.y - headerY) < 2.5);
  const cols = columns(header);
  const uren = cols.find((c) => c.key === 'uren');
  if (!uren || !cols.some((c) => c.key.startsWith('TOT'))) return null;

  // kop boven de tabel: leerling, klas, rapportnummer
  const top = clean.filter((i) => i.y > headerY + 25);
  const synth = top.find((i) => /^syntheserapport/i.test(i.str.trim()));
  const reportNo = synth ? Number(/(\d+)/.exec(synth.str)?.[1] ?? '') || undefined : undefined;
  const rest = top.filter(
    (i) => i !== synth && !/^schooljaar/i.test(i.str.trim()) && !/^\d{4}\s*-\s*\d{4}$/.test(i.str.trim()) && !/^semester/i.test(i.str.trim()),
  );
  const sameLineAsSynth = synth ? rest.filter((i) => Math.abs(i.y - synth.y) < 2.5) : [];
  const className = sameLineAsSynth.sort((a, b) => a.x - b.x)[0]?.str.trim() ?? '';
  const nameItem = rest.filter((i) => !sameLineAsSynth.includes(i)).sort((a, b) => b.y - a.y || a.x - b.x)[0];
  const studentName = nameItem?.str.trim().replace(/\s+/g, ' ') ?? '';
  if (!studentName) return null;

  // tabel: cijfers per regel, namen links van de kolom "uren"
  const body = clean.filter((i) => i.y < headerY - 2);
  const nameLimit = uren.c - 14;
  const names = body.filter((i) => center(i) < nameLimit && !NUM.test(i.str.trim()));
  const nums = body.filter((i) => NUM.test(i.str.trim()) && center(i) >= nameLimit);
  const rows = new Map<number, TextItem[]>();
  for (const n of nums) {
    const key = [...rows.keys()].find((y) => Math.abs(y - n.y) < 2.5) ?? n.y;
    rows.set(key, [...(rows.get(key) ?? []), n]);
  }
  // het einde van de tabel: alles onder de regel "algemeen totaal" negeren
  const totalName = names.find((i) => /^algemeen totaal/i.test(i.str.trim()));

  const subjects: ReportSubject[] = [];
  let total: ReportSubject | undefined;
  for (const [y, cells] of [...rows.entries()].sort((a, b) => b[0] - a[0])) {
    if (totalName && y < totalName.y - 6) continue;
    // naam: tekst links op dezelfde hoogte, of verdeeld over twee regels rond deze hoogte
    const nameParts = names.filter((i) => Math.abs(i.y - y) <= 9).sort((a, b) => b.y - a.y || a.x - b.x);
    const name = nameParts.map((i) => i.str.trim()).join(' ').replace(/\s+/g, ' ');
    if (!name) continue;
    const vals: Record<string, number> = {};
    for (const cell of cells) {
      const col = cols.reduce((best, c) => (Math.abs(c.c - center(cell)) < Math.abs(best.c - center(cell)) ? c : best), cols[0]);
      if (Math.abs(col.c - center(cell)) < 22) vals[col.key] = toNum(cell.str.trim());
    }
    const subj: ReportSubject = { name, hours: vals.uren, values: vals };
    delete subj.values.uren;
    if (/^algemeen totaal/i.test(name)) total = subj;
    else subjects.push(subj);
  }
  if (!subjects.length) return null;
  return { studentName, className, reportNo, subjects, total };
}

/** Haalt de tekst met posities uit een PDF (pdf.js wordt pas geladen wanneer nodig). */
export async function extractPdfPages(data: ArrayBuffer): Promise<TextItem[][]> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = '/assets/pdf.worker.js';
  const task = pdfjs.getDocument({ data: new Uint8Array(data), isEvalSupported: false });
  const doc = await task.promise;
  const pages: TextItem[][] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const tc = await (await doc.getPage(n)).getTextContent();
    pages.push(
      tc.items
        .filter((i): i is typeof i & { str: string; transform: number[]; width: number; height: number } => 'str' in i)
        .map((i) => ({ str: i.str, x: i.transform[4], y: i.transform[5], w: i.width, h: i.height })),
    );
  }
  try {
    await (task as unknown as { destroy?: () => Promise<void> }).destroy?.();
  } catch {
    /* opruimen mislukt: niet erg */
  }
  return pages;
}

export async function parseReportPdf(data: ArrayBuffer): Promise<ParsedStudentReport[]> {
  const pages = await extractPdfPages(data);
  return pages.map(parseReportPage).filter((r): r is ParsedStudentReport => !!r);
}

/* ---------------- welke periode gebruiken ---------------- */

export interface PeriodValues {
  dw: number | null;
  pw: number | null;
  tot: number | null;
  kg: number | null;
}

/** Het meest recente semester met cijfers: semester 2 zodra daar iets ingevuld is, anders semester 1. */
export function reportSemester(r: Pick<ImportedReport, 'subjects' | 'total'>): 1 | 2 {
  const all = [...r.subjects, ...(r.total ? [r.total] : [])];
  return all.some((s) => ['DW2', 'PW2', 'PW3', 'TOT2'].some((k) => s.values[k] !== undefined)) ? 2 : 1;
}

export function periodValues(s: ReportSubject, sem: 1 | 2): PeriodValues {
  const v = s.values;
  const n = (k: string) => (typeof v[k] === 'number' ? v[k] / 100 : null);
  if (sem === 1) return { dw: n('DW1'), pw: n('PW1'), tot: n('TOT1'), kg: n('KG1') };
  const pws = [n('PW2'), n('PW3')].filter((x): x is number => x !== null);
  return { dw: n('DW2'), pw: pws.length ? pws.reduce((a, b) => a + b, 0) / pws.length : null, tot: n('TOT2'), kg: n('KG2') };
}

/* ---------------- namen koppelen ---------------- */

export function nameKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[,.'’-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .sort()
    .join(' ');
}

/** "Victor Bervoets" (rapport) -> "Bervoets Victor" (zoals in Klasbeheer). */
export function lastFirst(name: string): string {
  const parts = name.trim().split(/\s+/);
  return parts.length > 1 ? `${parts.slice(1).join(' ')} ${parts[0]}` : name.trim();
}
