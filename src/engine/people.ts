import { assumptions } from './assumptions';
import type { Assumptions } from './assumptions';
import { isRecord } from './company';
import type { Opportunity } from './game';
import { organization, ramp, repairReporting, reportingError } from './organization';
import type { ManagerId } from './organization';
import { isRegion, openingHubs, regional } from './regions';
import type { Hub, Region } from './regions';

export { ramp } from './organization';

export const roles = {
  AE: ['Account executive', 180, 180, 'selling', 3],
  SDR: ['Sales development rep', 75, 35, 'execution', 2],
  SE: ['Sales engineer', 190, 40, 'technical', 2],
  FrontlineManager: ['Frontline manager', 220, 120, 'coaching', 1],
  RegionalVP: ['Regional VP', 260, 180, 'coaching', 1],
  Enablement: ['Enablement', 145, 15, 'execution', 1],
  Marketing: ['Marketing', 150, 25, 'execution', 1],
  RevOps: ['Revenue operations', 155, 15, 'execution', 1],
  CSM: ['Customer success manager', 135, 25, 'execution', 2],
  FDE: ['Forward-deployed engineer', 205, 20, 'technical', 1],
} as const;
export type Role = keyof typeof roles;
export const territories = {
  core: 'North America · Core', midmarket: 'North America · Mid-market', enterprise: 'North America · Enterprise', strategic: 'North America · Strategic',
  'EMEA:midmarket': 'EMEA · Mid-market', 'EMEA:enterprise': 'EMEA · Enterprise', 'EMEA:strategic': 'EMEA · Strategic',
  'APAC:midmarket': 'APAC · Mid-market', 'APAC:enterprise': 'APAC · Enterprise', 'APAC:strategic': 'APAC · Strategic',
} as const;
export type Territory = keyof typeof territories;
export const territoryRegion = (territory: Territory | null | undefined): Region =>
  territory?.startsWith('EMEA:') ? 'EMEA' : territory?.startsWith('APAC:') ? 'APAC' : 'NA';
export const workRegion = (person: Profile): Region => person.region ?? 'NA';
export const coverageRegion = (employee: Employee): Region => employee.territory ? territoryRegion(employee.territory) : workRegion(employee);
const skills = ['selling', 'technical', 'coaching', 'execution', 'domain', 'resilience', 'potential', 'variability'] as const;
type Attribute = typeof skills[number];
export interface Compensation { baseAnnual: number; variableAnnual: number }
export interface Profile {
  id: number; name: string; role: Role; location: string; experience: number;
  region?: Region;
  domain: string; attributes: Record<Attribute, number>;
}
export interface Candidate extends Profile { expectedComp: Compensation; availableThrough: number }
export interface Employee extends Profile {
  comp: Compensation; hiredQuarter: number; roleStartQuarter: number; territory: Territory | null; morale: number;
  managerId: ManagerId;
}
export type PersonnelAction =
  | { kind: 'hire'; id: number; comp: Compensation }
  | { kind: 'fire'; id: number }
  | { kind: 'promote'; id: number; comp: Compensation }
  | { kind: 'comp'; id: number; comp: Compensation }
  | { kind: 'report'; id: number; managerId: ManagerId }
  | { kind: 'assign'; id: number; territory: Territory | null };

export const benchmark = (role: Role, region: Region = 'NA'): Compensation => ({
  baseAnnual: Math.round(roles[role][1] * 100_000 * regional[region].pay),
  variableAnnual: Math.round(roles[role][2] * 100_000 * regional[region].pay),
});
const ote = (comp: Compensation) => comp.baseAnnual + comp.variableAnnual;
export const promotion = (role: Role): Role | undefined => role === 'AE' ? 'FrontlineManager' : role === 'FrontlineManager' ? 'RegionalVP' : undefined;
const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const has = <T extends object>(values: T, key: unknown): key is keyof T => typeof key === 'string' && Object.hasOwn(values, key);
const integer = (n: unknown, low: number, high: number): n is number => typeof n === 'number' && Number.isInteger(n) && n >= low && n <= high;
const rate = (n: unknown): n is number => typeof n === 'number' && n >= 0 && n <= 1;
const validComp = (comp: unknown): comp is Compensation => isRecord(comp) && integer(comp.baseAnnual, 1, 1_000_000_000) && integer(comp.variableAnnual, 0, 1_000_000_000);
const territoryValue = (value: unknown): value is Territory | null => value === null || has(territories, value);
const managerValue = (value: unknown): value is ManagerId => value === 'player' || integer(value, 0, 2199);

