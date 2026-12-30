import 'dart:io';

import 'package:fambrella/core/open_outside.dart';
import 'package:fambrella/core/ui/ui.dart';
import 'package:fambrella/domain/domain.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Whether this person is 13 to 17. Then a year is paid once: a parent can approve that
/// in the store, but no subscription.
final paysOnceProvider = Provider<bool>((ref) {
  final session = ref.watch(sessionProvider);
  final memberships = session is SignedIn ? session.memberships : null;
  return memberships?.any((family) => family.role == Role.child) ?? false;
});

extension SubscriptionWords on Licence {
  /// "Ücretsiz, son gün 5 Ocak", "30 Aralık 2027 günü yenilenir". Null while there is no
  /// date to name.
  String? stateIn(L10n l10n, FbFormat format) => switch (comingEnd) {
    null => null,
    final end when state == LicenceState.trial => l10n.licenceTrialTitle(
      date: format.date(end),
    ),
    final end when kind == LicenceKind.year => l10n.licenceOnceEnds(
      date: format.fullDate(end),
    ),
    final end when renews => l10n.licenceActiveLine(date: format.fullDate(end)),
    final end => l10n.licenceEndsLine(date: format.fullDate(end)),
  };

  /// The same as short as a row needs it: "Ödendi, son gün 5 Ocak 2028".
  String? shortStateIn(L10n l10n, FbFormat format) => switch (comingEnd) {
    final end? when kind == LicenceKind.year && state == LicenceState.active =>
      l10n.licenceOncePaid(date: format.fullDate(end)),
    _ => stateIn(l10n, format),
  };
}

/// Opens the page of the store on which the person changes and cancels the subscription.
/// We cannot do either for anybody.
Future<void> manageSubscription(BuildContext context, WidgetRef ref) async {
  final store =
      ref.read(licenceProvider)?.store ??
      (Platform.isIOS ? LicenceStore.app : LicenceStore.play);
  final page = switch (store) {
    LicenceStore.play => Uri.https(
      'play.google.com',
      '/store/account/subscriptions',
      {'sku': 'fambrella_yearly', 'package': 'online.fambrella.app'},
    ),
    LicenceStore.app => Uri.https('apps.apple.com', '/account/subscriptions'),
  };
  final isOpen = await ref.read(openOutsideProvider)(page);
  if (!isOpen && context.mounted) {
    showFbToast(context, context.l10n.licenceSilent);
  }
}
