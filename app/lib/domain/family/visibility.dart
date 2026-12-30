import 'package:fambrella/domain/family/member.dart';

// Who may see and change what about a person, from the two tables in
// `docs/FEATURES.md`, 21.
//
// The server decides: it leaves out what somebody may not see and refuses what they may
// not change. This is for the app to offer nothing that would be refused: no row, no
// button, no empty page.

/// Things of a person that not everybody in the family may see.
///
/// Trips, timers, questions, sirens and SOS are not here, because the server sends each
/// of them only to the people it is for. Places, calendar, lists, mood, battery and
/// state are for the whole family.
enum Private {
  /// Medicines and doses.
  meds,

  /// The health card.
  health,
  emergencyContacts,

  /// Safety settings and "Koruma durumu".
  safety,

  /// Who gets the silent SOS.
  silentRecipients,
}

/// Things of a person that not everybody may change.
enum Editable {
  /// Name, relation, photo, colour, big-button mode.
  profile,
  phone,
  role,
  meds,

  /// The health card.
  health,

  /// Safety settings and close contacts.
  safety,
  emergencyContacts,
}

bool canSee(Member viewer, Member subject, Private what) {
  if (viewer.id == subject.id) return true;
  final isAdmin = viewer.role.managesFamily;
  final isCaregiver = viewer.role == Role.caregiver;
  return switch (what) {
    Private.meds =>
      isAdmin || isCaregiver || subject.closeContactIds.contains(viewer.id),
    Private.health => isAdmin || isCaregiver,
    Private.emergencyContacts =>
      subject.role.isLookedAfter && (isAdmin || isCaregiver),
    Private.safety => isAdmin,
    Private.silentRecipients => false,
  };
}

bool canEdit(Member viewer, Member subject, Editable what) {
  if (what == Editable.role) return rolesFor(viewer, subject).isNotEmpty;
  if (viewer.id == subject.id) return true;
  final isAdmin = viewer.role.managesFamily;
  final isCaregiver = viewer.role == Role.caregiver;
  final isLookedAfter = subject.role.isLookedAfter;
  return switch (what) {
    Editable.profile || Editable.health => isAdmin,
    Editable.phone => isAdmin && (isLookedAfter || subject.userId == null),
    Editable.meds => isAdmin || isCaregiver,
    Editable.safety => isAdmin && isLookedAfter,
    Editable.emergencyContacts => isLookedAfter && (isAdmin || isCaregiver),
    Editable.role => false,
  };
}

/// The roles [viewer] may give to [subject]. `child` and `elder` give others power over
/// a person, so nobody but the person can choose them, and only as an adult. An elder
/// can go back alone, a child only through an admin. Only handing the family over
/// changes the owner's role.
Set<Role> rolesFor(Member viewer, Member subject) => {
  if (subject.role != Role.owner && viewer.role.managesFamily) ...const [
    Role.admin,
    Role.adult,
    Role.caregiver,
  ],
  if (viewer.id == subject.id)
    ...switch (subject.role) {
      Role.adult => const [Role.elder, Role.child],
      Role.elder => const [Role.adult],
      _ => const <Role>[],
    },
};
