// Rapportcommentaar opstellen op basis van de resultaten. Werkt volledig in de browser:
// er gaan geen leerlinggegevens naar een externe dienst. Alle teksten zijn regels + sjablonen;
// de leerkracht leest en past ze daarna aan.
import { evalsOf, getScore, isNum, partResult } from './calc.ts';
import { splitName } from './seating.ts';
import type { Gradebook, ImportedReport, Student, Term } from './types.ts';
import { periodValues, reportSemester } from './reportPdf.ts';

export interface CommentInput {
  student: Student;
  term: Term;
  /** alle puntenboeken (vakken) van de klas */
  gradebooks: Gradebook[];
  /** 'vakken' = al je vakken samen, een gradebook-id = één vak, 'titularis' = klassenleraar */
  source: string;
  /** andere formulering bij "opnieuw" */
  variant?: number;
  /** ingeladen rapport (alle vakken, ook van collega's): gebruikt voor de commentaar van de klassenleraar */
  report?: ImportedReport;
}

const TERM_WORD: Record<Term, string> = { 1: 'eerste', 2: 'tweede', 3: 'derde' };

type Band = 'top' | 'goed' | 'ruim' | 'net' | 'onv' | 'zwak';
function band(p: number): Band {
  if (p >= 0.85) return 'top';
  if (p >= 0.7) return 'goed';
  if (p >= 0.6) return 'ruim';
  if (p >= 0.5) return 'net';
  if (p >= 0.4) return 'onv';
  return 'zwak';
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

const pct = (p: number) => `${Math.round(p * 100)}%`;

function list(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} en ${items[items.length - 1]}`;
}

interface SubjectFacts {
  subject: string;
  dw: number | null;
  pw: number | null;
  prevDw: number | null;
  weakest: string[]; // evaluaties onder 50%, zwakste eerst
  absent: number; // codes zoals A of Z
}

function facts(gb: Gradebook, st: Student, term: Term): SubjectFacts {
  const dwEvals = evalsOf(gb, 'dw', term);
  const all = [...dwEvals, ...evalsOf(gb, 'pw', term)];
  const weak: { name: string; p: number }[] = [];
  let absent = 0;
  for (const ev of all) {
    const s = getScore(gb, ev.id, st.id);
    // zwakke punten enkel uit het dagelijks werk: het proefwerk krijgt een eigen zin
    if (isNum(s) && ev.max > 0 && s / ev.max < 0.5) {
      if (ev.part !== 'pw') weak.push({ name: ev.name, p: s / ev.max });
    }
    else if (typeof s === 'string' && s.trim()) absent++;
  }
  weak.sort((a, b) => a.p - b.p);
  return {
    subject: gb.subject,
    dw: partResult(gb, st.id, 'dw', term).pct,
    pw: partResult(gb, st.id, 'pw', term).pct,
    prevDw: term > 1 ? partResult(gb, st.id, 'dw', (term - 1) as Term).pct : null,
    weakest: weak.slice(0, 2).map((w) => w.name),
    absent,
  };
}

/** Kies een formulering; zelfde leerling + variant = zelfde tekst. */
function picker(seed: string) {
  let n = 0;
  return <T,>(options: T[]): T => options[hash(`${seed}#${n++}`) % options.length];
}

/* ---------------- vakcommentaar (kort) ---------------- */

