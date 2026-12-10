// Exporteert puntenboeken naar Excel, in een opmaak die de import opnieuw herkent.
import { activeStudents, classOf, evalsOf, isNum, sortClasses, sortStudents, studentResult } from './calc.ts';
import { PART_LABEL, PART_SHORT, type AppData, type Evaluation, type Gradebook, type Part, type Term } from './types.ts';
import { TERMS } from './terms.ts';
import { numToCol, writeXlsx, type OutCell, type OutSheet } from './xlsx.ts';

export function gradebookSheet(data: AppData, gb: Gradebook): OutSheet {
  const cls = classOf(data, gb);
  const students = sortStudents(activeStudents(cls));
  // per trimester: eerst dagelijks werk, dan proefwerken; elk blok krijgt een eigen totaal
  const blocks: { term: Term; part: Part; evs: Evaluation[]; from: number }[] = [];
  let n = 0;
  for (const term of TERMS)
    for (const part of ['dw', 'pw'] as Part[]) {
      const evs = evalsOf(gb, part, term);
      if (!evs.length) continue;
      blocks.push({ term, part, evs, from: n });
      n += evs.length;
    }
  const evs = blocks.flatMap((b) => b.evs);
  const col = (i: number) => numToCol(3 + i); // eerste evaluatie in kolom C
  const termRow: OutCell[] = [null, null];
  const partRow: OutCell[] = [null, null];
  blocks.forEach((b, bi) => {
    b.evs.forEach((_, i) => {
      termRow.push(i === 0 && (bi === 0 || blocks[bi - 1].term !== b.term) ? { t: 's', v: `Trimester ${b.term}`, s: 1 } : null);
      partRow.push(i === 0 ? { t: 's', v: PART_LABEL[b.part], s: 1 } : null);
    });
  });
  const header: OutCell[] = [
    { t: 's', v: 'Nr.', s: 3 },
    { t: 's', v: 'Leerling', s: 3 },
    ...evs.map((e): OutCell => ({ t: 's', v: e.name, s: 3 })),
    ...blocks.map((b): OutCell => ({ t: 's', v: `Totaal T${b.term} ${PART_SHORT[b.part]} %`, s: 3 })),
  ];
  const maxRow: OutCell[] = [
    { t: 's', v: 'Totaal', s: 1 },
    { t: 's', v: cls?.titularis ? `Klastitularis(sen): ${cls.titularis}` : '', s: 1 },
    ...evs.map((e): OutCell => ({ t: 'n', v: e.max, s: 1 })),
  ];
  const MAXR = 4;
  const rows: OutCell[][] = [termRow, partRow, header, maxRow];
  students.forEach((st, i) => {
    const r = i + MAXR + 1;
    const row: OutCell[] = [
      st.nr != null ? { t: 'n', v: st.nr } : null,
      { t: 's', v: st.name },
      ...evs.map((e): OutCell => {
        const s = gb.scores[e.id]?.[st.id];
        if (isNum(s)) return { t: 'n', v: s, s: 4 };
        if (typeof s === 'string' && s) return { t: 's', v: s };
        return null;
      }),
      ...blocks.map((b): OutCell => {
        const from = col(b.from);
        const to = col(b.from + b.evs.length - 1);
        const range = `${from}${r}:${to}${r}`;
        const res = studentResult(gb, st.id, b.evs);
        return {
          t: 'f',
          f: `IF(COUNT(${range})=0,"",SUM(${range})/SUMPRODUCT(--ISNUMBER(${range}),$${from}$${MAXR}:$${to}$${MAXR}))`,
          v: res.pct ?? '',
          s: 2,
        };
      }),
    ];
    rows.push(row);
  });
  rows.push([{ t: 's', v: `Aantal leerlingen: ${students.length}` }]);
  return {
    name: `${cls?.name ?? 'Klas'} ${gb.subject}`,
    rows,
    colWidths: [6, 32, ...evs.map((e) => Math.min(28, Math.max(10, e.name.length + 2))), ...blocks.map(() => 14)],
    freeze: { row: MAXR, col: 2 },
  };
}

export async function exportWorkbook(data: AppData, gradebookIds?: string[]): Promise<Uint8Array> {
  const order = sortClasses(data.classes).map((c) => c.id);
  const gbs = data.gradebooks
    .filter((g) => !gradebookIds || gradebookIds.includes(g.id))
    .sort((a, b) => order.indexOf(a.classId) - order.indexOf(b.classId) || a.subject.localeCompare(b.subject, 'nl'));
  return writeXlsx(gbs.map((g) => gradebookSheet(data, g)));
}
