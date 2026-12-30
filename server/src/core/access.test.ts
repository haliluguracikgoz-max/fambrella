import { describe, expect, test } from 'vitest';
import { ROLES, type Role } from '../db/schema/index.ts';
import { can, type Capability, type Member } from './access.ts';

const member = (role: Role, id: string = role): Member => ({
  id,
  familyId: 'family',
  userId: id,
  displayName: id,
  relation: null,
  role,
  colorIndex: 0,
  phone: null,
  simpleMode: false,
  joinedAt: new Date(0),
  hasLeft: false,
  suspended: false,
  offSince: null,
  lang: 'tr',
  timezone: 'Europe/Istanbul',
  photoId: null,
});
/** Who may do it to somebody in this role, other than that person. */
const who = (what: Capability, target: Role) =>
  ROLES.filter((role) => can(member(role, 'me'), what, member(target, 'other')));

describe('others', () => {
  test('have power over the safety of a child or an elder, and of nobody else', () => {
    for (const target of ['child', 'elder'] as const) {
      expect(who('safety.edit', target)).toEqual(['owner', 'admin']);
      expect(who('contacts.edit', target)).toEqual(['owner', 'admin']);
      expect(who('emergencyContacts.edit', target)).toEqual(['owner', 'admin', 'caregiver']);
    }
    for (const target of ['owner', 'admin', 'adult', 'caregiver'] as const) {
      for (const what of ['safety.edit', 'contacts.edit', 'emergencyContacts.edit'] as const) {
        expect(who(what, target)).toEqual([]);
      }
      expect(who('safety.see', target)).toEqual(['owner', 'admin']);
    }
  });

  test('may look after the medicines of everybody', () => {
    for (const target of ROLES) {
      expect(who('meds.edit', target)).toEqual(['owner', 'admin', 'caregiver']);
      expect(who('health.see', target)).toEqual(['owner', 'admin', 'caregiver']);
      expect(who('health.edit', target)).toEqual(['owner', 'admin']);
    }
  });

  test('may ring everybody, but a child no other child, and nobody themselves', () => {
    expect(who('siren.send', 'child')).toEqual(ROLES.filter((role) => role !== 'child'));
    expect(who('siren.send', 'adult')).toEqual([...ROLES]);
    for (const role of ROLES) expect(can(member(role), 'siren.send', member(role))).toBe(false);
  });
});

test('one’s own things belong to everybody, whatever the role', () => {
  const own = [
    'meds.edit',
    'health.see',
    'health.edit',
    'safety.see',
    'safety.edit',
    'contacts.edit',
    'emergencyContacts.edit',
    'calendar.edit',
  ] as const;
  for (const role of ROLES) for (const what of own) expect(can(member(role), what, member(role))).toBe(true);
});

test('the family itself is run by the owner and the admins', () => {
  const may = (what: Capability) => ROLES.filter((role) => can(member(role), what));
  expect(may('family.manage')).toEqual(['owner', 'admin']);
  expect(may('places.edit')).toEqual(['owner', 'admin', 'adult']);
});
