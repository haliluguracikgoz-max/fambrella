import 'package:fb_alert/fb_alert.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const methods = MethodChannel('online.fambrella/alert');
  final messenger =
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;

  tearDown(() => messenger.setMockMethodCallHandler(methods, null));

  test('startSos sends the kind and returns the id', () async {
    MethodCall? seen;
    messenger.setMockMethodCallHandler(methods, (call) async {
      seen = call;
      return 'id-1';
    });
    final id = await FbAlert.instance.startSos(kind: SosKind.silent);
    expect(id, 'id-1');
    expect(seen!.arguments, {'kind': 'silent', 'note': null});
  });

  test('progress is read with missing parts', () {
    final p = SosProgress.fromJson({
      'id': 's',
      'kind': 'sos',
      'stage': 'sent',
      'sms': [
        {'name': 'Kemal', 'sent': false},
      ],
    });
    expect(p.stage, SosStage.sent);
    expect(p.sms.single.sent, isFalse);
    expect(p.coming, isEmpty);
  });
}
