// Aandachtspunten (synthetische gegevens, geen echte leerlingen).
import assert from 'node:assert/strict';
import { studentSignals, allSignals } from '../src/lib/signals.ts';
import { makeDemoData } from '../src/lib/demo.ts';
import type { Gradebook, SchoolClass } from '../src/lib/types.ts';

const t = '2026-09-01T00:00:00Z';
const cls: SchoolClass = { id: 'c', name: 'Test', createdAt: t, students: [{ id: 'a', name: 'Leerling A' }, { id: 'b', name: 'Leerling B' }] };
const ev = (id: string, term: 1 | 2, max = 10, part: 'dw' | 'pw' = 'dw') => ({ id, name: id, max, term, part, createdAt: t });
const gb: Gradebook = {
  id: 'g', classId: 'c', subject: 'Vak', createdAt: t,
  evaluations: [ev('e1', 1), ev('e2', 1), ev('e3', 1), ev('e4', 1), ev('e5', 2), ev('e6', 2), ev('e7', 2), ev('p2', 2, 50, 'pw'), ev('x1', 2), ev('x2', 2)],
  scores: {
    e1: { a: 9, b: 4 }, e2: { a: 9, b: 'A' }, e3: { a: 9, b: 3 }, e4: { a: 9, b: 2 },
    e5: { a: 6, b: 'Z' }, e6: { a: 6, b: 'A' }, e7: { a: 6, b: 8 }, p2: { a: 10, b: 40 }, x1: { b: 'A' },
  },
};
const sA = studentSignals(cls, cls.students[0], [gb], 2).map((s) => s.kind).sort();
assert.deepEqual(sA, ['daling', 'pw'], JSON.stringify(sA));
const sB1 = studentSignals(cls, cls.students[1], [gb], 1).map((s) => s.kind);
assert.deepEqual(sB1, ['reeks'], 'code breekt de reeks niet: 4, A, 3, 2 = drie onder 50%');
const sB2 = studentSignals(cls, cls.students[1], [gb], 2).map((s) => s.kind);
assert.deepEqual(sB2, ['afwezig'], JSON.stringify(sB2));

// rapport
cls.reports = { '1': { a: { subjects: [
  { name: 'wiskunde', values: { TOT1: 40 } }, { name: 'frans', values: { TOT1: 45 } }, { name: 'engels', values: { TOT1: 30 } },
  { name: 'nederlands', values: { TOT1: 52 } }, { name: 'aardrijkskunde', values: { TOT1: 51 } },
], total: { name: 'totaal', values: { TOT1: 48 } } } } };
const r = studentSignals(cls, cls.students[0], [gb], 1).map((s) => s.kind).sort();
assert.deepEqual(r, ['rapport-nipt', 'rapport-onv', 'rapport-tot'], JSON.stringify(r));

// werkt op de demo zonder fouten
const demo = makeDemoData();
for (const term of [1, 2, 3] as const) allSignals(demo, term);
console.log('Aandachtspunten: geslaagd.');
