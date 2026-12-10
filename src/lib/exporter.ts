// Exporteert puntenboeken naar Excel, in een opmaak die de import opnieuw herkent.
import { activeStudents, classOf, evalsOf, isNum, partResult, sortClasses, sortStudents } from './calc.ts';
import { PART_LABEL, PART_SHORT, type AppData, type Gradebook, type Part } from './types.ts';
import { numToCol, writeXlsx, type OutCell, type OutSheet } from './xlsx.ts';

export function gradebookSheet(data: AppData, gb: Gradebook): OutSheet {
  const cls = classOf(data, gb);
  const students = sortStudents(activeStudents(cls));
  // dagelijks werk eerst, dan de proefwerken; elk onderdeel krijgt een eigen totaal
  const dw = evalsOf(gb, 'dw');
  const pw = evalsOf(gb, 'pw');
  const evs = [...dw, ...pw];
  const col = (i: number) => numToCol(3 + i); // eerste evaluatie in kolom C
  const ranges: { part: Part; from: string; to: string }[] = [];
  if (dw.length || !pw.length) ranges.push({ part: 'dw', from: col(0), to: col(Math.max(dw.length, 1) - 1) });
  if (pw.length) ranges.push({ part: 'pw', from: col(dw.length), to: col(dw.length + pw.length - 1) });

  const group: OutCell[] = [null, null, ...evs.map((_, i): OutCell => (i === 0 && dw.length ? { t: 's', v: PART_LABEL.dw, s: 1 } : i === dw.length && pw.length ? { t: 's', v: PART_LABEL.pw, s: 1 } : null))];
  const header: OutCell[] = [
    { t: 's', v: 'Nr.', s: 3 },
    { t: 's', v: 'Leerling', s: 3 },
    ...evs.map((e): OutCell => ({ t: 's', v: e.name, s: 3 })),
    ...ranges.map((r): OutCell => ({ t: 's', v: `Totaal ${PART_SHORT[r.part]} %`, s: 3 })),
  ];
  const maxRow: OutCell[] = [
    { t: 's', v: 'Totaal', s: 1 },
    { t: 's', v: cls?.titularis ? `Klastitularis(sen): ${cls.titularis}` : '', s: 1 },
    ...evs.map((e): OutCell => ({ t: 'n', v: e.max, s: 1 })),
  ];
  const rows: OutCell[][] = [group, header, maxRow];
  const MAXR = 3;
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
      ...ranges.map((rg): OutCell => {
        const range = `${rg.from}${r}:${rg.to}${r}`;
        const res = partResult(gb, st.id, rg.part);
        return {
          t: 'f',
          f: `IF(COUNT(${range})=0,"",SUM(${range})/SUMPRODUCT(--ISNUMBER(${range}),$${rg.from}$${MAXR}:$${rg.to}$${MAXR}))`,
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
    colWidths: [6, 32, ...evs.map((e) => Math.min(28, Math.max(10, e.name.length + 2))), ...ranges.map(() => 13)],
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
