import 'package:fb_wear/fb_wear.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const methods = MethodChannel('online.fambrella/wear');
  final messenger =
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;

  tearDown(() => messenger.setMockMethodCallHandler(methods, null));

  test('an unknown answer counts as no watch', () async {
    String? answer = 'connected';
    messenger.setMockMethodCallHandler(methods, (_) async => answer);
    expect(await FbWear.instance.state(), WatchState.connected);
    answer = 'something new';
    expect(await FbWear.instance.state(), WatchState.none);
  });
}
