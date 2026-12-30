import 'package:fambrella/features/mood/data/mood_providers.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Says it, on whatever page, when the server did not take a mood.
Widget? tellRefusedMoods(BuildContext context, WidgetRef ref) {
  ref.listen(refusedMoodsProvider, (_, refused) {
    final error = refused.valueOrNull;
    if (error != null) showFbToast(context, error.text(context.l10n));
  });
  return null;
}
