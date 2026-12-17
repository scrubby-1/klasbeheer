// Test van de Excel-import. Gebruik:
//   node --experimental-strip-types tests/import.test.ts pad/naar/Puntenboek.xlsx
// Zonder bestand wordt een kleine voorbeeld-xlsx gemaakt en terug ingelezen.
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { applyImport, parseWorkbook } from '../src/lib/importer.ts';
import { exportWorkbook } from '../src/lib/exporter.ts';
import { emptyData } from '../src/lib/store.ts';
import { studentResult, fmtPct } from '../src/lib/calc.ts';
import { writeXlsx } from '../src/lib/xlsx.ts';

const file = process.argv[2];
let buf: Uint8Array;
if (file) {
  buf = readFileSync(file);
} else {
  buf = await writeXlsx([
    {
      name: 'b4X Labo',
      rows: [
        [{ t: 's', v: 'Klaslijst b4X' }, { t: 's', v: 'Leerling' }, { t: 's', v: 'Toets 1' }, { t: 's', v: 'Taak' }, { t: 's', v: 'Totaal' }],
        [{ t: 's', v: 'Totaal' }, null, { t: 'n', v: 20 }, { t: 'n', v: 10 }],
        [{ t: 's', v: '1' }, { t: 's', v: 'Peeters An' }, { t: 'n', v: 15 }, { t: 'n', v: 5 }, { t: 'f', f: 'SUM(C3:D3)/30' }],
        [{ t: 's', v: '2' }, { t: 's', v: 'Janssens Bo' }, null, { t: 'n', v: 8 }, { t: 'f', f: 'SUM(C4:D4)/30' }],
        [{ t: 's', v: 'Aantal leerlingen: 2' }],
      ],
    },
  ]);
}

const sheets = await parseWorkbook(buf);
for (const s of sheets) {
  console.log(`\n== ${s.sheetName} -> klas "${s.className}", vak "${s.subject}" (${s.students.length} lln, overgeslagen kolommen: ${s.skippedColumns.join(',') || '-'})`);
  for (const e of s.evaluations) console.log(`   ${e.col}: ${e.name} / ${e.max ?? '? (voorstel ' + e.suggestedMax + ')'}`);
  for (const w of s.warnings) console.log(`   ! ${w}`);
}

const data = emptyData();
const summary = applyImport(data, sheets, 'merge');
console.log('\nSamenvatting', summary);

for (const gb of data.gradebooks) {
  const cls = data.classes.find((c) => c.id === gb.classId)!;
  const line = cls.students.map((s) => `${s.name.split(' ')[0]} ${fmtPct(studentResult(gb, s.id).pct)}`).join(', ');
  console.log(`${cls.name} ${gb.subject}: ${line.slice(0, 160)}…`);
}

if (!file) {
  const gb = data.gradebooks[0];
  const [an, bo] = data.classes[0].students;
  assert.equal(studentResult(gb, an.id).pct, 20 / 30);
  assert.equal(studentResult(gb, bo.id).pct, 8 / 10, 'lege evaluatie telt niet mee');
}

// export -> import geeft dezelfde punten
const out = await exportWorkbook(data);
const again = emptyData();
applyImport(again, await parseWorkbook(out), 'merge');
assert.equal(again.gradebooks.length, data.gradebooks.length);
for (const gb of data.gradebooks) {
  const cls = data.classes.find((c) => c.id === gb.classId)!;
  const cls2 = again.classes.find((c) => c.name === cls.name)!;
  const gb2 = again.gradebooks.find((g) => g.classId === cls2.id && g.subject === gb.subject)!;
  assert.ok(gb2, `puntenboek ${cls.name} ${gb.subject} na export`);
  for (const st of cls.students) {
    const st2 = cls2.students.find((s) => s.name === st.name)!;
    const a = studentResult(gb, st.id).pct;
    const b = studentResult(gb2, st2.id).pct;
    assert.ok(a === b || (a !== null && b !== null && Math.abs(a - b) < 1e-9), `${st.name}: ${a} vs ${b}`);
  }
}
console.log('\nAlle controles geslaagd.');

