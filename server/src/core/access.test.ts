import { describe, expect, test } from 'vitest';
import { ROLES, type Role } from '../db/schema/index.ts';
import { can, pickContacts, type Capability, type Member } from './access.ts';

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

describe('the close contacts, and whoever hears an alarm first', () => {
  const off = (one: Member): Member => ({ ...one, offSince: new Date(0) });
  const [owner, first, second, elder] = [
    member('owner'),
    member('adult', 'first'),
    member('adult', 'second'),
    member('elder'),
  ];
  const picked = (person: Member, family: Member[], chosen: string[] = []) => {
    const { close, alarm } = pickContacts(person, family, chosen);
    return [close, alarm].map((people) => people.map(({ id }) => id).join());
  };

  test('are the same people as long as their apps are on', () => {
    const family = [owner, first, second, elder];
    expect(picked(elder, family)).toEqual(['owner', 'owner']);
    expect(picked(owner, family)).toEqual(['first', 'first']);
    expect(picked(elder, family, ['second', 'first'])).toEqual(['second,first', 'second,first']);
    // Whoever has left hears nothing any more.
    expect(picked(elder, family, ['gone'])).toEqual(['owner', 'owner']);
  });

  test('differ when nobody was chosen and the app of that one is off: somebody stands in, for the alarm alone', () => {
    expect(picked(elder, [off(owner), first, second, elder])).toEqual(['owner', 'first']);
    expect(picked(owner, [owner, off(first), second, elder])).toEqual(['first', 'second']);
    expect(picked(owner, [owner, off(first), elder])).toEqual(['first', 'elder']);
    expect(picked(elder, [off(owner), off(first), elder])).toEqual(['owner', 'owner']);
  });

  test('nobody stands in for people somebody has chosen', () => {
    expect(picked(elder, [owner, off(first), second, elder], ['first'])).toEqual(['first', 'first']);
  });
});
