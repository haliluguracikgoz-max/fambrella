import 'package:fambrella/core/native/native.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// Writes into the log of a debug build that something happens now. Every line there
/// carries the time to the millisecond.
void debugTime(String what) {
  if (kDebugMode) debugPrint('fb-time: $what');
}

/// Says in the log of a debug build when the page of the own SOS shows something new.
/// How long somebody in danger waits for "Ailene ulaştı" is the most important number of
/// this app, and `tool/phone.sh` can only measure what the phone says.
class SosTimes extends ProviderObserver {
  String? _last;

  @override
  void didUpdateProvider(
    ProviderBase<Object?> provider,
    Object? previousValue,
    Object? newValue,
    ProviderContainer container,
  ) {
    if (provider != ownSosProvider) return;
    if (newValue is! AsyncValue<SosProgress?>) return;
    final sos = newValue.valueOrNull;
    // Of a silent one there is no trace, here neither.
    if (sos == null || sos.kind == SosKind.silent) return;
    final news =
        'page shows ${sos.stage.name}, reached ${sos.reached.length}, '
        'seen ${sos.seen.length}, coming ${sos.coming.length}';
    if (news == _last) return;
    _last = news;
    WidgetsBinding.instance.addPostFrameCallback((_) => debugTime(news));
  }
}