function subjectComment(f: SubjectFacts, name: string, pick: ReturnType<typeof picker>): string {
  const v = f.subject;
  const out: string[] = [];
  const main = f.dw ?? f.pw;
  if (main === null) return `${name}, voor ${v} zijn er dit trimester nog geen resultaten.`;

  if (f.dw !== null) {
    const b = band(f.dw);
    out.push(
      pick(
        {
          top: [`${name}, je behaalde uitstekende resultaten voor ${v}.`, `Knap werk, ${name}! Je dagelijks werk voor ${v} is uitstekend.`],
          goed: [`${name}, je werkt goed voor ${v} en dat zie je aan je resultaten.`, `${name}, je dagelijks werk voor ${v} is goed.`],
          ruim: [`${name}, je resultaten voor ${v} zijn ruim voldoende.`, `${name}, je haalt voor ${v} een ruim voldoende resultaat.`],
          net: [`${name}, je haalt voor ${v} net voldoende.`, `${name}, je resultaten voor ${v} zijn nipt voldoende.`],
          onv: [`${name}, je resultaten voor ${v} zijn onvoldoende.`, `${name}, voor ${v} haal je dit trimester een onvoldoende.`],
          zwak: [`${name}, je resultaten voor ${v} zijn ruim onvoldoende.`, `${name}, voor ${v} liep het dit trimester niet goed.`],
        }[b],
      ),
    );
  }

  if (f.pw !== null) {
    const diff = f.dw !== null ? f.pw - f.dw : 0;
    if (f.dw === null) out.push(`Op het proefwerk behaalde je ${pct(f.pw)}.`);
    if (f.pw < 0.5)
      out.push(pick([`Het proefwerk (${pct(f.pw)}) was onvoldoende: herhaal de leerstof grondig en begin tijdig met studeren.`, `Je proefwerk was onvoldoende (${pct(f.pw)}); studeer de leerstof regelmatig in kleinere delen.`]));
    else if (f.dw !== null && diff <= -0.15)
      out.push(pick([`Op het proefwerk lag je resultaat (${pct(f.pw)}) duidelijk lager dan in het dagelijks werk; plan je studie beter.`, `Je proefwerk (${pct(f.pw)}) bleef onder het niveau van je dagelijks werk: herhaal de leerstof tijdig.`]));
    else if (f.dw !== null && diff >= 0.15)
      out.push(pick([`Op het proefwerk deed je het zelfs beter (${pct(f.pw)}), goed zo!`, `Je proefwerk (${pct(f.pw)}) was nog sterker dan je dagelijks werk.`]));
    else if (f.pw >= 0.7) out.push(pick([`Ook op het proefwerk toonde je dat je de leerstof beheerst.`, `Je proefwerk bevestigt dat je de leerstof goed kent.`]));
    else if (f.dw !== null) out.push(`Je proefwerk ligt in de lijn van je dagelijks werk.`);
  }

  if (f.dw !== null && f.prevDw !== null) {
    if (f.dw - f.prevDw >= 0.08) out.push(pick([`Je ging er duidelijk op vooruit tegenover het vorige trimester.`, `Mooi dat je vooruitgang boekt tegenover het vorige trimester.`]));
    else if (f.prevDw - f.dw >= 0.08) out.push(pick([`Tegenover het vorige trimester ging je achteruit; probeer de draad snel weer op te pikken.`, `Je resultaten liggen lager dan in het vorige trimester, blijf alert.`]));
  }

  if (main >= 0.5 && f.weakest.length) out.push(`Let nog op bij ${list(f.weakest.map((w) => `'${w}'`))}.`);
  if (main < 0.5) out.push(pick([`Stel gerust vragen in de les en maak je oefeningen consequent.`, `Werk regelmatig en vraag hulp wanneer iets niet duidelijk is.`]));
  if (f.absent) out.push(`Je was afwezig bij ${f.absent === 1 ? 'één evaluatie' : `${f.absent} evaluaties`}; zorg dat je die leerstof zeker inhaalt.`);
  return out.join(' ');
}

/* ---------------- al je vakken samen (vakleerkracht met meerdere vakken) ---------------- */

const BAND_PHRASE: Record<Band, string> = {
  top: 'behaal je uitstekende resultaten',
  goed: 'behaal je goede resultaten',
  ruim: 'haal je ruim voldoende',
  net: 'haal je net voldoende',
  onv: 'haal je een onvoldoende',
  zwak: 'haal je een ruime onvoldoende',
};
const BAND_ORDER: Band[] = ['top', 'goed', 'ruim', 'net', 'onv', 'zwak'];

