import 'package:fambrella/app/app.dart';
import 'package:fambrella/app/start.dart';
import 'package:fambrella/core/config.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final overrides = await prepareApp(AppConfig.fromBuild());
  runApp(ProviderScope(overrides: overrides, child: const FambrellaApp()));
}
