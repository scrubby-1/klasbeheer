/** Een score is een getal (punten), een code (bv. "A" = afwezig, telt niet mee) of leeg (null = niet ingevuld, telt niet mee). */
export type Score = number | string | null;

export interface Student {
  id: string;
  name: string;
  nr?: number | null;
  note?: string;
  archived?: boolean;
}

export interface SchoolClass {
  id: string;
  name: string;
  titularis?: string;
  students: Student[];
  createdAt: string;
  /** Vaste plaatsen in het lokaal (optioneel; wordt aangemaakt bij het eerste openen van het klasplan). */
  seating?: SeatingPlan;
  /**
   * Rapportcommentaar. Sleutel "trimester:bron", met bron = puntenboek-id (vakcommentaar) of "titularis"
   * (commentaar van de klassenleraar); daarbinnen per leerling-id de tekst.
   */
  reportComments?: Record<string, Record<string, ReportComment>>;
  /** Ingeladen rapporten (bv. Smartschool-PDF) van de titularisklas: per trimester, per leerling-id. */
  reports?: Record<string, Record<string, ImportedReport>>;
  /** Notities voor de klassenraad: per trimester, per leerling-id. */
  councilNotes?: Record<string, Record<string, string>>;
}

export interface ReportSubject {
  name: string;
  hours?: number;
  /** cijfers in procent per kolom van het rapport: DW1, PW1, TOT1, KG1, DW2, PW2, PW3, TOT2, KG2 */
  values: Record<string, number>;
}

export interface ImportedReport {
  reportNo?: number;
  subjects: ReportSubject[];
  total?: ReportSubject;
  source?: string;
  importedAt?: string;
}

export interface ReportComment {
  text: string;
  /** true zodra je de tekst zelf aanpaste: dan overschrijft "genereer voor iedereen" ze niet zonder te vragen */
  edited?: boolean;
  updatedAt: string;
}

export type SeatingMode = 'apart' | 'duo';

export interface SeatingPlan {
  /** apart = één leerling per bank, duo = twee leerlingen per bank */
  mode: SeatingMode;
  /** aantal banken naast elkaar in één rij */
  desksPerRow: number;
  /** minimum aantal rijen (er komen automatisch rijen bij als de klas groeit) */
  rows: number;
  /** plaats "rij-bank-zitplaats" (bv. "0-2-1") -> leerling-id */
  seats: Record<string, string>;
  /**
   * Leerlingen die (tijdelijk) geen plaats krijgen, bv. omdat ze afwezig zijn.
   * seat = hun vaste plaats, zodat ze daar later terug kunnen; since = datum (jjjj-mm-dd).
   */
  unseated?: Record<string, { seat?: string; since: string }>;
  updatedAt?: string;
}

export interface Evaluation {
  id: string;
  name: string;
  max: number;
  date?: string; // ISO yyyy-mm-dd
  type?: string; // toets, taak, permanente evaluatie ...
  /** onderdeel: dagelijks werk (standaard) of proefwerk; die worden apart berekend */
  part?: Part;
  /** vast trimester; zonder waarde volgt het trimester uit de datum */
  term?: Term;
  note?: string;
  createdAt: string;
}

export interface Gradebook {
  id: string;
  classId: string;
  subject: string;
  evaluations: Evaluation[];
  /** scores[evaluationId][studentId] */
  scores: Record<string, Record<string, Score>>;
  createdAt: string;
}

export type Term = 1 | 2 | 3;

/** Grenzen van de trimesters: de eerste dag van de kerstvakantie en van de paasvakantie (jjjj-mm-dd). */
export interface TermSettings {
  christmas: string;
  easter: string;
}

export interface AppData {
  version: 1;
  classes: SchoolClass[];
  gradebooks: Gradebook[];
  settings?: { terms?: TermSettings; titularisClassId?: string };
  updatedAt: string;
}

export const EVALUATION_TYPES = ['Toets', 'Taak', 'Opdracht', 'Permanente evaluatie', 'Proefwerk', 'Examen', 'Andere'];

/** dw = dagelijks werk (permanente evaluatie), pw = proefwerken/examens */
export type Part = 'dw' | 'pw';
export const PARTS: Part[] = ['dw', 'pw'];
export const PART_LABEL: Record<Part, string> = { dw: 'Dagelijks werk', pw: 'Proefwerken' };
export const PART_SHORT: Record<Part, string> = { dw: 'DW', pw: 'PW' };