// Dagelijks werk en proefwerken: apart berekend, en export -> import behoudt het onderdeel
{
  const { evalsOf, partResult } = await import('../src/lib/calc.ts');
  const d = emptyData();
  const c = { id: 'c1', name: 'b4T', students: [{ id: 's1', name: 'Test An', nr: 1 }, { id: 's2', name: 'Test Bo', nr: 2 }], createdAt: '' };
  d.classes.push(c);
  d.gradebooks.push({
    id: 'g1', classId: 'c1', subject: 'Excel', createdAt: '',
    evaluations: [
      { id: 'e1', name: 'Toets 1', max: 20, createdAt: '' },
      { id: 'e2', name: 'Proefwerk kerst', max: 50, part: 'pw', createdAt: '' },
      { id: 'e3', name: 'Taak', max: 10, createdAt: '' },
    ],
    scores: { e1: { s1: 10, s2: 'A' }, e2: { s1: 45, s2: 20 }, e3: { s1: 5, s2: 8 } },
  });
  const g = d.gradebooks[0];
  assert.equal(partResult(g, 's1', 'dw').pct, 15 / 30, 'dagelijks werk zonder proefwerk');
  assert.equal(partResult(g, 's1', 'pw').pct, 45 / 50);
  assert.equal(studentResult(g, 's2').pct, 8 / 10, 'standaard = dagelijks werk');
  const back = emptyData();
  const sheets = await parseWorkbook(await exportWorkbook(d));
  assert.deepEqual(sheets[0].evaluations.map((e) => e.part), ['dw', 'dw', 'pw'], 'onderdeel herkend na export');
  applyImport(back, sheets, 'merge');
  const g2 = back.gradebooks[0];
  const s1 = back.classes[0].students.find((s) => s.name === 'Test An')!;
  assert.equal(evalsOf(g2, 'pw').length, 1);
  assert.equal(partResult(g2, s1.id, 'dw').pct, 15 / 30);
  assert.equal(partResult(g2, s1.id, 'pw').pct, 45 / 50);
  console.log('Dagelijks werk / proefwerken: geslaagd.');
}

// Trimesters: elk trimester apart berekend; export -> import behoudt het trimester
{
  const { partResult, evalsOf } = await import('../src/lib/calc.ts');
  const { termOf, setSelectedTerm } = await import('../src/lib/terms.ts');
  const d = emptyData();
  d.classes.push({ id: 'c1', name: 'b4T', students: [{ id: 's1', name: 'Test An', nr: 1 }], createdAt: '' });
  d.gradebooks.push({
    id: 'g1', classId: 'c1', subject: 'Excel', createdAt: '',
    evaluations: [
      { id: 'a', name: 'Toets sept', max: 10, date: '2026-09-20', createdAt: '' },
      { id: 'b', name: 'Toets jan', max: 10, date: '2027-01-15', createdAt: '' },
      { id: 'c', name: 'Proefwerk kerst', max: 50, date: '2026-12-15', part: 'pw', createdAt: '' },
      { id: 'e', name: 'Toets mei', max: 20, date: '2027-05-10', createdAt: '' },
      { id: 'f', name: 'Toets jan', max: 10, date: '2026-12-01', term: 3, createdAt: '' },
    ],
    scores: { a: { s1: 5 }, b: { s1: 10 }, c: { s1: 40 }, e: { s1: 10 }, f: { s1: 2 } },
  });
  const g = d.gradebooks[0];
  assert.deepEqual(g.evaluations.map((e) => termOf(e)), [1, 2, 1, 3, 3], 'trimester volgens datum of vast');
  assert.equal(partResult(g, 's1', 'dw', 1).pct, 0.5);
  assert.equal(partResult(g, 's1', 'pw', 1).pct, 0.8);
  assert.equal(partResult(g, 's1', 'dw', 2).pct, 1);
  assert.equal(partResult(g, 's1', 'dw', 3).pct, 12 / 30);
  const sheets = await parseWorkbook(await exportWorkbook(d));
  assert.deepEqual(sheets[0].evaluations.map((e) => `${e.term}${e.part}`), ['1dw', '1pw', '2dw', '3dw', '3dw']);
  const back = emptyData();
  applyImport(back, sheets, 'merge');
  const g2 = back.gradebooks[0];
  const s1 = back.classes[0].students[0].id;
  assert.equal(g2.evaluations.length, 5, '"Toets jan" in T2 en T3 blijven apart');
  for (const t of [1, 2, 3] as const) for (const p of ['dw', 'pw'] as const)
    assert.equal(partResult(g2, s1, p, t).pct, partResult(g, 's1', p, t).pct, `T${t} ${p}`);
  setSelectedTerm(2);
  assert.equal(evalsOf(g, 'dw').length, 1, 'standaard het gekozen trimester');
  setSelectedTerm(1);
  console.log('Trimesters: geslaagd.');
}

// Rapportcommentaar: houdt rekening met dagelijks werk, proefwerken en titularis
{
  const { generateComment } = await import('../src/lib/comments.ts');
  const st = { id: 's1', name: 'Peeters An', nr: 1 };
  const g = {
    id: 'g1', classId: 'c', subject: 'Excel', createdAt: '',
    evaluations: [
      { id: 'a', name: 'Toets 1', max: 20, date: '2026-10-01', createdAt: '' },
      { id: 'b', name: 'Proefwerk', max: 50, date: '2026-12-10', part: 'pw' as const, createdAt: '' },
    ],
    scores: { a: { s1: 17 }, b: { s1: 20 } },
  };
  const vak = generateComment({ student: st, term: 1, gradebooks: [g], source: 'g1' });
  assert.ok(/\bAn\b/.test(vak), 'voornaam gebruikt: ' + vak);
  assert.ok(/proefwerk/i.test(vak) && vak.includes('40%'), 'proefwerk onvoldoende vermeld: ' + vak);
  const tit = generateComment({ student: st, term: 1, gradebooks: [g], source: 'titularis' });
  assert.ok(tit.length > vak.length, 'titularis is uitgebreider');
  assert.ok(/kerstvakantie/.test(tit));
  assert.equal(generateComment({ student: st, term: 1, gradebooks: [g], source: 'g1' }), vak, 'zelfde invoer, zelfde tekst');
  console.log('Rapportcommentaar: geslaagd.');
}

