import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

import '../../tool/src/receivers.dart';

void main() {
  test('every phone package hears what it listens for', () {
    var files = 0;
    final broken = <String>[];
    for (final package in Directory(
      '../packages',
    ).listSync().whereType<Directory>()) {
      final folder = Directory('${package.path}/android/src/main/kotlin');
      if (!folder.existsSync()) continue;
      final sources = {
        for (final file in folder.listSync(recursive: true).whereType<File>())
          if (file.path.endsWith('.kt'))
            file.path.replaceAll(r'\', '/'): file.readAsStringSync(),
      };
      files += sources.length;
      broken.addAll(deafReceivers(sources));
    }
    expect(
      files,
      greaterThan(100),
      reason: 'the packages are not where they were',
    );
    expect(broken, isEmpty, reason: 'see tool/src/receivers.dart');
  });

  test('a closed receiver does not hear the lock screen', () {
    expect(deafReceivers({'a.kt': _screen('RECEIVER_NOT_EXPORTED')}), [
      'a.kt:4: a closed receiver never hears ACTION_USER_PRESENT',
    ]);
    expect(deafReceivers({'a.kt': _screen('RECEIVER_EXPORTED')}), isEmpty);
  });

  test('also when another file registers it', () {
    expect(
      deafReceivers({
        'help.kt': _helper('RECEIVER_NOT_EXPORTED'),
        'use.kt': _user,
      }),
      ['use.kt:3: a closed receiver never hears ACTION_USER_PRESENT'],
    );
    expect(
      deafReceivers({'help.kt': _helper('RECEIVER_EXPORTED'), 'use.kt': _user}),
      isEmpty,
    );
  });

  test('whoever calls a helper that can do both has to open it', () {
    final help = _helper('RECEIVER_EXPORTED')
        .replaceFirst(', ContextCompat.RECEIVER_EXPORTED', ', whom')
        .replaceFirst(
          '    ContextCompat.register',
          '    val whom = if (fromApps) ContextCompat.RECEIVER_EXPORTED else ContextCompat.RECEIVER_NOT_EXPORTED\n    ContextCompat.register',
        );
    expect(deafReceivers({'help.kt': help, 'use.kt': _user}), [
      'use.kt:3: a closed receiver never hears ACTION_USER_PRESENT',
    ]);
    final open = _user.replaceFirst(
      'USER_PRESENT,',
      'USER_PRESENT, fromApps = true,',
    );
    expect(deafReceivers({'help.kt': help, 'use.kt': open}), isEmpty);
  });

  test('what the system itself sends may stay closed', () {
    final source = _screen('RECEIVER_NOT_EXPORTED');
    expect(
      deafReceivers({'a.kt': source.replaceAll('USER_PRESENT', 'SCREEN_OFF')}),
      isEmpty,
    );
  });
}

String _screen(String flag) =>
    '''
// ACTION_USER_PRESENT with RECEIVER_NOT_EXPORTED is only a comment here.
class Phone {
    private fun listen() {
        val changes = IntentFilter(Intent.ACTION_USER_PRESENT)
        val receiver = object : BroadcastReceiver() {
            override fun onReceive(context: Context, intent: Intent) {
                heard(intent.action)
            }
        }

        ContextCompat.registerReceiver(app, receiver, changes, ContextCompat.$flag)
    }

    private fun other() = Unit
}
''';

String _helper(String flag) =>
    '''
internal fun Context.broadcasts(vararg actions: String): Flow<Intent> = callbackFlow {
    val receiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            trySend(intent)
        }
    }
    ContextCompat.registerReceiver(this@broadcasts, receiver, filter, ContextCompat.$flag)
}
''';

const _user = '''
private suspend fun watchScreen() {
    context.broadcasts(
        Intent.ACTION_SCREEN_ON, Intent.ACTION_USER_PRESENT,
    )
}

private suspend fun watchBattery() = context.broadcasts(Intent.ACTION_BATTERY_LOW)
''';
