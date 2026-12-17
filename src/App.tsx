import { useEffect, useState } from 'react';
import { Icon, ToastHost, useData, useRoute, useTerm } from './components/ui.tsx';
import { TERMS, currentTermByDate, setSelectedTerm } from './lib/terms.ts';
import type { Term } from './lib/types.ts';
import { OverviewPage } from './pages/OverviewPage.tsx';
import { EvaluationsPage } from './pages/EvaluationsPage.tsx';
import { ClassPage, NewClassDialog } from './pages/ClassPage.tsx';
import { GradebookPage } from './pages/GradebookPage.tsx';
import { StudentPage } from './pages/StudentPage.tsx';
import { SeatingPage } from './pages/SeatingPage.tsx';
import { ReportPage } from './pages/ReportPage.tsx';
import { CouncilPage } from './pages/CouncilPage.tsx';
import { ImportPage } from './pages/ImportPage.tsx';
import { DataPage, useAuth } from './pages/DataPage.tsx';
import { LoadingPage, LoginPage, NewPasswordPage, NotConfiguredPage } from './pages/LoginPage.tsx';
import { leaveDemo, resetDemo, signOut } from './lib/sync.ts';
import { activeStudents, sortClasses } from './lib/calc.ts';
import { canUndo, undo } from './lib/store.ts';

export function App() {
  const auth = useAuth();
  if (auth.phase === 'niet-ingesteld') return <NotConfiguredPage />;
  if (auth.phase === 'herstel') return <NewPasswordPage />;
  if (auth.phase === 'afgemeld') return <LoginPage auth={auth} />;
  if (auth.phase === 'laden') return <LoadingPage />;
  return <Shell demo={auth.phase === 'demo'} />;
}

