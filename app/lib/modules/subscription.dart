import 'dart:io';

import 'package:fambrella/core/open_outside.dart';
import 'package:fambrella/core/ui/ui.dart';
import 'package:fambrella/domain/domain.dart';
import 'package:flutter/widgets.dart';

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
