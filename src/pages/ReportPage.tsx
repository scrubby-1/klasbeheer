import { useEffect, useRef, useState } from 'react';
import { Dialog, Pct, TermChip, toast, useData, useTerm } from '../components/ui.tsx';
import { ClassTabs } from './SeatingPage.tsx';
import { activeStudents, evalsOf, partResult, sortStudents } from '../lib/calc.ts';
import { commentKey, generateComment } from '../lib/comments.ts';
import { addStudents, getData, setImportedReports, setReportComments, setTitularisClass } from '../lib/store.ts';
import type { Gradebook, ImportedReport, SchoolClass, Student, Term } from '../lib/types.ts';
import { lastFirst, nameKey, parseReportPdf, periodValues, reportSemester, type ParsedStudentReport } from '../lib/reportPdf.ts';

const TITULARIS = 'titularis';
const ALL = 'vakken';

function list2(items: string[]) {
  return items.length <= 1 ? items.join('') : `${items.slice(0, -1).join(', ')} en ${items[items.length - 1]}`;
}

async function copy(text: string, msg: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast(msg);
    return;
  } catch {
    /* oudere browser of geen toestemming: via een verborgen tekstvak */
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  const ok = document.execCommand('copy');
  ta.remove();
  toast(ok ? msg : 'Kopiëren lukte niet; selecteer de tekst en kopieer met Ctrl+C.');
}

