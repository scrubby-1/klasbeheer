// Trimesters: elke evaluatie hoort bij trimester 1, 2 of 3.
// Standaard volgens de datum: vóór de kerstvakantie = 1, vóór de paasvakantie = 2, daarna = 3.
// Een evaluatie kan ook vast aan een trimester gekoppeld worden (ev.term).
import type { Evaluation, Term, TermSettings } from './types.ts';

export const TERMS: Term[] = [1, 2, 3];

/** Schooljaar 2026-2027 in Vlaanderen (vlaanderen.be): kerstvakantie vanaf 21/12/2026, paasvakantie vanaf 29/03/2027. */
export const DEFAULT_TERM_SETTINGS: TermSettings = { christmas: '2026-12-21', easter: '2027-03-29' };

let settingsProvider: () => TermSettings | undefined = () => undefined;
/** De opslag geeft hier de instellingen van de gebruiker door (vermijdt een kringverwijzing). */
export function setTermSettingsProvider(fn: () => TermSettings | undefined) {
  settingsProvider = fn;
}
export function termSettings(): TermSettings {
  const s = settingsProvider();
  return s?.christmas && s?.easter ? s : DEFAULT_TERM_SETTINGS;
}

export function termOfDate(date: string, settings: TermSettings = termSettings()): Term {
  if (date < settings.christmas) return 1;
  if (date < settings.easter) return 2;
  return 3;
}

/** Datum waarop de evaluatie geldt: de ingevulde datum, anders de dag van aanmaken. */
export function evalDate(ev: Evaluation): string {
  return ev.date || ev.createdAt.slice(0, 10);
}

export function termOf(ev: Evaluation, settings: TermSettings = termSettings()): Term {
  if (ev.term === 1 || ev.term === 2 || ev.term === 3) return ev.term;
  return termOfDate(evalDate(ev), settings);
}

function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/* ---------- gekozen trimester (per browser, geen leerlinggegevens) ---------- */

const KEY = 'klasbeheer:trimester';
let selected: Term | null = null;
const listeners = new Set<() => void>();

export function selectedTerm(): Term {
  if (selected) return selected;
  try {
    const v = Number(globalThis.localStorage?.getItem(KEY));
    if (v === 1 || v === 2 || v === 3) return (selected = v);
  } catch {
    /* geen opslag */
  }
  return (selected = termOfDate(localToday()));
}

export function setSelectedTerm(t: Term) {
  if (t === selected) return;
  selected = t;
  try {
    globalThis.localStorage?.setItem(KEY, String(t));
  } catch {
    /* ignore */
  }
  listeners.forEach((l) => l());
}

export function subscribeTerm(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function termLabel(t: Term) {
  return `Trimester ${t}`;
}

export function currentTermByDate(): Term {
  return termOfDate(localToday());
}