function combinedComment(all: SubjectFacts[], name: string, pick: ReturnType<typeof picker>): string {
  const withData = all.filter((f) => f.dw !== null || f.pw !== null);
  if (withData.length <= 1) return withData.length ? subjectComment(withData[0], name, pick) : `${name}, er zijn dit trimester nog geen resultaten.`;
  const out: string[] = [];

  // 1. niveau per vak, vakken met hetzelfde niveau samen
  const byBand = new Map<Band, string[]>();
  for (const f of withData) {
    const b = band((f.dw ?? f.pw)!);
    byBand.set(b, [...(byBand.get(b) ?? []), f.subject]);
  }
  const parts = BAND_ORDER.filter((b) => byBand.has(b)).map((b) => `voor ${list(byBand.get(b)!)} ${BAND_PHRASE[b]}`);
  const allTop = byBand.size === 1 && (byBand.has('top') || byBand.has('goed'));
  out.push(
    byBand.size === 1
      ? `${allTop ? pick([`Knap werk, ${name}!`, `${name},`]) : `${name},`} ${allTop ? 'V' : 'v'}oor ${list(withData.map((f) => f.subject))} ${BAND_PHRASE[[...byBand.keys()][0]]}.`
          .replace(`${name}, V`, `${name}, v`)
      : `${name}, ${parts.join(', ')}.`,
  );

  // 2. proefwerken
  const pw = withData.filter((f) => f.pw !== null);
  const low = pw.filter((f) => f.pw! < 0.5);
  const lower = pw.filter((f) => f.pw! >= 0.5 && f.dw !== null && f.pw! - f.dw <= -0.15);
  const higher = pw.filter((f) => f.pw! >= 0.5 && f.dw !== null && f.pw! - f.dw >= 0.15);
  const good = pw.filter((f) => !low.includes(f) && !lower.includes(f) && !higher.includes(f) && f.pw! >= 0.7);
  if (low.length)
    out.push(
      `${low.length === 1 ? `Het proefwerk van ${low[0].subject} (${pct(low[0].pw!)}) was` : `De proefwerken van ${list(low.map((f) => `${f.subject} (${pct(f.pw!)})`))} waren`} onvoldoende: herhaal de leerstof grondig en begin tijdig met studeren.`,
    );
  if (lower.length) out.push(`Voor ${list(lower.map((f) => f.subject))} lag je proefwerk duidelijk lager dan je dagelijks werk; plan je studie beter.`);
  if (higher.length) out.push(`Voor ${list(higher.map((f) => f.subject))} deed je het op het proefwerk zelfs beter dan in het dagelijks werk, goed zo!`);
  if (good.length) {
    const subj = list(good.map((f) => f.subject));
    out.push(
      low.length || lower.length
        ? `Voor ${subj} toonde je op het proefwerk wel dat je de leerstof beheerst.`
        : `Ook op ${good.length === 1 ? 'het proefwerk' : 'de proefwerken'} van ${subj} toonde je dat je de leerstof beheerst.`,
    );
  }

  // 3. evolutie tegenover het vorige trimester
  const up = withData.filter((f) => f.dw !== null && f.prevDw !== null && f.dw - f.prevDw >= 0.08).map((f) => f.subject);
  const down = withData.filter((f) => f.dw !== null && f.prevDw !== null && f.prevDw - f.dw >= 0.08).map((f) => f.subject);
  if (up.length) out.push(`Voor ${list(up)} ging je duidelijk vooruit tegenover het vorige trimester.`);
  if (down.length) out.push(`Voor ${list(down)} ging je achteruit tegenover het vorige trimester; probeer de draad snel weer op te pikken.`);

  // 4. aandachtspunten en advies
  const watch = withData.filter((f) => (f.dw ?? f.pw)! >= 0.5 && f.weakest.length).map((f) => `'${f.weakest[0]}' (${f.subject})`);
  if (watch.length) out.push(`Let nog op bij ${list(watch.slice(0, 2))}.`);
  if (withData.some((f) => (f.dw ?? f.pw)! < 0.5))
    out.push(pick([`Stel gerust vragen in de les en maak je oefeningen consequent.`, `Werk regelmatig en vraag hulp wanneer iets niet duidelijk is.`]));
  const absent = withData.reduce((a, f) => a + f.absent, 0);
  if (absent) out.push(`Je was afwezig bij ${absent === 1 ? 'één evaluatie' : `${absent} evaluaties`}; zorg dat je die leerstof zeker inhaalt.`);
  return out.join(' ');
}

