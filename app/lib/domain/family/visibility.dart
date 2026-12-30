import 'package:fambrella/domain/family/member.dart';

/// Things of a person that not everybody in the family may see.
enum Private {
  /// Medicines and doses.
  meds,

  /// Health card and emergency contacts.
  health,

  /// Safety settings and "Koruma durumu".
  safety,

  /// Who gets the silent SOS.
  silentRecipients,
}

/// Who may see what, from the second table in `docs/FEATURES.md`, 21.
///
/// The server decides and simply leaves out what somebody may not see. This is for the
/// app to offer nothing that would be refused: no row, no button, no empty page. Trips,
/// timers, questions, sirens and SOS are not here, because the server sends each of
/// them only to the people it is for. Places, calendar, lists, mood, battery and state
/// are for the whole family.
bool canSee(Member viewer, Member subject, Private what) {
  if (viewer.id == subject.id) return true;
  final isAdmin = viewer.role.managesFamily;
  final isCaregiver = viewer.role == Role.caregiver;
  return switch (what) {
    Private.meds =>
      isAdmin || isCaregiver || subject.closeContactIds.contains(viewer.id),
    Private.health => isAdmin || isCaregiver,
    Private.safety => isAdmin,
    Private.silentRecipients => false,
  };
}
