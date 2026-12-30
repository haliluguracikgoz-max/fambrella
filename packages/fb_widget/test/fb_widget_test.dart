import 'package:fb_widget/fb_widget.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const methods = MethodChannel('online.fambrella/widget');
  final messenger =
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;

  tearDown(() => messenger.setMockMethodCallHandler(methods, null));

  test('refresh reaches the native side', () async {
    final seen = <String>[];
    messenger.setMockMethodCallHandler(methods, (call) async {
      seen.add(call.method);
      return null;
    });
    await FbWidget.instance.refresh();
    expect(seen, ['refresh']);
  });
}