/* ---------------- commentaar klassenleraar (uitgebreider) ---------------- */

function titularisComment(all: SubjectFacts[], name: string, term: Term, pick: ReturnType<typeof picker>): string {
  const withData = all.filter((f) => f.dw !== null || f.pw !== null);
  if (!withData.length) return `${name}, voor dit trimester zijn er nog geen resultaten.`;
  const main = (f: SubjectFacts) => (f.dw ?? f.pw)!;
  const avg = withData.reduce((a, f) => a + main(f), 0) / withData.length;
  const b = band(avg);
  const tw = TERM_WORD[term];
  const out: string[] = [];

  out.push(
    pick(
      {
        top: [`${name}, je sluit het ${tw} trimester af met uitstekende resultaten.`, `Proficiat, ${name}! Je ${tw} trimester was uitstekend.`],
        goed: [`${name}, je sluit het ${tw} trimester af met goede resultaten.`, `${name}, je kan terugkijken op een goed ${tw} trimester.`],
        ruim: [`${name}, je sluit het ${tw} trimester af met ruim voldoende resultaten.`, `${name}, je ${tw} trimester verliep behoorlijk.`],
        net: [`${name}, je sluit het ${tw} trimester nipt voldoende af.`, `${name}, je ${tw} trimester was net voldoende.`],
        onv: [`${name}, je ${tw} trimester was onvoldoende.`, `${name}, het ${tw} trimester liep voor jou niet zoals gehoopt.`],
        zwak: [`${name}, je ${tw} trimester was zorgwekkend zwak.`, `${name}, je resultaten van het ${tw} trimester zijn duidelijk onvoldoende.`],
      }[b],
    ),
  );

  const strong = withData.filter((f) => main(f) >= 0.7).map((f) => f.subject);
  const weak = withData.filter((f) => main(f) < 0.5).map((f) => f.subject);
  if (strong.length && strong.length < withData.length) out.push(`Vooral voor ${list(strong)} behaalde je mooie resultaten.`);
  if (weak.length) {
    const contrast = strong.length || b === 'top' || b === 'goed' || b === 'ruim' || b === 'net' ? ' echter' : '';
    out.push(`Voor ${list(weak)} haalde je${contrast} onvoldoende; daar moet je de komende weken extra aandacht aan besteden.`);
  }

  const pws = withData.filter((f) => f.pw !== null);
  if (pws.length) {
    const pwAvg = pws.reduce((a, f) => a + f.pw!, 0) / pws.length;
    const dwOf = pws.filter((f) => f.dw !== null);
    const dwAvg = dwOf.length ? dwOf.reduce((a, f) => a + f.dw!, 0) / dwOf.length : null;
    if (dwAvg !== null && pwAvg - dwAvg <= -0.12)
      out.push(pick([`Tijdens de proefwerken zakten je resultaten duidelijk tegenover het dagelijks werk. Een goede studieplanning, met tijdig beginnen en regelmatig herhalen, kan hier het verschil maken.`, `Je proefwerken liggen lager dan je dagelijks werk: begin volgende keer vroeger met studeren en verdeel de leerstof over meerdere dagen.`]));
    else if (pwAvg >= 0.7) out.push(pick([`Ook tijdens de proefwerken toonde je dat je de leerstof goed beheerst.`, `Je proefwerken bevestigen je goede werk tijdens het trimester.`]));
    else if (pwAvg < 0.5) out.push(`De proefwerken waren onvoldoende; we bekijken samen hoe je je beter kan voorbereiden.`);
    else out.push(`Je proefwerken liggen in de lijn van je dagelijks werk.`);
  }

  const prev = withData.filter((f) => f.dw !== null && f.prevDw !== null);
  if (prev.length) {
    const delta = prev.reduce((a, f) => a + (f.dw! - f.prevDw!), 0) / prev.length;
    if (delta >= 0.06) out.push(`Fijn om te zien dat je vooruitgang boekt tegenover het vorige trimester.`);
    else if (delta <= -0.06) out.push(`Je resultaten liggen lager dan in het vorige trimester; laat het niet verder wegzakken.`);
  }

  const absent = withData.reduce((a, f) => a + f.absent, 0);
  if (absent >= 2) out.push(`Je miste ${absent} evaluaties door afwezigheid; maak die leerstof zeker in orde.`);

  out.push(
    pick(
      b === 'top' || b === 'goed'
        ? [`Blijf op dezelfde manier verder werken.`, `Ga zo door!`]
        : b === 'ruim' || b === 'net'
          ? [`Met wat meer regelmaat in je studiewerk kan je nog groeien.`, `Werk regelmatig en vraag hulp wanneer iets niet lukt, dan kan je nog groeien.`]
          : [`Een goede studieplanning en tijdig vragen stellen zullen je helpen. Aarzel niet om hulp te vragen aan je leerkrachten of aan mij als klassenleraar.`, `Laten we samen bekijken hoe je dit kan bijsturen; je kan altijd bij mij terecht als klassenleraar.`],
    ),
  );
  out.push({ 1: 'Geniet van een deugddoende kerstvakantie!', 2: 'Fijne paasvakantie!', 3: 'Een fijne zomervakantie gewenst!' }[term]);
  return out.join(' ');
}

