import type { Employee, Role } from './people';

export type ManagerId = number | 'player';

export function managementSpan(role: Role) {
  return role === 'FrontlineManager' ? 7 : role === 'RegionalVP' ? 6 : 0;
}

function canReportTo(role: Role, lead: Role) {
  return role === 'FrontlineManager' ? lead === 'RegionalVP'
    : role !== 'RegionalVP' && lead === 'FrontlineManager';
}

export function reportingError(employee: Employee, managerId: ManagerId, roster: ReadonlyMap<number, Employee>): string | null {
  if (managerId === 'player') return null;
  if (managerId === employee.id) return 'An employee cannot manage themselves.';
  const manager = roster.get(managerId);
  if (!manager) return 'The selected manager is not on the roster.';
  const visited = new Set<ManagerId>([employee.id]);
  let ancestor: ManagerId = managerId;
  while (ancestor !== 'player') {
    if (visited.has(ancestor)) return 'This reporting edit creates a cycle.';
    visited.add(ancestor);
    const node = roster.get(ancestor);
    if (!node) return 'The selected manager has a missing reporting lead.';
    ancestor = node.managerId;
  }
  if (employee.role === 'RegionalVP') return 'Regional VPs report directly to the CRO.';
  if (!canReportTo(employee.role, manager.role)) {
    return employee.role === 'FrontlineManager' ? 'Frontline managers report to the CRO or a regional VP.'
      : 'Individual contributors report to the CRO or a frontline manager.';
  }
  return null;
}

export function repairReporting(employees: Employee[]) {
  const roster = new Map(employees.map((employee) => [employee.id, employee]));
  let reparented = 0;
  const repaired = employees.map((employee): Employee => {
    if (employee.managerId === 'player') return employee;
    const manager = roster.get(employee.managerId);
    if (manager && canReportTo(employee.role, manager.role)) return employee;
    reparented++;
    return { ...employee, managerId: 'player' };
  });
  return { employees: repaired, reparented };
}

export function ramp(employee: Employee, quarter: number) {
  if (employee.roleStartQuarter === 0) return 1;
  return Math.min(1, (quarter - employee.roleStartQuarter + (employee.role === 'AE' ? 1 : 2)) / 4);
}

export function organization(employees: Employee[], quarter: number) {
  const reports = new Map<ManagerId, Employee[]>();
  for (const employee of employees) {
    const children = reports.get(employee.managerId) ?? [];
    children.push(employee);
    reports.set(employee.managerId, children);
  }
  const node = (id: ManagerId, span: number, skill: number) => {
    const children = reports.get(id) ?? [];
    const load = children.length / span;
    return { span, children, coaching: skill * Math.min(1, span / Math.max(1, children.length)), overload: Math.max(0, load - 1) };
  };
  const leaders = new Map<ManagerId, ReturnType<typeof node>>([['player', node('player', 5, 0.65)]]);
  for (const employee of employees) {
    const span = managementSpan(employee.role);
    if (span) leaders.set(employee.id, node(employee.id, span, employee.attributes.coaching * ramp(employee, quarter)));
  }
  const roster = new Map(employees.map((employee) => [employee.id, employee]));
  function coachingFor(employee: Employee) {
    const lead = leaders.get(employee.managerId) ?? leaders.get('player')!;
    const manager = employee.managerId === 'player' ? undefined : roster.get(employee.managerId);
    const vp = manager && manager.managerId !== 'player' ? leaders.get(manager.managerId) : undefined;
    return {
      coaching: employee.role === 'AE' && vp ? 0.8 * lead.coaching + 0.2 * vp.coaching : lead.coaching,
      overload: lead.overload,
    };
  }
  function averageCoaching(team: Employee[]) {
    return team.length ? team.reduce((sum, employee) => sum + coachingFor(employee).coaching, 0) / team.length : null;
  }
  return { leaders, coachingFor, averageCoaching };
}