function Shell({ demo }: { demo: boolean }) {
  const route = useRoute();
  const data = useData();
  const sync = useAuth();
  const online = useOnline();
  const term = useTerm();
  const [menu, setMenu] = useState(false);
  const [newClass, setNewClass] = useState(false);

  useEffect(() => setMenu(false), [route.join('/')]);

  // Ctrl/Cmd+Z buiten invulvakken = laatste wijziging ongedaan maken
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey && !/INPUT|TEXTAREA|SELECT/.test(t.tagName) && canUndo()) {
        e.preventDefault();
        undo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const [page, a, b] = route;
  let content;
  switch (page) {
    case undefined:
      content = <OverviewPage />;
      break;
    case 'evaluaties':
      content = <EvaluationsPage />;
      break;
    case 'klas':
      content = b === 'plan' ? <SeatingPage key={a} id={a} /> : b === 'rapport' ? <ReportPage key={a} id={a} /> : b === 'klassenraad' ? <CouncilPage key={a} id={a} /> : <ClassPage id={a} />;
      break;
    case 'puntenboek':
      content = <GradebookPage key={a} id={a} focusEval={b} />;
      break;
    case 'leerling':
      content = <StudentPage key={b} classId={a} studentId={b} />;
      break;
    case 'import':
      content = <ImportPage />;
      break;
    case 'gegevens':
      content = <DataPage />;
      break;
    default:
      content = (
        <div className="page"><div className="empty"><h2>Deze pagina bestaat niet</h2><a className="btn" href="#/">Naar het overzicht</a></div></div>
      );
  }

  const isActive = (p: string) => (route.join('/') === p ? 'active' : '');
  const currentClass =
    page === 'klas' ? a : page === 'leerling' ? a : page === 'puntenboek' ? data.gradebooks.find((g) => g.id === a)?.classId : undefined;

  return (
    <div className="app">
      <header className="topbar">
        <button onClick={() => setMenu(true)} aria-label="Menu openen"><Icon name="menu" size={22} /></button>
        <strong style={{ fontFamily: 'var(--font-head)' }}>Klasbeheer</strong>
        <span style={{ marginLeft: 'auto' }}><TermSwitch term={term} compact /></span>
      </header>
      <aside className={`sidebar${menu ? ' open' : ''}`} onClick={(e) => e.target === e.currentTarget && setMenu(false)}>
        <a className="brand" href="#/">
          <span className="brand-mark" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#1d4f43" strokeWidth="2.6" strokeLinecap="round"><path d="M5 7h14M5 12h14M5 17h8" /><circle cx="18" cy="17" r="2.4" fill="#d8453a" stroke="none" /></svg>
          </span>
          <span className="brand-name">Klasbeheer</span>
        </a>
        <TermSwitch term={term} />
        <nav className="nav" aria-label="Hoofdmenu">
          <a href="#/" className={isActive('')}>Overzicht</a>
          <a href="#/evaluaties" className={isActive('evaluaties')}>Evaluaties</a>
          <a href="#/import" className={isActive('import')}>Importeren</a>
          <a href="#/gegevens" className={isActive('gegevens')}>Gegevens</a>
        </nav>
        <nav className="nav" aria-label="Klassen">
          <div className="nav-title">Klassen</div>
          {sortClasses(data.classes).map((c) => {
            const gbs = data.gradebooks.filter((g) => g.classId === c.id).sort((x, y) => x.subject.localeCompare(y.subject, 'nl'));
            return (
              <div className="nav-class" key={c.id}>
                <a href={`#/klas/${c.id}`} className={isActive(`klas/${c.id}`)}>
                  <span>{c.name}</span>
                  <span className="count">{activeStudents(c).length}</span>
                </a>
                {currentClass === c.id && (
                  <div className="sub">
                    <a href={`#/klas/${c.id}/plan`} className={isActive(`klas/${c.id}/plan`)}>Klasplan</a>
                    <a href={`#/klas/${c.id}/rapport`} className={isActive(`klas/${c.id}/rapport`)}>Rapport</a>
                    <a href={`#/klas/${c.id}/klassenraad`} className={isActive(`klas/${c.id}/klassenraad`)}>Klassenraad</a>
                    {gbs.map((g) => (
                      <a key={g.id} href={`#/puntenboek/${g.id}`} className={page === 'puntenboek' && a === g.id ? 'active' : ''}>
                        {g.subject}
                      </a>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          <a href="#/" onClick={(e) => { e.preventDefault(); setNewClass(true); }} style={{ opacity: 0.75 }}>
            <span>+ Nieuwe klas</span>
          </a>
        </nav>
        {demo ? (
        <div className="sidebar-foot">
          <span><span className="sync-dot" />Demo: niets wordt bewaard</span>
          <button className="linkish" style={{ color: 'inherit' }} onClick={() => leaveDemo()}>Demo verlaten</button>
        </div>
        ) : (
        <div className="sidebar-foot">
          <a href="#/gegevens" style={{ color: 'inherit', textDecoration: 'none' }}>
            <span className={`sync-dot ${sync.status === 'ok' ? 'on' : sync.status === 'fout' ? 'err' : ''}`} />
            {!online ? 'Offline' : sync.status === 'fout' ? 'Opslaan mislukt' : sync.status === 'bezig' ? 'Opslaan…' : 'Online bewaard'}
          </a>
          <span style={{ opacity: 0.75, overflow: 'hidden', textOverflow: 'ellipsis' }}>{sync.email}</span>
          <button className="linkish" style={{ color: 'inherit' }} onClick={() => signOut()}>Afmelden</button>
        </div>
        )}
      </aside>
      <main className="main">
        {!online && !demo && (
          <div className="demo-banner offline-banner" role="status">
            <span><strong>Offline</strong> — wijzigingen worden op dit toestel bewaard en later doorgestuurd zodra er weer internet is.</span>
          </div>
        )}
        {demo && (
          <div className="demo-banner" role="note">
            <span>
              <strong>Demoversie</strong> met fictieve klassen en leerlingen. Probeer gerust alles uit: niets wordt online bewaard en
              alles verdwijnt wanneer je dit tabblad sluit.
            </span>
            <span className="actions">
              <button className="btn small" onClick={() => resetDemo()}>Opnieuw beginnen</button>
              <button className="btn small ghost" onClick={() => leaveDemo()}>Demo verlaten</button>
            </span>
          </div>
        )}
        {content}
      </main>
      {newClass && <NewClassDialog onClose={() => setNewClass(false)} />}
      <ToastHost />
    </div>
  );
}

/** Keuze van het trimester; alle resultaten in de app gelden voor het gekozen trimester. */
function TermSwitch({ term, compact = false }: { term: Term; compact?: boolean }) {
  const now = currentTermByDate();
  return (
    <div className={`term-switch${compact ? ' compact' : ''}`} role="radiogroup" aria-label="Trimester">
      {!compact && <span className="term-label">Trimester</span>}
      <div className="term-buttons">
        {TERMS.map((t) => (
          <button
            key={t}
            role="radio"
            aria-checked={term === t}
            className={term === t ? 'on' : ''}
            onClick={() => setSelectedTerm(t)}
            title={`Trimester ${t}${t === now ? ' (nu)' : ''}`}
          >
            {compact ? `T${t}` : t}
            {t === now && !compact && <span className="now-dot" aria-hidden="true" />}
          </button>
        ))}
      </div>
    </div>
  );
}

function useOnline() {
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}
