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

  test(
    'the page with the button says when it opens and when it closes',
    () async {
      final seen = <MethodCall>[];
      messenger.setMockMethodCallHandler(methods, (call) async {
        seen.add(call);
        return null;
      });
      await FbAlert.instance.sosPage(isOpen: true);
      await FbAlert.instance.sosPage(isOpen: false);
      expect(
        [for (final call in seen) (call.method, call.arguments)],
        [('sosPage', true), ('sosPage', false)],
      );
    },
  );

  test('progress is read with missing parts', () {
    final p = SosProgress.fromJson({
      'id': 's',
      'kind': 'sos',
      'stage': 'sent',
      'sms': [
        {'name': 'Kemal', 'phone': '+90 555 000 00 06', 'state': 'none'},
      ],
    });
    expect(p.stage, SosStage.sent);
    expect(p.sms.single.state, SosSmsState.none);
    expect(p.sms.single.memberId, isNull);
    expect(p.startedAt, isNull);
    expect(p.coming, isEmpty);
    expect(p.near, isEmpty);
    expect(p.unreached, isEmpty);
  });

  test('progress says when it began and how far it has got', () {
    final p = SosProgress.fromJson({
      'id': 's',
      'kind': 'sos',
      'stage': 'sent',
      'startedAt': '2026-12-30T11:05:00.000Z',
      'sms': [
        {
          'memberId': 'm3',
          'name': 'Can',
          'phone': '+90 555 000 00 04',
          'state': 'delivered',
        },
      ],
      'reached': ['m1', 'm2'],
      'seen': ['m1'],
      'coming': ['m1'],
      'near': ['m4'],
      'unreached': [
        {'memberId': 'm3', 'name': 'Can', 'phone': '+90 555 000 00 04'},
        {'memberId': 'm4', 'name': 'Elif', 'phone': null},
      ],
    });
    expect(p.startedAt, DateTime.utc(2026, 12, 30, 11, 5));
    expect(p.sms.single.memberId, 'm3');
    expect(p.sms.single.phone, '+90 555 000 00 04');
    expect(p.sms.single.state, SosSmsState.delivered);
    expect(p.seen, ['m1']);
    expect(p.near, ['m4']);
    expect(p.unreached.first.phone, '+90 555 000 00 04');
    expect(p.unreached.last.name, 'Elif');
    expect(p.unreached.last.phone, isNull);
  });

  test('confirmOwner never takes silence for a yes', () async {
    for (final (answer, check) in [
      ('ok', OwnerCheck.ok),
      ('noLock', OwnerCheck.noLock),
      ('cancelled', OwnerCheck.cancelled),
      (null, OwnerCheck.cancelled),
    ]) {
      messenger.setMockMethodCallHandler(methods, (_) async => answer);
      expect(await FbAlert.instance.confirmOwner(), check);
    }
  });
}
