import 'package:clock/clock.dart';
import 'package:fambrella/app/app.dart';
import 'package:fambrella/app/start.dart';
import 'package:fambrella/core/config.dart';
import 'package:fambrella/core/debug_time.dart';
import 'package:fambrella/core/native/native.dart';
import 'package:fambrella/core/server_clock.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

Future<void> main() {
  final time = ServerClock(FbCore.instance);
  return withClock(time.clock, () async {
    WidgetsFlutterBinding.ensureInitialized();
    final (overrides, _) = await (
      prepareApp(AppConfig.fromBuild(), time),
      time.follow(),
    ).wait;
    runApp(
      ProviderScope(
        observers: [if (kDebugMode) SosTimes()],
        overrides: overrides,
        child: const FambrellaApp(),
      ),
    );
  });
}
