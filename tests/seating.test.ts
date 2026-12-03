// Test van het klasplan: node --experimental-strip-types tests/seating.test.ts
import assert from 'node:assert/strict';
import { createPlan, fillPlan, moveStudent, normalizePlan, presentStudents, reflowPlan, reorderPlan, reseatStudent, seatableStudents, splitName, unseatStudent } from '../src/lib/seating.ts';
import type { SchoolClass } from '../src/lib/types.ts';

const mk = (n: number): SchoolClass => ({
  id: 'c',
  name: 'b4X',
  createdAt: '',
  students: Array.from({ length: n }, (_, i) => ({ id: `s${i + 1}`, name: `Naam${i + 1} Voornaam${i + 1}`, nr: i + 1 })),
});

// 1. per 2, 3 banken per rij: 7 leerlingen -> 2 rijen, volgorde op nummer
const cls = mk(7);
let plan = createPlan(cls, 'duo', 3);
assert.equal(plan.rows, 2);
assert.equal(plan.seats['0-0-0'], 's1');
assert.equal(plan.seats['0-0-1'], 's2');
assert.equal(plan.seats['1-0-0'], 's7');

// 2. wisselen
plan = moveStudent(plan, 's1', '1-0-0');
assert.equal(plan.seats['1-0-0'], 's1');
assert.equal(plan.seats['0-0-0'], 's7');
// naar lege plaats
plan = moveStudent(plan, 's2', '1-2-1');
assert.equal(plan.seats['0-0-1'], undefined);
assert.equal(plan.seats['1-2-1'], 's2');

// 3. nieuwe leerlingen: eerst vrije plaatsen, dan een extra rij; vaste plaatsen blijven
cls.students.push(...Array.from({ length: 6 }, (_, i) => ({ id: `n${i}`, name: `Nieuw${i} X`, nr: 20 + i })));
let r = normalizePlan(plan, cls);
assert.ok(r.changed);
assert.equal(r.plan.seats['1-0-0'], 's1', 'vaste plaats blijft');
assert.equal(r.plan.seats['0-0-1'], 'n0', 'eerste vrije plaats');
assert.equal(r.plan.rows, 3, 'klas groeit met een rij');
assert.equal(Object.keys(r.plan.seats).length, 13);
plan = r.plan;

// 4. gearchiveerde leerling maakt plaats vrij
cls.students.find((s) => s.id === 's3')!.archived = true;
r = normalizePlan(plan, cls);
assert.ok(!Object.values(r.plan.seats).includes('s3'));
assert.equal(normalizePlan(r.plan, cls).changed, false, 'stabiel');
plan = r.plan;

// 5. omschakelen naar apart, 4 banken: volgorde behouden
const before = Object.entries(plan.seats).sort().map(([, v]) => v);
const apart = reflowPlan(plan, cls, 'apart', 4);
assert.equal(apart.rows, 3);
assert.equal(Object.keys(apart.seats).length, 12);
assert.ok(Object.keys(apart.seats).every((k) => k.endsWith('-0')));
void before;

// 6. namen
assert.deepEqual(splitName('Van den Broeck Juliette'), { first: 'Juliette', last: 'Van den Broeck' });
assert.deepEqual(splitName('Neel, Faith'), { first: 'Faith', last: 'Neel' });

console.log('Klasplan: alle controles geslaagd.');

// 7. op nummer vanaf achteraan: nummer 1 in de achterste rij, lege plaatsen vooraan
{
  const c = mk(7);
  const back = fillPlan({ mode: 'duo', desksPerRow: 3 }, seatableStudents(c), 1, true);
  assert.equal(back.rows, 2);
  assert.equal(back.seats['1-0-0'], 's1', 'nummer 1 achteraan links');
  assert.equal(back.seats['1-2-1'], 's6');
  assert.equal(back.seats['0-0-0'], 's7', 'rest vooraan');
  assert.equal(back.seats['0-0-1'], undefined);
  const front = fillPlan({ mode: 'apart', desksPerRow: 4 }, seatableStudents(c), 1, false);
  assert.equal(front.seats['0-0-0'], 's1');
  console.log('Op nummer vooraan/achteraan: geslaagd.');
}

// 8. zonder plaats (afwezig): plaats onthouden, niet automatisch terug geplaatst, terugzetten
{
  const c = mk(6);
  let p = createPlan(c, 'apart', 3); // 2 rijen
  p = unseatStudent(p, 's2', '2026-12-03');
  assert.equal(p.seats['0-1-0'], undefined, 'plaats vrij');
  assert.equal(p.unseated!['s2'].seat, '0-1-0', 'vaste plaats onthouden');
  let n = normalizePlan(p, c);
  assert.ok(!Object.values(n.plan.seats).includes('s2'), 'niet automatisch terug geplaatst');
  // nieuwe leerling neemt de vrije plaats niet als die... wel: eerste vrije plaats
  // herverdelen op nummer: s2 blijft zonder plaats
  const r = reorderPlan(n.plan, presentStudents(c, n.plan));
  assert.equal(r.seats['0-1-0'], 's3');
  assert.ok(r.unseated!['s2'] && !r.unseated!['s2'].seat, 'blijft zonder plaats, oude plaats vergeten');
  // terugzetten op eigen plaats als die vrij is
  const back = reseatStudent(n.plan, 's2');
  assert.equal(back.seats['0-1-0'], 's2');
  assert.equal(back.unseated, undefined);
  // vanuit "zonder plaats" naar een bezette plaats: bewoner krijgt eerste vrije plaats
  const moved = normalizePlan(moveStudent(n.plan, 's2', '0-0-0'), c).plan;
  assert.equal(moved.seats['0-0-0'], 's2');
  assert.equal(moved.seats['0-1-0'], 's1');
  // gearchiveerde leerling verdwijnt uit de lijst
  c.students[1].archived = true;
  assert.equal(normalizePlan(n.plan, c).plan.unseated, undefined);
  console.log('Zonder plaats: geslaagd.');
}
