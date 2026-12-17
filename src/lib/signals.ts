import type { AppData, Gradebook, SchoolClass, Student, Term } from './types.ts';
import { activeStudents, evalsInTerm, evalsOf, getScore, isNum, partResult } from './calc.ts';
import { periodValues, reportSemester } from './reportPdf.ts';

/**
 * Aandachtspunten per leerling, voor één trimester. Alles wordt lokaal in de browser berekend
 * uit je eigen gegevens; er gaat niets naar buiten.
 */
export interface Signal {
  kind: 'reeks' | 'daling' | 'pw' | 'afwezig' | 'rapport-onv' | 'rapport-tot' | 'rapport-nipt';
  level: 'bad' | 'warn';
  text: string;
  gbId?: string;
}

const pts = (x: number) => Math.round(x * 100);

function streakBelow50(gb: Gradebook, studentId: string, term: Term): number {
  let run = 0;
  let best = 0;
  for (const e of evalsOf(gb, 'dw', term)) {
    const s = getScore(gb, e.id, studentId);
    if (!isNum(s) || !(e.max > 0)) continue; // leeg of code: telt niet mee en breekt de reeks niet
    if (s / e.max < 0.5) best = Math.max(best, ++run);
    else run = 0;
  }
  return best;
}

export function studentSignals(cls: SchoolClass, student: Student, gradebooks: Gradebook[], term: Term): Signal[] {
  const out: Signal[] = [];
  const gbs = gradebooks.filter((g) => g.classId === cls.id);
  const multi = gbs.length > 1;
  let absent = 0;
  for (const gb of gbs) {
    const label = multi ? `${gb.subject}: ` : '';
    const streak = streakBelow50(gb, student.id, term);
    if (streak >= 3) out.push({ kind: 'reeks', level: 'bad', gbId: gb.id, text: `${label}${streak} evaluaties na elkaar onder 50%` });

    const dw = partResult(gb, student.id, 'dw', term).pct;
    if (term > 1 && dw != null) {
      const prev = partResult(gb, student.id, 'dw', (term - 1) as Term).pct;
      if (prev != null && prev - dw >= 0.1) out.push({ kind: 'daling', level: 'warn', gbId: gb.id, text: `${label}dagelijks werk ${pts(prev - dw)} punten lager dan vorig trimester` });
    }
    const pw = partResult(gb, student.id, 'pw', term).pct;
    if (dw != null && pw != null && dw - pw >= 0.15) out.push({ kind: 'pw', level: 'warn', gbId: gb.id, text: `${label}proefwerken ${pts(dw - pw)} punten lager dan dagelijks werk` });

    for (const e of evalsInTerm(gb, term)) {
      const s = getScore(gb, e.id, student.id);
      if (typeof s === 'string' && s.trim()) absent++;
    }
  }
  if (absent >= 3) out.push({ kind: 'afwezig', level: 'warn', text: `${absent} evaluaties gemist (code)` });

  const rep = cls.reports?.[String(term)]?.[student.id];
  if (rep) {
    const sem = reportSemester(rep);
    const vals = rep.subjects.map((s) => ({ s, v: periodValues(s, sem) }));
    const score = (v: ReturnType<typeof periodValues>) => v.tot ?? v.dw ?? v.pw;
    const onv = vals.filter((x) => (score(x.v) ?? 1) < 0.5);
    const nipt = vals.filter((x) => {
      const p = score(x.v);
      return p != null && p >= 0.5 && p < 0.55;
    });
    if (onv.length >= 3) out.push({ kind: 'rapport-onv', level: 'bad', text: `rapport: ${onv.length} onvoldoendes (${onv.map((x) => x.s.name).join(', ')})` });
    const tot = rep.total ? score(periodValues(rep.total, sem)) : null;
    if (tot != null && tot < 0.5) out.push({ kind: 'rapport-tot', level: 'bad', text: `rapport: totaal ${pts(tot)}%` });
    if (nipt.length >= 2) out.push({ kind: 'rapport-nipt', level: 'warn', text: `rapport: ${nipt.length} vakken nipt voldoende (${nipt.map((x) => x.s.name).join(', ')})` });
  }
  return out.sort((a, b) => (a.level === b.level ? 0 : a.level === 'bad' ? -1 : 1));
}

export interface StudentSignals {
  cls: SchoolClass;
  student: Student;
  signals: Signal[];
}

export function allSignals(data: AppData, term: Term): StudentSignals[] {
  const out: StudentSignals[] = [];
  for (const cls of data.classes) {
    for (const st of activeStudents(cls)) {
      const signals = studentSignals(cls, st, data.gradebooks, term);
      if (signals.length) out.push({ cls, student: st, signals });
    }
  }
  const weight = (x: StudentSignals) => x.signals.reduce((n, s) => n + (s.level === 'bad' ? 3 : 1), 0);
  return out.sort((a, b) => weight(b) - weight(a) || a.student.name.localeCompare(b.student.name, 'nl'));
}
