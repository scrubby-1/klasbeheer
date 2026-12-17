import { useEffect, useRef, useState } from 'react';
import { Pct, TermChip, toast, useData, useTerm } from '../components/ui.tsx';
import { ClassTabs } from './SeatingPage.tsx';
import { activeStudents, evalsOf, partResult, sortStudents } from '../lib/calc.ts';
import { commentKey, generateComment } from '../lib/comments.ts';
import { setReportComments, setTitularisClass } from '../lib/store.ts';
import type { Gradebook, SchoolClass, Student, Term } from '../lib/types.ts';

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
  const gen = (st: Student, variant = variants[st.id] ?? 0) => generateComment({ student: st, term, gradebooks: gbs, source, variant });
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
                  ? `Uitgebreidere commentaar als klassenleraar, op basis van ${gbs.length === 1 ? 'het vak' : `de ${gbs.length} vakken`} van ${cls.name} in Klasbeheer: dagelijks werk, proefwerken, evolutie tegenover het vorige trimester en afwezigheden.`
                  : source === ALL
                    ? `Eén commentaar over ${list2(gbs.map((g) => g.subject))} samen, op basis van het dagelijks werk, de proefwerken, de evolutie tegenover het vorige trimester en afwezigheden.`
                    : `Korte commentaar over alleen dit vak, op basis van het dagelijks werk, de proefwerken, de evolutie tegenover het vorige trimester en afwezigheden.`}{' '}
                De tekst wordt in je browser opgesteld; er gaan geen gegevens naar een externe dienst. Lees en pas elke tekst na voor je hem gebruikt.
              </p>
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
          {gbs.map((g) => (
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