const given = ['Avery', 'Emery', 'Jordan', 'Kai', 'Morgan', 'Quinn', 'Rowan', 'Sage', 'Taylor', 'Blair', 'Drew', 'Kit', 'Riley', 'Shay', 'Ellis'];
const family = ['Ashford', 'Benton', 'Clarke', 'Darrow', 'Emberly', 'Finch', 'Grove', 'Hartwell', 'Ives', 'Jensen', 'Keene', 'Linden', 'Marlow', 'North', 'Vale'];
const locations = {
  NA: ['New York', 'Austin', 'Seattle', 'Toronto', 'Chicago', 'Denver', 'Boston'],
  EMEA: ['London', 'Dublin', 'Berlin', 'Amsterdam', 'Paris', 'Dubai'],
  APAC: ['Singapore', 'Sydney', 'Tokyo', 'Seoul', 'Bengaluru', 'Hong Kong'],
};
const domains = ['Enterprise software', 'Financial services', 'Healthcare', 'Data infrastructure'];
function pick<T>(values: T[], draw: () => number) { return values[Math.min(values.length - 1, Math.floor(draw() * values.length))]; }
function triangular(draw: () => number, min: number, mode: number, max: number) {
  const u = draw();
  return u < (mode - min) / (max - min) ? min + Math.sqrt(u * (max - min) * (mode - min))
    : max - Math.sqrt((1 - u) * (max - min) * (max - mode));
}
function profile(id: number, role: Role, draw: () => number, region: Region = 'NA'): Profile {
  const name = `${pick(given, draw)} ${pick(family, draw)}`;
  const location = pick(locations[region], draw);
  const domain = pick(domains, draw);
  const experience = 1 + Math.floor(draw() * 20);
  const attributes = Object.fromEntries(skills.map((skill) => [skill, skill === 'potential'
    ? triangular(draw, 0.25, 0.60, 0.95) : skill === 'variability' ? 0.05 + draw() * 0.20
    : skill === roles[role][3] ? triangular(draw, 0.35, 0.60, 0.95) : triangular(draw, 0.15, 0.50, 0.85)])) as Profile['attributes'];
  return { id, role, name, location, domain, experience, attributes, ...(region !== 'NA' && { region }) };
}
export function recruit(quarter: number, draw: () => number, hubs: Hub[] = []): Candidate[] {
  let id = quarter * 100;
  const taken = new Set<string>();
  const catalog = (region: Region, count: (role: Role) => number) => (Object.keys(roles) as Role[]).flatMap((role) => Array.from({ length: count(role) }, () => {
    let person = profile(id++, role, draw, region);
    if (taken.has(person.name)) person = { ...person, name: `${person.name} · ${person.id}` };
    taken.add(person.name);
    const rate = (0.85 + 0.025 * person.experience) * (0.95 + 0.10 * draw());
    const { baseAnnual, variableAnnual } = benchmark(role, region);
    return { ...person, availableThrough: quarter, expectedComp: { baseAnnual: Math.round(baseAnnual * rate), variableAnnual: Math.round(variableAnnual * rate) } };
  }));
  return [...catalog('NA', (role) => roles[role][4]), ...hubs.filter(({ region }) => region !== 'NA')
    .flatMap(({ region, opensQuarter }) => catalog(region, (role) => opensQuarter <= quarter || ['AE', 'SE', 'CSM'].includes(role) ? 1 : 0))];
}

export function openingRoster(config: Assumptions): Employee[] {
  const openingRoles: Role[] = [...Array.from({ length: config.reps }, () => 'AE' as const), 'SE', 'CSM'];
  return openingRoles.map((role, id) => ({
    ...profile(id, role, () => 0.5), name: `${given[id % given.length]} ${family[id % family.length]}`,
    attributes: { selling: 0.60, technical: 0.75, coaching: 0.65, execution: 0.60, domain: 0.60, resilience: 0.50, potential: 0.60, variability: config.repVariability },
    comp: benchmark(role), hiredQuarter: 0, roleStartQuarter: 0, territory: 'core', morale: 0.75, managerId: 'player',
  }));
}