// Commentaar over alle vakken samen vermeldt elk vak
{
  const { generateComment } = await import('../src/lib/comments.ts');
  const st = { id: 's1', name: 'Peeters An', nr: 1 };
  const mk = (id: string, subject: string, score: number) => ({
    id, classId: 'c', subject, createdAt: '',
    evaluations: [{ id: id + 'e', name: 'Toets', max: 20, date: '2026-10-01', createdAt: '' }],
    scores: { [id + 'e']: { s1: score } },
  });
  const txt = generateComment({ student: st, term: 1, gradebooks: [mk('g1', 'Excel', 18), mk('g2', 'Bedrijfseconomie', 9)], source: 'vakken' });
  assert.ok(txt.includes('Excel') && txt.includes('Bedrijfseconomie'), txt);
  console.log('Commentaar alle vakken: geslaagd.');
}

// Rapport-PDF: kolommen op positie, naam over twee regels, lege vakjes; commentaar klassenleraar uit het rapport
{
  const { parseReportPage, lastFirst, nameKey } = await import('../src/lib/reportPdf.ts');
  const { generateComment } = await import('../src/lib/comments.ts');
  const t = (str: string, x: number, y: number, w = 11) => ({ str, x, y, w, h: 9 });
  const head = [
    t('4X', 40, 763, 20), t('2026 - 2027', 105, 735, 69), t('Test Leerling', 40, 792, 80), t('Syntheserapport 1', 204, 763, 103), t('Schooljaar:', 40, 735, 63),
    t('Vakken', 37, 673, 37), t('uren', 208, 673, 23), t('DW 1', 246, 673, 27), t('PW 1', 283, 673, 26), t('TOT', 323, 673, 20), t('KG', 363, 673, 14),
    t('DW 2', 394, 673, 27), t('PW 2', 431, 673, 26), t('PW 3', 468, 673, 26), t('TOT', 508, 673, 20), t('KG', 548, 673, 14),
  ];
  const row = (name: string, y: number, h: string, vals: [number, string][]) => [t(name, 37, y, 80), t(h, 217, y, 6), ...vals.map(([x, v]) => t(v, x, y))];
  const items = [
    ...head,
    ...row('wiskunde', 650, '3', [[254, '45'], [290, '40'], [327, '42'], [364, '60']]),
    ...row('Nederlands', 624, '4', [[290, '56'], [327, '56'], [364, '55']]),
    ...row('lichamelijke opvoeding', 598, '2', [[254, '85'], [327, '85'], [364, '77']]),
    t('bedrijfseconomie', 37, 570, 77),
    t('boekhouding en financieel', 45, 549, 118), t('beheer', 45, 538, 31), t('5', 217, 543, 6), t('80', 254, 543), t('70', 290, 543), t('74', 327, 543), t('71', 364, 543),
    t('algemeen totaal', 37, 500, 73), t('70', 254, 500), t('55', 290, 500), t('62', 327, 500), t('65', 364, 500),
  ];
  const r = parseReportPage(items)!;
  assert.equal(r.studentName, 'Test Leerling');
  assert.equal(r.className, '4X');
  assert.deepEqual(r.subjects.map((s) => s.name), ['wiskunde', 'Nederlands', 'lichamelijke opvoeding', 'boekhouding en financieel beheer']);
  assert.deepEqual(r.subjects[1].values, { PW1: 56, TOT1: 56, KG1: 55 }, 'leeg DW-vakje: cijfer in de juiste kolom');
  assert.equal(r.subjects[3].hours, 5);
  assert.deepEqual(r.total!.values, { DW1: 70, PW1: 55, TOT1: 62, KG1: 65 });
  assert.equal(parseReportPage([t('Feedback vakleerkrachten', 37, 700, 100)]), null);
  assert.equal(nameKey('Test Lééner'), nameKey('Leener Test'));
  assert.equal(lastFirst('Mats Van Gompel'), 'Van Gompel Mats');
  const txt = generateComment({ student: { id: 's', name: 'Leerling Test' }, term: 1, gradebooks: [], source: 'titularis', report: r });
  assert.ok(/één onvoldoende: wiskunde \(42%\)/.test(txt), txt);
  assert.ok(/proefwerken \(55%\)/.test(txt), txt);
  console.log('Rapport-PDF: geslaagd.');
}
