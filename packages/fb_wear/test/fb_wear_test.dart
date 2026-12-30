import 'package:fb_wear/fb_wear.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const methods = MethodChannel('online.fambrella/wear');
  final messenger =
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;

  tearDown(() => messenger.setMockMethodCallHandler(methods, null));

  test('knows every answer, and an unknown one counts as no watch', () async {
    String? answer;
    messenger.setMockMethodCallHandler(methods, (_) async => answer);
    for (final (name, state) in [
      ('none', WatchState.none),
      ('appMissing', WatchState.appMissing),
      ('away', WatchState.away),
      ('connected', WatchState.connected),
      ('something new', WatchState.none),
      (null, WatchState.none),
    ]) {
      answer = name;
      expect(await FbWear.instance.state(), state, reason: '$name');
    }
  });
}
