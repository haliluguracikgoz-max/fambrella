import 'dart:async';

import 'package:fambrella/modules/modules.dart';

/// Whoever is taken out of a family, or whose family is deleted, may have the app open.
/// All it hears is that the server does not know this family any more. Then it asks which
/// ones there are, and everything else follows from the answer.
final goneFamilyProvider = Provider.autoDispose<void>((ref) {
  ref.keepAlive();
  if (ref.watch(activeFamilyProvider) == null) return;
  ref.listen(familyProvider, (_, family) {
    if (family case AsyncError(error: ApiError(isGone: true))) {
      unawaited(quietly(ref.read(sessionProvider.notifier).reload));
    }
  });
});