export function ReportPage({ id }: { id: string }) {
  const data = useData();
  const term = useTerm();
  const cls = data.classes.find((c) => c.id === id);
  const isTit = data.settings?.titularisClassId === id;
  const otherTit = data.classes.find((c) => c.id === data.settings?.titularisClassId && c.id !== id);
  const gbs = data.gradebooks.filter((g) => g.classId === id).sort((a, b) => a.subject.localeCompare(b.subject, 'nl'));
  const defaultSource = () => (isTit ? TITULARIS : gbs.length > 1 ? ALL : gbs[0]?.id ?? '');
  const [source, setSource] = useState<string>(defaultSource);
  const [variants, setVariants] = useState<Record<string, number>>({});

  useEffect(() => {
    // geldige bron houden als de klas of de titularis-keuze verandert
    const valid = source === TITULARIS ? isTit : source === ALL ? gbs.length > 1 : gbs.some((g) => g.id === source);
    if (!valid) setSource(defaultSource());
  }, [isTit, gbs.map((g) => g.id).join(), source]);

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

  const students = sortStudents(activeStudents(cls));
  const key = commentKey(term, source);
  const stored = cls.reportComments?.[key] ?? {};
  const reports = cls.reports?.[String(term)] ?? {};
  const gen = (st: Student, variant = variants[st.id] ?? 0) =>
    generateComment({ student: st, term, gradebooks: gbs, source, variant, report: source === TITULARIS ? reports[st.id] : undefined });
  const filled = students.filter((s) => stored[s.id]?.text).length;
  const sourceLabel = source === TITULARIS ? 'klassenleraar' : source === ALL ? 'alle vakken samen' : gbs.find((g) => g.id === source)?.subject ?? '';

  const generateAll = () => {
    const todo = students.filter((s) => !stored[s.id]?.edited);
    const kept = students.length - todo.length;
    setReportComments(cls.id, key, todo.map((s) => ({ studentId: s.id, text: gen(s), edited: false })));
    toast(`${todo.length} commentaren opgesteld${kept ? `; ${kept} zelf aangepaste bleven behouden` : ''}`);
  };

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <div className="crumbs"><a href="#/">Overzicht</a></div>
          <h1>Rapport {cls.name} <TermChip /></h1>
        </div>
      </div>
      <ClassTabs cls={cls} active="rapport" />

      <section className="panel">
        <div className="panel-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <label className="check">
            <input
              type="checkbox"
              checked={isTit}
              onChange={(e) => {
                setTitularisClass(e.target.checked ? cls.id : null);
                if (e.target.checked) setSource(TITULARIS);
              }}
            />
            Ik ben klastitularis van {cls.name}
            {otherTit && !isTit && <span className="small muted">(nu ingesteld: {otherTit.name})</span>}
          </label>
          {gbs.length === 0 ? (
            <p className="muted">Deze klas heeft nog geen vakken met punten.</p>
          ) : (
            <>
              <div className="filters">
                <span className="small muted">Commentaar voor</span>
                <div className="seg" role="radiogroup" aria-label="Commentaar voor">
                  {isTit && (
                    <button role="radio" aria-checked={source === TITULARIS} className={source === TITULARIS ? 'on' : ''} onClick={() => setSource(TITULARIS)}>
                      Klassenleraar
                    </button>
                  )}
                  {gbs.length > 1 && (
                    <button role="radio" aria-checked={source === ALL} className={source === ALL ? 'on' : ''} onClick={() => setSource(ALL)}>
                      Alle vakken samen
                    </button>
                  )}
                  {gbs.map((g) => (
                    <button key={g.id} role="radio" aria-checked={source === g.id} className={source === g.id ? 'on' : ''} onClick={() => setSource(g.id)}>
                      {g.subject}
                    </button>
                  ))}
                </div>
              </div>
              <p className="small muted" style={{ maxWidth: '80ch' }}>
                {source === TITULARIS
                  ? Object.keys(reports).length
                    ? `Uitgebreidere commentaar als klassenleraar, op basis van het ingeladen rapport met alle vakken: onvoldoendes, nipte en sterke vakken, proefwerken tegenover dagelijks werk en het klasgemiddelde. Voor leerlingen zonder ingeladen rapport worden je eigen vakken in Klasbeheer gebruikt.`
                    : `Uitgebreidere commentaar als klassenleraar, op basis van ${gbs.length === 1 ? 'het vak' : `de ${gbs.length} vakken`} van ${cls.name} in Klasbeheer. Laad het rapport uit Smartschool in om alle vakken mee te nemen.`
                  : source === ALL
                    ? `Eén commentaar over ${list2(gbs.map((g) => g.subject))} samen, op basis van het dagelijks werk, de proefwerken, de evolutie tegenover het vorige trimester en afwezigheden.`
                    : `Korte commentaar over alleen dit vak, op basis van het dagelijks werk, de proefwerken, de evolutie tegenover het vorige trimester en afwezigheden.`}{' '}
                De tekst wordt in je browser opgesteld; er gaan geen gegevens naar een externe dienst. Lees en pas elke tekst na voor je hem gebruikt.
              </p>
              {source === TITULARIS && <ReportImport cls={cls} term={term} students={students} count={Object.keys(reports).length} />}
              <div className="actions">
                <button className="btn primary" onClick={generateAll}>Genereer voor iedereen</button>
                <button
                  className="btn"
                  disabled={!filled}
                  onClick={() =>
                    copy(
                      students.filter((s) => stored[s.id]?.text).map((s) => `${s.name}\n${stored[s.id].text}`).join('\n\n'),
                      `${filled} commentaren gekopieerd`,
                    )
                  }
                >
                  Kopieer alles
                </button>
                <span className="small muted">{filled} van {students.length} ingevuld · trimester {term} · {sourceLabel}</span>
              </div>
            </>
          )}
        </div>
      </section>

      {gbs.length > 0 && source && (
        <div className="report-list">
          {students.map((st) => (
            <ReportCard
              key={`${st.id}|${key}`}
              cls={cls}
              st={st}
              term={term}
              gbs={source === TITULARIS || source === ALL ? gbs : gbs.filter((g) => g.id === source)}
              report={source === TITULARIS ? reports[st.id] : undefined}
              stored={stored[st.id]?.text ?? ''}
              edited={!!stored[st.id]?.edited}
              onGenerate={() => {
                const v = stored[st.id]?.text ? (variants[st.id] ?? 0) + 1 : variants[st.id] ?? 0;
                setVariants((m) => ({ ...m, [st.id]: v }));
                setReportComments(cls.id, key, [{ studentId: st.id, text: gen(st, v), edited: false }]);
              }}
              onSave={(text) => setReportComments(cls.id, key, [{ studentId: st.id, text, edited: true }])}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function ReportCard(props: {
  cls: SchoolClass;
  st: Student;
  term: Term;
  gbs: Gradebook[];
  report?: ImportedReport;
  stored: string;
  edited: boolean;
  onGenerate: () => void;
  onSave: (text: string) => void;
}) {
  const { st, term, gbs } = props;
  const [text, setText] = useState(props.stored);
  const [focused, setFocused] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!focused) setText(props.stored);
  }, [props.stored, focused]);
  useEffect(() => {
    const el = ref.current;
    if (el) {
      el.style.height = 'auto';
      el.style.height = `${Math.max(64, el.scrollHeight + 2)}px`;
    }
  }, [text]);

  return (
    <article className="report-card">
      <header className="report-card-head">
        <a href={`#/leerling/${props.cls.id}/${st.id}`} className="report-name">
          <span className="nr">{st.nr ?? ''}</span> {st.name}
        </a>
        <span className="report-chips">
          {props.report && <ReportSummary report={props.report} />}
          {!props.report && gbs.map((g) => (
            <span key={g.id} className="report-chip">
              {gbs.length > 1 && <span className="muted">{g.subject} </span>}
              <span className="faint">DW</span> <Pct value={partResult(g, st.id, 'dw', term).pct} />
              {evalsOf(g, 'pw', term).length > 0 && (
                <>
                  {' '}
                  <span className="faint">PW</span> <Pct value={partResult(g, st.id, 'pw', term).pct} />
                </>
              )}
            </span>
          ))}
        </span>
      </header>
      <textarea
        ref={ref}
        className="input report-text"
        value={text}
        placeholder="Nog geen commentaar. Klik op Genereer of schrijf zelf."
        aria-label={`Rapportcommentaar ${st.name}`}
        onChange={(e) => setText(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => {
          setFocused(false);
          if (text !== props.stored) props.onSave(text);
        }}
      />
      <footer className="report-card-foot">
        <button className="btn small" onClick={props.onGenerate}>{props.stored ? 'Andere formulering' : 'Genereer'}</button>
        <button className="btn small ghost" disabled={!text} onClick={() => copy(text, `Commentaar van ${st.name} gekopieerd`)}>Kopieer</button>
        {props.edited && <span className="tag">zelf aangepast</span>}
        <span className="small faint" style={{ marginLeft: 'auto' }}>{text.length} tekens</span>
      </footer>
    </article>
  );
}

/* ---------------- rapport uit Smartschool (PDF) ---------------- */

function ReportSummary({ report }: { report: ImportedReport }) {
  const sem = reportSemester(report);
  const t = report.total ? periodValues(report.total, sem) : null;
  const onv = report.subjects
    .map((s) => ({ s, v: periodValues(s, sem) }))
    .filter((x) => (x.v.tot ?? x.v.dw ?? x.v.pw ?? 1) < 0.5);
  return (
    <>
      <span className="report-chip">
        <span className="muted">Rapport </span>
        {t?.tot != null && <>totaal <Pct value={t.tot} /> </>}
        {t?.dw != null && <><span className="faint">DW</span> <Pct value={t.dw} /> </>}
        {t?.pw != null && <><span className="faint">PW</span> <Pct value={t.pw} /></>}
      </span>
      <span className="report-chip" title={onv.map((x) => x.s.name).join(', ')}>
        {onv.length ? <span className="tag bad">{onv.length} onvoldoende{onv.length > 1 ? 's' : ''}</span> : <span className="tag">geen tekorten</span>}
      </span>
    </>
  );
}

interface Match {
  parsed: ParsedStudentReport;
  student?: Student;
  add: boolean;
}

function ReportImport({ cls, term, students, count }: { cls: SchoolClass; term: Term; students: Student[]; count: number }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [matches, setMatches] = useState<Match[] | null>(null);
  const [fileName, setFileName] = useState('');

  const read = async (f?: File) => {
    if (!f) return;
    setBusy(true);
    try {
      const parsed = await parseReportPdf(await f.arrayBuffer());
      if (!parsed.length) {
        toast('In deze PDF werden geen rapporten met een puntentabel gevonden.');
        return;
      }
      const byKey = new Map(cls.students.filter((s) => !s.archived).map((s) => [nameKey(s.name), s]));
      setMatches(parsed.map((p) => ({ parsed: p, student: byKey.get(nameKey(p.studentName)), add: false })));
      setFileName(f.name);
    } catch (e) {
      toast(`De PDF kon niet gelezen worden: ${e instanceof Error ? e.message : e}`);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  const save = () => {
    if (!matches) return;
    const toAdd = matches.filter((m) => !m.student && m.add);
    if (toAdd.length) addStudents(cls.id, toAdd.map((m) => lastFirst(m.parsed.studentName)));
    const fresh = getData().classes.find((c) => c.id === cls.id)!;
    const byKey = new Map(fresh.students.filter((s) => !s.archived).map((s) => [nameKey(s.name), s]));
    const out: Record<string, ImportedReport> = {};
    const now = new Date().toISOString();
    for (const m of matches) {
      const st = m.student ?? (m.add ? byKey.get(nameKey(m.parsed.studentName)) : undefined);
      if (!st) continue;
      const { studentName: _n, className: _c, ...rep } = m.parsed;
      out[st.id] = { ...rep, source: fileName, importedAt: now };
    }
    setImportedReports(cls.id, term, out);
    toast(`Rapporten van ${Object.keys(out).length} leerlingen ingeladen voor trimester ${term}`);
    setMatches(null);
  };

  const matched = matches?.filter((m) => m.student) ?? [];
  const unmatched = matches?.filter((m) => !m.student) ?? [];
  const missing = matches ? students.filter((s) => !matched.some((m) => m.student?.id === s.id)) : [];

  return (
    <div className="report-import">
      <div>
        <strong>Rapporten uit Smartschool</strong>
        <div className="small muted">
          {count ? `${count} van ${students.length} leerlingen hebben een ingeladen rapport voor trimester ${term}.` : `Nog geen rapport ingeladen voor trimester ${term}.`}{' '}
          De PDF wordt enkel in je browser gelezen; enkel de cijfers per vak worden bewaard.
        </div>
      </div>
      <div className="actions">
        <button className="btn" disabled={busy} onClick={() => input.current?.click()}>
          {busy ? 'PDF lezen…' : count ? 'Ander rapport inladen' : 'Rapport-PDF inladen'}
        </button>
        {count > 0 && (
          <button className="btn ghost danger" onClick={() => setImportedReports(cls.id, term, null)}>Ingeladen rapporten wissen</button>
        )}
        <input ref={input} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => read(e.target.files?.[0])} />
      </div>

      {matches && (
        <Dialog
          wide
          title="Rapporten controleren"
          onClose={() => setMatches(null)}
          footer={
            <>
              <button className="btn ghost" onClick={() => setMatches(null)}>Annuleren</button>
              <button className="btn primary" onClick={save}>Inladen voor trimester {term}</button>
            </>
          }
        >
          <p className="muted">
            {fileName}: {matches.length} rapporten gevonden. {matched.length} gekoppeld aan een leerling van {cls.name}.
          </p>
          {unmatched.length > 0 && (
            <div className="note warn">
              <strong>Niet gevonden in {cls.name}:</strong>
              {unmatched.map((m) => (
                <label key={m.parsed.studentName} className="check" style={{ display: 'flex', marginTop: 6 }}>
                  <input
                    type="checkbox"
                    checked={m.add}
                    onChange={(e) => setMatches((ms) => ms!.map((x) => (x === m ? { ...x, add: e.target.checked } : x)))}
                  />
                  {m.parsed.studentName} <span className="small muted">toevoegen aan de klas als &lsquo;{lastFirst(m.parsed.studentName)}&rsquo;</span>
                </label>
              ))}
            </div>
          )}
          {missing.length > 0 && (
            <p className="small muted">Geen rapport gevonden voor: {missing.map((s) => s.name).join(', ')}.</p>
          )}
          <div className="table-wrap">
            <table className="list preview-table">
              <thead>
                <tr>
                  <th>Leerling</th>
                  <th className="r">Vakken</th>
                  <th className="r">DW</th>
                  <th className="r">PW</th>
                  <th className="r">Totaal</th>
                  <th>Onvoldoendes</th>
                </tr>
              </thead>
              <tbody>
                {matches.map((m) => {
                  const sem = reportSemester(m.parsed);
                  const t = m.parsed.total ? periodValues(m.parsed.total, sem) : null;
                  const onv = m.parsed.subjects.filter((s) => {
                    const v = periodValues(s, sem);
                    return (v.tot ?? v.dw ?? v.pw ?? 1) < 0.5;
                  });
                  return (
                    <tr key={m.parsed.studentName} style={!m.student && !m.add ? { opacity: 0.5 } : undefined}>
                      <td>{m.student?.name ?? m.parsed.studentName}</td>
                      <td className="r num">{m.parsed.subjects.length}</td>
                      <td className="r"><Pct value={t?.dw ?? null} /></td>
                      <td className="r"><Pct value={t?.pw ?? null} /></td>
                      <td className="r"><Pct value={t?.tot ?? null} /></td>
                      <td className="small">{onv.map((s) => s.name).join(', ') || <span className="faint">–</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Dialog>
      )}
    </div>
  );
}
