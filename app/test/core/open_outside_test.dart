import 'package:fambrella/core/open_outside.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  const channel = MethodChannel('plugins.flutter.io/url_launcher');

  testWidgets('an address that no app fits is a no and not a failure', (
    tester,
  ) async {
    final messenger = tester.binding.defaultBinaryMessenger
      // What the plugin throws on Android.
      ..setMockMethodCallHandler(
        channel,
        (_) async => throw PlatformException(code: 'ACTIVITY_NOT_FOUND'),
      );
    addTearDown(() => messenger.setMockMethodCallHandler(channel, null));
    final container = ProviderContainer();
    addTearDown(container.dispose);
    final open = container.read(openOutsideProvider);
    expect(await open(Uri.parse('mailto:support@fambrella.online')), isFalse);

    messenger.setMockMethodCallHandler(channel, (_) async => true);
    expect(await open(Uri.parse('mailto:support@fambrella.online')), isTrue);
  });
}