export function isPersonnelAction(value: unknown): value is PersonnelAction {
  if (!isRecord(value) || !integer(value.id, 0, 2199)) return false;
  if (value.kind === 'hire' || value.kind === 'promote' || value.kind === 'comp') return validComp(value.comp);
  if (value.kind === 'report') return managerValue(value.managerId);
  return value.kind === 'fire' || (value.kind === 'assign' && territoryValue(value.territory));
}

function isProfile(value: unknown): value is Record<string, unknown> {
  return isRecord(value) && integer(value.id, 0, 2199) && has(roles, value.role)
    && (value.region === undefined || isRegion(value.region))
    && [value.name, value.location, value.domain].every((text) => typeof text === 'string' && text.length > 0 && text.length <= 100)
    && integer(value.experience, 1, 20) && isRecord(value.attributes) && skills.every((skill) => rate((value.attributes as Record<string, unknown>)[skill]));
}

export function isEmployee(value: unknown, quarter: number): value is Employee {
  return isProfile(value) && validComp(value.comp) && integer(value.hiredQuarter, 0, quarter)
    && integer(value.roleStartQuarter, value.hiredQuarter, quarter) && rate(value.morale)
    && territoryValue(value.territory) && managerValue(value.managerId);
}

export function isCandidate(value: unknown, quarter: number): value is Candidate {
  return isProfile(value) && validComp(value.expectedComp) && value.availableThrough === quarter
    && integer(value.id, quarter * 100, quarter * 100 + 99);
}

export function preparePersonnel(roster: Employee[], candidates: Candidate[], actions: PersonnelAction[], quarter: number, hubs: Hub[] = openingHubs()):
  { employees: Employee[]; fired: Employee[]; transferred: Set<number>; reparented: number } | { error: string } {
  const employees = new Map(roster.map((employee) => [employee.id, employee]));
  const fired: Employee[] = [];
  const transferred = new Set<number>();
  const applied = new Set<string>();
  let reparented = 0;
  function repair() {
    const result = repairReporting([...employees.values()]);
    reparented += result.reparented;
    for (const entry of result.employees) employees.set(entry.id, entry);
  }
  for (const action of actions) {
    if (!isPersonnelAction(action)) return { error: 'Invalid personnel action.' } as const;
    const key = `${action.kind}:${action.id}`;
    if (applied.has(key)) return { error: 'This personnel action is already queued.' } as const;
    applied.add(key);
    const employee = employees.get(action.id);
    if (action.kind === 'hire') {
      const candidate = candidates.find(({ id, availableThrough }) => id === action.id && availableThrough === quarter);
      if (!candidate || employee) return { error: 'This candidate is unavailable or expired.' } as const;
      if (ote(action.comp) < Math.ceil(0.9 * ote(candidate.expectedComp))) return { error: 'Offer at least 90% of expected total compensation.' } as const;
      const { availableThrough: hiredQuarter, expectedComp, ...person } = candidate;
      if (!validComp(expectedComp)) return { error: 'Invalid candidate compensation.' } as const;
      const region = workRegion(person);
      employees.set(action.id, { ...person, hiredQuarter, roleStartQuarter: quarter, territory: region === 'NA' ? 'core'
        : person.role === 'AE' ? `${region}:enterprise` : null, comp: action.comp, morale: 0.75, managerId: 'player' });
      continue;
    }
    if (!employee) return { error: 'This employee is not on the roster.' } as const;
    if (action.kind === 'fire') {
      if (employee.hiredQuarter === quarter) return { error: 'Remove the pending hire instead of firing a new hire.' } as const;
      fired.push(employee);
      employees.delete(action.id);
      repair();
    } else if (action.kind === 'promote') {
      const role = promotion(employee.role);
      if (!role || ote(action.comp) < ote(employee.comp)) return { error: 'This promotion is not available or reduces total pay.' } as const;
      employees.set(action.id, { ...employee, role, comp: action.comp, roleStartQuarter: quarter });
      repair();
    } else if (action.kind === 'comp') {
      employees.set(action.id, { ...employee, comp: action.comp });
    } else if (action.kind === 'report') {
      const error = reportingError(employee, action.managerId, employees);
      if (error) return { error };
      employees.set(action.id, { ...employee, managerId: action.managerId });
    } else {
      if (employee.role !== 'AE') return { error: 'Only account executives own territories.' } as const;
      if (action.territory && !hubs.some(({ region }) => region === territoryRegion(action.territory))) {
        return { error: 'Commit the destination hub before assigning its territories.' } as const;
      }
      if (employee.territory !== action.territory) transferred.add(action.id);
      employees.set(action.id, { ...employee, territory: action.territory });
    }
  }
  return { employees: [...employees.values()], fired, transferred, reparented };
}

