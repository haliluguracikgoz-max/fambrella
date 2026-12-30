import '../support/app.dart';

/// The two tables of `docs/FEATURES.md`, 21, written once more by hand.
void main() {
  Member person(String id, Role role, {List<String> close = const []}) =>
      Member.fromJson({
        ...memberJson('elif'),
        'id': id,
        'role': role.wire,
        'closeContactIds': close,
      });

  /// For every role of the one who looks: a letter for every role of the other one, in
  /// the order owner, admin, adult, elder, child, caregiver.
  void expectTable(
    bool Function(Member viewer, Member subject) allowed,
    Map<Role, String> table,
  ) {
    for (final viewer in Role.values) {
      final row = [
        for (final subject in Role.values)
          allowed(person('me', viewer), person('other', subject)) ? 'x' : '-',
      ].join();
      expect(row, table[viewer], reason: '${viewer.name} looks');
    }
  }

  test('everybody sees and changes everything of their own', () {
    for (final role in Role.values) {
      final me = person('me', role);
      for (final what in Private.values) {
        expect(canSee(me, me, what), isTrue, reason: '$role $what');
      }
      for (final what in Editable.values.where((e) => e != Editable.role)) {
        expect(canEdit(me, me, what), isTrue, reason: '$role $what');
      }
    }
  });

  group('seeing', () {
    test('medicines', () {
      expectTable((v, s) => canSee(v, s, Private.meds), {
        Role.owner: 'xxxxxx',
        Role.admin: 'xxxxxx',
        Role.adult: '------',
        Role.elder: '------',
        Role.child: '------',
        Role.caregiver: 'xxxxxx',
      });
      expect(
        canSee(
          person('me', Role.child),
          person('other', Role.elder, close: ['me']),
          Private.meds,
        ),
        isTrue,
        reason: 'a close contact',
      );
      final standsIn = Member.fromJson({
        ...memberJson('elif'),
        'role': Role.elder.wire,
        'closeContactIds': const ['owner'],
        'alarmContactIds': const ['me'],
      });
      expect(
        canSee(person('me', Role.adult), standsIn, Private.meds),
        isFalse,
        reason: 'only stands in for one when there is an alarm',
      );
    });

    test('the health card, also not for close contacts', () {
      expectTable((v, s) => canSee(v, s, Private.health), {
        Role.owner: 'xxxxxx',
        Role.admin: 'xxxxxx',
        Role.adult: '------',
        Role.elder: '------',
        Role.child: '------',
        Role.caregiver: 'xxxxxx',
      });
      expect(
        canSee(
          person('me', Role.adult),
          person('other', Role.elder, close: ['me']),
          Private.health,
        ),
        isFalse,
      );
    });

    test('emergency contacts of children and elders', () {
      expectTable((v, s) => canSee(v, s, Private.emergencyContacts), {
        Role.owner: '---xx-',
        Role.admin: '---xx-',
        Role.adult: '------',
        Role.elder: '------',
        Role.child: '------',
        Role.caregiver: '---xx-',
      });
    });

    test('safety settings', () {
      expectTable((v, s) => canSee(v, s, Private.safety), {
        Role.owner: 'xxxxxx',
        Role.admin: 'xxxxxx',
        Role.adult: '------',
        Role.elder: '------',
        Role.child: '------',
        Role.caregiver: '------',
      });
    });

    test('nobody else sees who gets the silent SOS', () {
      expectTable((v, s) => canSee(v, s, Private.silentRecipients), {
        for (final role in Role.values) role: '------',
      });
    });
  });

  group('changing', () {
    test('safety settings, only of children and elders', () {
      expectTable((v, s) => canEdit(v, s, Editable.safety), {
        Role.owner: '---xx-',
        Role.admin: '---xx-',
        Role.adult: '------',
        Role.elder: '------',
        Role.child: '------',
        Role.caregiver: '------',
      });
    });

    test('medicines, also as a caregiver', () {
      expectTable((v, s) => canEdit(v, s, Editable.meds), {
        Role.owner: 'xxxxxx',
        Role.admin: 'xxxxxx',
        Role.adult: '------',
        Role.elder: '------',
        Role.child: '------',
        Role.caregiver: 'xxxxxx',
      });
    });

    test('the health card, not as a caregiver', () {
      expectTable((v, s) => canEdit(v, s, Editable.health), {
        Role.owner: 'xxxxxx',
        Role.admin: 'xxxxxx',
        Role.adult: '------',
        Role.elder: '------',
        Role.child: '------',
        Role.caregiver: '------',
      });
    });

    test('emergency contacts of children and elders', () {
      expectTable((v, s) => canEdit(v, s, Editable.emergencyContacts), {
        Role.owner: '---xx-',
        Role.admin: '---xx-',
        Role.adult: '------',
        Role.elder: '------',
        Role.child: '------',
        Role.caregiver: '---xx-',
      });
    });

    test('the phone number, also of somebody without an account', () {
      expectTable((v, s) => canEdit(v, s, Editable.phone), {
        Role.owner: '---xx-',
        Role.admin: '---xx-',
        Role.adult: '------',
        Role.elder: '------',
        Role.child: '------',
        Role.caregiver: '------',
      });
      final invited = Member.fromJson(invitedJson('Elif'));
      expect(
        canEdit(person('me', Role.admin), invited, Editable.phone),
        isTrue,
      );
    });
  });

  group('roles', () {
    const given = {Role.admin, Role.adult, Role.caregiver};

    test('an admin gives those without power over others', () {
      for (final role in Role.values.where((r) => r != Role.owner)) {
        expect(
          rolesFor(person('me', Role.admin), person('other', role)),
          given,
          reason: role.name,
        );
      }
    });

    test('nobody makes somebody else a child or an elder', () {
      for (final viewer in Role.values) {
        for (final subject in Role.values) {
          final roles = rolesFor(person('me', viewer), person('o', subject));
          expect(roles, isNot(contains(Role.child)));
          expect(roles, isNot(contains(Role.elder)));
          expect(roles, isNot(contains(Role.owner)));
        }
      }
    });

    test('what somebody may choose alone', () {
      Set<Role> own(Role role) =>
          rolesFor(person('me', role), person('me', role));
      expect(own(Role.adult), {Role.elder, Role.child});
      expect(own(Role.elder), {Role.adult});
      expect(own(Role.child), isEmpty);
      expect(own(Role.caregiver), isEmpty);
      expect(own(Role.owner), isEmpty);
      expect(own(Role.admin), given);
    });
  });

  test('children do not ring each other', () {
    FamilyState as(String id) => FamilyState.fromJson(familyJson(me: id));
    expect(as('zeynep').canRingSiren(as('zeynep').member('can')!), isFalse);
    expect(as('zeynep').canRingSiren(as('zeynep').member('nermin')!), isTrue);
    expect(as('nermin').canRingSiren(as('nermin').member('can')!), isTrue);
    expect(as('ayse').canRingSiren(as('ayse').me), isFalse);
    final invited = FamilyState.fromJson(
      familyJson(invited: [invitedJson('Elif')]),
    );
    expect(invited.canRingSiren(invited.members.last), isFalse);
  });
}
