import { useState } from 'react';
import { Dialog, today, useData } from './ui.tsx';
import { EVALUATION_TYPES, PART_LABEL, type Evaluation, type Part, type Term } from '../lib/types.ts';
import { TERMS, selectedTerm, setSelectedTerm, termOfDate } from '../lib/terms.ts';
import { addEvaluation, deleteEvaluation, updateEvaluation } from '../lib/store.ts';
import { gradebookLabel, sortClasses } from '../lib/calc.ts';

/** Nieuwe evaluatie toevoegen of een bestaande bewerken. Zonder gbId kan je het puntenboek kiezen. */
export function EvaluationDialog(props: {
  gbId?: string;
  evaluation?: Evaluation;
  /** onderdeel voor een nieuwe evaluatie (het tabblad dat open staat) */
  defaultPart?: Part;
  onClose: () => void;
  onSaved?: (gbId: string, evId: string) => void;
}) {
  const data = useData();
  const ev = props.evaluation;
  const [gbId, setGbId] = useState(props.gbId ?? '');
  const [name, setName] = useState(ev?.name ?? '');
  const [max, setMax] = useState(ev ? String(ev.max).replace('.', ',') : '20');
  const [date, setDate] = useState(ev?.date ?? today());
  const [part, setPart] = useState<Part>(ev?.part === 'pw' ? 'pw' : ev ? 'dw' : props.defaultPart ?? 'dw');
  const [type, setType] = useState(ev?.type ?? (part === 'pw' ? 'Proefwerk' : 'Toets'));
  const [note, setNote] = useState(ev?.note ?? '');
  // trimester: '' = automatisch volgens de datum. Nieuwe evaluatie in een ander trimester dan vandaag: vast op het gekozen trimester.
  const [termSel, setTermSel] = useState<'' | Term>(
    ev ? ev.term ?? '' : termOfDate(today()) !== selectedTerm() ? selectedTerm() : '',
  );
  const effectiveTerm: Term = termSel || termOfDate(date || today());
  const [confirmDel, setConfirmDel] = useState(false);

  const maxNum = Number(max.replace(',', '.'));
  const valid = name.trim() && maxNum > 0 && gbId;
  const order = sortClasses(data.classes).map((c) => c.id);
  const gbs = [...data.gradebooks].sort(
    (a, b) => order.indexOf(a.classId) - order.indexOf(b.classId) || a.subject.localeCompare(b.subject, 'nl'),
  );

  const save = () => {
    if (!valid) return;
    const patch = { name: name.trim(), max: maxNum, date: date || undefined, type, part, term: termSel || undefined, note: note.trim() || undefined };
    setSelectedTerm(effectiveTerm); // de evaluatie blijft zichtbaar na het opslaan
    if (ev) {
      updateEvaluation(gbId, ev.id, patch);
      props.onSaved?.(gbId, ev.id);
    } else {
      const id = addEvaluation(gbId, patch);
      props.onSaved?.(gbId, id);
    }
    props.onClose();
  };

  return (
    <Dialog
      title={ev ? 'Evaluatie bewerken' : 'Nieuwe evaluatie'}
      onClose={props.onClose}
      footer={
        <>
          {ev && !confirmDel && (
            <button className="btn danger" style={{ marginRight: 'auto' }} onClick={() => setConfirmDel(true)}>
              Verwijderen
            </button>
          )}
          {ev && confirmDel && (
            <button
              className="btn danger solid"
              style={{ marginRight: 'auto' }}
              onClick={() => {
                deleteEvaluation(gbId, ev.id);
                props.onClose();
              }}
            >
              Ja, evaluatie en punten verwijderen
            </button>
          )}
          <button className="btn ghost" onClick={props.onClose}>
            Annuleren
          </button>
          <button className="btn primary" disabled={!valid} onClick={save}>
            {ev ? 'Opslaan' : 'Evaluatie toevoegen'}
          </button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
        style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
      >
        {!props.gbId && (
          <label className="field">
            <span>Klas en vak</span>
            <select className="input" value={gbId} onChange={(e) => setGbId(e.target.value)}>
              <option value="">Kies een puntenboek…</option>
              {gbs.map((g) => (
                <option key={g.id} value={g.id}>
                  {gradebookLabel(data, g)}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="field">
          <span>Onderdeel</span>
          <div className="seg" role="radiogroup" aria-label="Onderdeel">
            {(['dw', 'pw'] as Part[]).map((p) => (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={part === p}
                className={part === p ? 'on' : ''}
                onClick={() => {
                  setPart(p);
                  if (p === 'pw' && (type === 'Toets' || !type)) setType('Proefwerk');
                  if (p === 'dw' && type === 'Proefwerk') setType('Toets');
                }}
              >
                {PART_LABEL[p]}
              </button>
            ))}
          </div>
          <span className="small muted" style={{ fontWeight: 400 }}>
            {part === 'pw' ? 'Telt enkel mee voor het resultaat van de proefwerken.' : 'Telt mee voor het dagelijks werk (permanente evaluatie).'}
          </span>
        </div>
        <label className="field">
          <span>Naam</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="bv. Toets Excel week 5" />
        </label>
        <div className="row">
          <label className="field">
            <span>Maximum (punten)</span>
            <input className="input num" inputMode="decimal" value={max} onChange={(e) => setMax(e.target.value)} />
          </label>
          <label className="field">
            <span>Datum</span>
            <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="field">
            <span>Soort</span>
            <select className="input" value={type} onChange={(e) => setType(e.target.value)}>
              {EVALUATION_TYPES.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
        </div>
        <label className="field">
          <span>Trimester</span>
          <select className="input" value={termSel} onChange={(e) => setTermSel((Number(e.target.value) || '') as '' | Term)}>
            <option value="">Automatisch volgens de datum (nu trimester {termOfDate(date || today())})</option>
            {TERMS.map((t) => (
              <option key={t} value={t}>Trimester {t}</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Notitie (optioneel)</span>
          <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="bv. leerstof hoofdstuk 3" />
        </label>
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}