export const assignedAes = (employees: Employee[]) => employees.filter(({ role, territory }) => role === 'AE' && territory !== null);

export function assignPipeline(opportunities: Opportunity[], before: Employee[], after: Employee[]) {
  const prior = new Map(assignedAes(before).map((employee) => [employee.id, employee.territory]));
  const assigned = assignedAes(after);
  const current = new Map(assigned.map((employee) => [employee.id, employee.territory]));
  const load = new Map(assigned.map((employee) => [employee.id, 0]));
  for (const deal of opportunities) {
    if (current.has(deal.rep) && current.get(deal.rep) === prior.get(deal.rep)) load.set(deal.rep, load.get(deal.rep)! + deal.estimatedArr);
  }
  return opportunities.flatMap((deal) => {
    const old = prior.get(deal.rep);
    if (current.has(deal.rep) && current.get(deal.rep) === old) return [deal];
    const backup = assigned.filter((employee) => employee.territory === old)
      .sort((a, b) => load.get(a.id)! - load.get(b.id)! || a.id - b.id)[0];
    if (!backup) return [];
    load.set(backup.id, load.get(backup.id)! + deal.estimatedArr);
    return [{ ...deal, rep: backup.id }];
  });
}

export function personnelEffects(employees: Employee[], quarter: number, openingArr: number, config: Assumptions = assumptions) {
  const aEs = assignedAes(employees);
  const effect = (role: Role, skill?: Attribute) => employees.filter((employee) => employee.role === role)
    .reduce((sum, employee) => sum + ramp(employee, quarter) * (skill ? employee.attributes[skill] : 1), 0);
  const quota = aEs.reduce((sum, employee) => sum + config.annualQuota / 4 * ramp(employee, quarter), 0);
  const technical = Math.min(1, (effect('SE', 'technical') + 0.5 * effect('FDE', 'technical')) / 0.75 * 4 / Math.max(1, aEs.length));
  const enablement = Math.min(1, effect('Enablement', 'execution') / Math.max(1, aEs.length / 6));
  const pipeline = 1 + Math.min(0.5, 0.15 * effect('SDR', 'execution') + 0.10 * effect('Marketing', 'execution') + 0.08 * effect('RevOps', 'execution'));
  const csm = openingArr ? Math.min(1, effect('CSM') * 500_000_000 / openingArr) : 0;
  const fde = openingArr ? Math.min(1, effect('FDE') * 1_000_000_000 / openingArr) : 0;
  return { aEs, quota, technical, enablement, pipeline, csm, fde };
}

export function updatePeople(employees: Employee[], quarter: number, teamAttainment: number | null, individual: Map<number, number>, draw: () => number, regionalAttainment?: Record<Region, number | null>, retainedId?: number | null) {
  const departures: Employee[] = [];
  const org = organization(employees, quarter);
  const remaining = employees.flatMap((employee) => {
    const attainment = clamp(employee.role === 'AE' ? individual.get(employee.id) ?? 1
      : (regionalAttainment ? regionalAttainment[coverageRegion(employee)] : teamAttainment) ?? 1, 0, 2);
    const pay = clamp(ote(employee.comp) / ote(benchmark(employee.role, workRegion(employee))), 0.5, 1.5);
    const { coaching, overload } = org.coachingFor(employee);
    const morale = clamp(employee.morale + 0.08 * (attainment - 1) + 0.06 * (coaching - 0.65)
      - 0.05 * overload + 0.12 * (pay - 1) + (employee.id === retainedId ? 0.15 : 0), 0, 1);
    const chance = clamp(0.02 + 0.20 * (0.65 - morale) + 0.10 * (1 - pay) + 0.04 * (0.5 - employee.attributes.resilience), 0.005, 0.35);
    const skill = roles[employee.role][3];
    const attributes = ramp(employee, quarter) >= 1
      ? { ...employee.attributes, [skill]: Math.min(1, employee.attributes[skill] + 0.02 * employee.attributes.potential * coaching) }
      : employee.attributes;
    const updated = { ...employee, morale, attributes };
    if (draw() < chance) {
      departures.push(updated);
      return [];
    }
    return [updated];
  });
  const repaired = repairReporting(remaining);
  return { remaining: repaired.employees, departures, reparented: repaired.reparented };
}
