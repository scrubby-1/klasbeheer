import { useEffect, useRef, useState } from 'react';
import { Pct, TermChip, useData, useTerm } from '../components/ui.tsx';
import { ClassTabs } from './SeatingPage.tsx';
import { activeStudents, partResult, sortStudents } from '../lib/calc.ts';
import { commentKey } from '../lib/comments.ts';
import { setCouncilNote } from '../lib/store.ts';
import { studentSignals } from '../lib/signals.ts';
import { periodValues, reportSemester } from '../lib/reportPdf.ts';
import type { Gradebook, ImportedReport, SchoolClass, Student, Term } from '../lib/types.ts';

/** Voorbereiding van de klassenraad: per leerling alles op één kaart, af te drukken met één leerling per blad. */
export function CouncilPage({ id }: { id: string }) {
  const data = useData();
  const term = useTerm();
  const cls = data.classes.find((c) => c.id === id);
  const [onlyFlagged, setOnlyFlagged] = useState(false);

  if (!cls) {
    return (
      <div className="page">
        <div className="empty">
          <h2>Deze klas bestaat niet meer</h2>
          <a className="btn" href="#/">Naar het overzicht</a>
        </div>
      </div>
    );
  }

  const gbs = data.gradebooks.filter((g) => g.classId === id).sort((a, b) => a.subject.localeCompare(b.subject, 'nl'));
  const rows = sortStudents(activeStudents(cls)).map((st) => ({ st, signals: studentSignals(cls, st, data.gradebooks, term) }));
  const flagged = rows.filter((r) => r.signals.length).length;
  const shown = onlyFlagged ? rows.filter((r) => r.signals.length) : rows;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="crumbs"><a href="#/">Overzicht</a></div>
          <h1>Klassenraad {cls.name} <TermChip /></h1>
        </div>
        <div className="actions no-print">
          <button className="btn" onClick={() => window.print()} disabled={!shown.length}>Afdrukken</button>
        </div>
      </div>
      <ClassTabs cls={cls} active="klassenraad" />

      <section className="panel no-print">
        <div className="panel-body" style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'center', justifyContent: 'space-between' }}>
          <span className="small">
            <strong>{flagged}</strong> van {rows.length} leerlingen met aandachtspunten in dit trimester.
            <span className="muted"> Notities worden bewaard bij je eigen gegevens en zijn enkel voor jou zichtbaar.</span>
          </span>
          <label className="check">
            <input type="checkbox" checked={onlyFlagged} onChange={(e) => setOnlyFlagged(e.target.checked)} /> Enkel leerlingen met aandachtspunten
          </label>
        </div>
      </section>

      <div className="print-title">Klassenraad {cls.name} · trimester {term}</div>

      {!shown.length ? (
        <div className="panel"><p className="panel-body muted">{rows.length ? 'Geen leerlingen met aandachtspunten.' : 'Deze klas heeft nog geen leerlingen.'}</p></div>
      ) : (
        <div className="council-list">
          {shown.map(({ st, signals }) => (
            <CouncilCard key={st.id} cls={cls} st={st} gbs={gbs} term={term} signals={signals} />
          ))}
        </div>
      )}
    </div>
  );
}

function storedComment(cls: SchoolClass, st: Student, term: Term, gbs: Gradebook[]) {
  const sources: [string, string][] = [['titularis', 'klassenleraar'], ['vakken', 'alle vakken'], ...gbs.map((g): [string, string] => [g.id, g.subject])];
  for (const [src, label] of sources) {
    const c = cls.reportComments?.[commentKey(term, src)]?.[st.id];
    if (c?.text) return { text: c.text, label };
  }
  return null;
}

function CouncilCard(props: { cls: SchoolClass; st: Student; gbs: Gradebook[]; term: Term; signals: ReturnType<typeof studentSignals> }) {
  const { cls, st, gbs, term, signals } = props;
  const report = cls.reports?.[String(term)]?.[st.id];
  const comment = storedComment(cls, st, term, gbs);
  return (
    <article className="panel council-card">
      <div className="panel-head">
        <h2>
          {st.nr != null && <span className="muted">{st.nr}. </span>}
          <a href={`#/leerling/${cls.id}/${st.id}`}>{st.name}</a>
        </h2>
        <span className="small">
          {signals.length ? <span className="tag bad">{signals.length} aandachtspunt{signals.length > 1 ? 'en' : ''}</span> : <span className="tag">geen aandachtspunten</span>}
        </span>
      </div>
      <div className="panel-body council-body">
        <div className="council-col">
          {gbs.length > 0 && (
            <table className="list compact">
              <thead>
                <tr><th>Jouw vak</th><th className="r">DW</th><th className="r">PW</th></tr>
              </thead>
              <tbody>
                {gbs.map((g) => (
                  <tr key={g.id}>
                    <td>{g.subject}</td>
                    <td className="r"><Pct value={partResult(g, st.id, 'dw', term).pct} /></td>
                    <td className="r"><Pct value={partResult(g, st.id, 'pw', term).pct} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {signals.length > 0 && (
            <ul className="signal-list">
              {signals.map((s, i) => (
                <li key={i} className={s.level}>{s.text}</li>
              ))}
            </ul>
          )}
          {comment && (
            <div>
              <div className="small muted">Rapportcommentaar ({comment.label})</div>
              <p className="council-comment">{comment.text}</p>
            </div>
          )}
        </div>
        <div className="council-col">
          {report ? <ReportTable report={report} /> : <p className="small muted">Geen rapport ingeladen voor dit trimester (zie tabblad Rapport).</p>}
          <NoteField classId={cls.id} term={term} studentId={st.id} value={cls.councilNotes?.[String(term)]?.[st.id] ?? ''} />
        </div>
      </div>
    </article>
  );
}

function ReportTable({ report }: { report: ImportedReport }) {
  const sem = reportSemester(report);
  const score = (v: ReturnType<typeof periodValues>) => v.tot ?? v.dw ?? v.pw;
  const tot = report.total ? score(periodValues(report.total, sem)) : null;
  return (
    <table className="list compact">
      <thead>
        <tr><th>Rapport</th><th className="r">%</th></tr>
      </thead>
      <tbody>
        {report.subjects.map((s) => {
          const p = score(periodValues(s, sem));
          return (
            <tr key={s.name} className={p != null && p < 0.5 ? 'row-bad' : undefined}>
              <td>{s.name}</td>
              <td className="r"><Pct value={p} /></td>
            </tr>
          );
        })}
        {tot != null && (
          <tr className="group-row">
            <td><strong>Algemeen totaal</strong></td>
            <td className="r"><Pct value={tot} /></td>
          </tr>
        )}
      </tbody>
    </table>
  );
}

function NoteField({ classId, term, studentId, value }: { classId: string; term: Term; studentId: string; value: string }) {
  const [text, setText] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const latest = useRef(value);
  useEffect(() => {
    if (value !== latest.current) {
      latest.current = value;
      setText(value);
    }
  }, [value]);
  const save = (t: string) => {
    clearTimeout(timer.current);
    if (t === latest.current) return;
    latest.current = t;
    setCouncilNote(classId, term, studentId, t);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <label className="council-note">
      <span className="small muted">Notities klassenraad</span>
      <textarea
        className="input no-print"
        rows={4}
        value={text}
        placeholder="Afspraken, advies, opvolging…"
        onChange={(e) => {
          const t = e.target.value;
          setText(t);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => save(t), 800);
        }}
        onBlur={(e) => save(e.target.value)}
      />
      <span className="print-only council-note-print">{text || ' '}</span>
    </label>
  );
}
