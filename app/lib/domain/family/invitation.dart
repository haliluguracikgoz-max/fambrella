import 'dart:async';

import 'package:fambrella/core/api/api_error.dart';
import 'package:fambrella/core/api/json.dart';
import 'package:fambrella/core/fb_build.dart';
import 'package:fambrella/core/l10n/l10n.dart';
import 'package:fambrella/core/services.dart';
import 'package:fambrella/core/storage/settings_store.dart';
import 'package:fambrella/domain/family/member.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// All that an invitation tells before somebody joins.
@immutable
class Invitation {
  const Invitation({
    required this.familyName,
    required this.inviterName,
    required this.role,
    this.memberName,
  });

  factory Invitation.fromJson(Json json) => Invitation(
    familyName: json.str('familyName'),
    inviterName: json.str('inviterName'),
    role: json.choice('role', Role.values, or: Role.adult),
    memberName: json.strOrNull('memberName'),
  );

  final String familyName;
  final String inviterName;

  /// As what the person is asked in.
  final Role role;

  /// How the family calls the person, when the inviter wrote it down.
  final String? memberName;

  /// The server does not say which colour the inviter has in the family.
  static const inviterColor = 2;

  String get inviterFirstName => inviterName.trim().split(RegExp(r'\s+')).first;

  /// "Ayşe seni davet ediyor"
  String title(FbFormat format) =>
      format.l10n.coreInviteTitle(name: format.isolate(inviterFirstName));

  /// "Bizimkiler ailesine, aile büyüğü olarak"
  String line(FbFormat format) => format.l10n.coreInviteLine(
    family: format.isolate(inSentence(familyName, format.l10n)),
    // Without health nobody is paid to care, somebody only helps.
    role: role == Role.caregiver && !FbBuild.health ? 'helper' : role.name,
  );

  /// Many call their family "Yılmaz Ailesi", and the sentences have the word already.
  static String inSentence(String familyName, L10n l10n) =>
      l10n.localeName == 'tr'
      ? familyName.replaceFirst(_family, '')
      : familyName;

  static final _family = RegExp(r'\s+a[iİ]les[iİ]$', caseSensitive: false);
}

/// Null for an invitation that was used, withdrawn or has run out. The server does not
/// say which of them.
final invitationProvider = FutureProvider.autoDispose
    .family<Invitation?, String>((ref, code) async {
      try {
        final json =
            await ref.watch(apiProvider).public('GET', '/invites/$code')
                as Json;
        return json.flag('valid') ? Invitation.fromJson(json) : null;
      } on ApiError catch (e) {
        // A code that cannot be one.
        if (e.code == ApiErrorCode.invalidRequest) return null;
        rethrow;
      }
    });

/// The code of an invitation that waits until its person has signed in and said a name.
/// It stays on the phone, because many close the app meanwhile to look for the mail.
final keptInviteProvider = NotifierProvider<KeptInvite, String?>(
  KeptInvite.new,
);

class KeptInvite extends Notifier<String?> {
  static const _key = 'app.invite';

  @override
  String? build() => ref.read(settingsStoreProvider)[_key];

  void keep(String code) => _set(code.toUpperCase());

  /// Accepted, declined or no longer valid.
  void forget() => _set(null);

  void _set(String? code) {
    if (code == state) return;
    state = code;
    unawaited(ref.read(settingsStoreProvider).set(_key, code));
  }
}