/* ---------------- klassenleraar op basis van het volledige rapport ---------------- */

const WISH: Record<Term, string[]> = {
  1: ['Geniet van je vakantie en fijne feestdagen!', 'Fijne feestdagen en een deugddoende kerstvakantie!'],
  2: ['Geniet van een fijne paasvakantie!', 'Fijne paasvakantie!'],
  3: ['Een fijne zomervakantie gewenst!', 'Geniet van een welverdiende zomervakantie!'],
};

function reportComment(r: ImportedReport, name: string, term: Term, pick: ReturnType<typeof picker>): string {
  const sem = reportSemester(r);
  const subs = r.subjects.map((s) => ({ s, v: periodValues(s, sem) })).map((x) => ({ ...x, main: x.v.tot ?? x.v.dw ?? x.v.pw }));
  const withRes = subs.filter((x) => x.main !== null) as (typeof subs[number] & { main: number })[];
  if (!withRes.length) return `${name}, in je rapport staan voor dit trimester nog geen resultaten.`;
  const missing = subs.length - withRes.length;
  const tv = r.total ? periodValues(r.total, sem) : null;
  const hours = (x: (typeof withRes)[number]) => x.s.hours ?? 1;
  const overall = tv?.tot ?? withRes.reduce((a, x) => a + x.main * hours(x), 0) / withRes.reduce((a, x) => a + hours(x), 0);
  const onv = withRes.filter((x) => x.main < 0.5).sort((a, b) => a.main - b.main);
  const nipt = withRes.filter((x) => x.main >= 0.5 && x.main < 0.55);
  const strong = withRes.filter((x) => x.main >= 0.75 && hours(x) >= 2).sort((a, b) => b.main - a.main).slice(0, 2);
  const withPct = (xs: typeof withRes) => list(xs.map((x) => `${x.s.name} (${pct(x.main)})`));
  const out: string[] = [];

  // 1. algemeen beeld en tekorten
  if (!onv.length) {
    if (overall >= 0.75) out.push(pick([`Proficiat, ${name}! Je zet een heel mooi rapport neer, zonder één tekort.`, `Fantastisch gewerkt, ${name}! Je behaalt een sterk rapport zonder tekorten.`]));
    else if (overall >= 0.65) out.push(pick([`${name}, je behaalt een mooi rapport zonder tekorten.`, `Goed gewerkt dit trimester, ${name}! Je hebt geen enkel tekort.`]));
    else out.push(pick([`${name}, je behaalt een degelijk resultaat zonder tekorten.`, `${name}, je hebt dit trimester geen tekorten, al kan je algemeen resultaat (${pct(overall)}) nog beter.`]));
  } else if (onv.length === 1) {
    out.push(overall >= 0.6 ? `${name}, je behaalt een degelijk resultaat, maar je hebt één onvoldoende: ${withPct(onv)}.` : `${name}, je hebt dit trimester één onvoldoende: ${withPct(onv)}.`);
  } else if (onv.length <= 3) {
    out.push(`${name}, je hebt ${onv.length} onvoldoendes dit trimester: ${withPct(onv)}.`);
  } else {
    out.push(pick([`Het was een moeilijk trimester, ${name}. Je hebt ${onv.length} onvoldoendes: ${withPct(onv)}.`, `${name}, dit is geen goede start. Je hebt ${onv.length} onvoldoendes: ${withPct(onv)}.`]));
  }

  // 2. nipte vakken en sterke vakken
  if (nipt.length) out.push(`Voor ${list(nipt.map((x) => x.s.name))} haal je net voldoende; bouw daar wat meer marge in.`);
  if (strong.length) out.push(onv.length || nipt.length ? `Sterk zijn je resultaten voor ${withPct(strong)}.` : `Vooral voor ${withPct(strong)} behaal je mooie resultaten.`);

  // 3. dagelijks werk tegenover proefwerken
  if (tv?.dw != null && tv?.pw != null) {
    const diff = tv.pw - tv.dw;
    if (diff <= -0.08)
      out.push(pick([
        `Op de proefwerken (${pct(tv.pw)}) haal je duidelijk minder dan in je dagelijks werk (${pct(tv.dw)}). Begin tijdig met studeren en verdeel de leerstof over meerdere dagen.`,
        `Je proefwerken (${pct(tv.pw)}) liggen een stuk lager dan je dagelijks werk (${pct(tv.dw)}); een betere studieplanning kan hier het verschil maken.`,
      ]));
    else if (diff >= 0.05) out.push(`Op de proefwerken (${pct(tv.pw)}) deed je het beter dan tijdens het trimester (${pct(tv.dw)}); toon die inzet ook in je dagelijks werk.`);
  }

  // 4. tegenover het klasgemiddelde
  if (tv?.tot != null && tv?.kg != null) {
    if (tv.tot - tv.kg >= 0.08) out.push(`Je algemeen totaal (${pct(tv.tot)}) ligt ruim boven het klasgemiddelde (${pct(tv.kg)}).`);
    else if (tv.kg - tv.tot >= 0.06) out.push(`Je algemeen totaal (${pct(tv.tot)}) ligt onder het klasgemiddelde (${pct(tv.kg)}).`);
  }
  if (missing >= 3) out.push(`Voor ${missing} vakken is er nog geen resultaat.`);

  // 5. advies en wens
  if (onv.length >= 4 || overall < 0.55)
    out.push(pick([`Je zal er volgend trimester echt voor moeten gaan: werk regelmatig, plan je studie en vraag tijdig hulp. Je kan daarvoor altijd bij mij terecht.`, `Probeer je te herpakken en de tekorten weg te werken; je kan altijd bij mij terecht als je hulp nodig hebt.`]));
  else if (onv.length) out.push(pick([`Zorg ervoor dat je deze tekorten wegwerkt en meer marge inbouwt.`, `Probeer deze tekorten volgend trimester weg te werken.`]));
  else if (nipt.length >= 2) out.push(`Blijf regelmatig werken voor alle vakken.`);
  else out.push(pick([`Doe zo verder!`, `Blijf je zo inzetten voor alle vakken!`]));
  out.push(pick(WISH[term]));
  return out.join(' ');
}

export function generateComment(input: CommentInput): string {
  const name = splitName(input.student.name).first;
  const pick = picker(`${input.student.id}|${input.term}|${input.source}|${input.variant ?? 0}`);
  const all = () => [...input.gradebooks].sort((a, b) => a.subject.localeCompare(b.subject, 'nl')).map((g) => facts(g, input.student, input.term));
  if (input.source === 'titularis')
    return input.report ? reportComment(input.report, name, input.term, pick) : titularisComment(all(), name, input.term, pick);
  if (input.source === 'vakken') return combinedComment(all(), name, pick);
  const gb = input.gradebooks.find((g) => g.id === input.source);
  if (!gb) return '';
  return subjectComment(facts(gb, input.student, input.term), name, pick);
}

export const commentKey = (term: Term, source: string) => `${term}:${source}`;
