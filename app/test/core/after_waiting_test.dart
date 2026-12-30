import 'package:flutter_test/flutter_test.dart';

import '../../tool/src/after_waiting.dart';

/// Somebody may call for help while a page or a sheet waits for the server. The page of
/// the own SOS then lies above, and what comes after the answer must not take it away.
void main() {
  test('nothing in the app moves blindly once it has waited', () {
    expect(
      movesAfterWaiting(sourcesOfApp()),
      isEmpty,
      reason: 'see tool/src/after_waiting.dart',
    );
  });

  /// In the body of a method, with a second one that can be called.
  List<String> look(String body, {String more = ''}) => movesAfterWaiting({
    'lib/features/lists/ui/page.dart':
        '''
class _PageState extends State<Page> {
  Future<void> _save() async {
$body
  }

$more
}
''',
  });

  group('finds', () {
    const faults = {
      'a sheet that closes what lies on top': '''
    await api.patch(path, {'name': name});
    if (mounted) Navigator.of(context).pop();''',
      'a page that does': '''
    final isSaved = await send(() async => api.put(path));
    if (isSaved && mounted) context.pop(true);''',
      'going elsewhere': '''
    try {
      await api.delete(path);
      if (mounted) context.go(Links.home);
    } on ApiError catch (error) {
      setState(() => _error = error);
    }''',
      'another page in its place': '''
    final made = await api.post(path);
    if (mounted) context.pushReplacement(Links.list(made.id));''',
      'a page above': '''
    await api.post(path);
    if (mounted) unawaited(context.push(Links.lists));''',
      'a question above': '''
    final waiting = await count();
    if (await confirmFb(context, title: ask(waiting))) forget();''',
      'waiting on one of the ways': '''
    if (isNew) {
      await api.post(path);
    } else {
      forget();
    }
    context.pop();''',
      'waiting in one of the cases': '''
    switch (choice) {
      case Choice.save:
        await api.post(path);
      case Choice.forget:
        forget();
    }
    context.pop();''',
      'what runs when an answer comes': '''
    api.post(path).then((_) => context.pop());''',
      'what runs by itself after a while': '''
    Timer(const Duration(seconds: 2), () {
      if (mounted) context.go(Links.home);
    });''',
      'what listens': '''
    ref.listen(listsProvider, (_, lists) {
      if (lists.isEmpty) Navigator.pop(context);
    });''',
    };
    for (final MapEntry(key: what, value: body) in faults.entries) {
      test(what, () => expect(look(body), hasLength(1)));
    }

    test('the line', () {
      const body = '''
    // Navigator.of(context).pop();
    await api.post(path, '{');
    context.pop();''';
      expect(look(body), [startsWith('lib/features/lists/ui/page.dart:5: ')]);
    });

    test('each of two ways', () {
      const body = '''
    await api.post(path);
    if (isFirst) {
      await context.push(Links.lists);
    } else {
      router.pop();
    }''';
      expect(look(body), hasLength(2));
    });

    test('an exception without a reason', () {
      const body = '''
    await api.post(path);
    // check:ignore
    context.pop();''';
      expect(look(body), hasLength(1));
    });

    test('what is done by a method of its own', () {
      const body = '''
    await api.post(path);
    _leave();''';
      const more = '''
  void _leave() {
    if (mounted) context.pop();
  }''';
      expect(look(body, more: more), hasLength(1));
    });

    test('what is done in another file', () {
      final found = movesAfterWaiting({
        'lib/modules/way.dart':
            'void leadHome(BuildContext context) => context.go(Links.home);',
        'lib/features/lists/ui/page.dart':
            'Future<void> save(BuildContext context) async {\n'
            '  await api.post(path);\n'
            '  leadHome(context);\n'
            '}',
      });
      expect(found, [startsWith('lib/features/lists/ui/page.dart:3: ')]);
    });
  });

  group('has nothing against', () {
    const fine = {
      'what looks first': '''
    await api.post(path);
    if (mounted) whenInFront(context, () => context.pop(true));''',
      'what asks whether it is in front': '''
    await api.post(path);
    if (!mounted || !context.isInFront) return;
    await context.push(Links.lists);''',
      'the ways that look themselves': '''
    await api.post(path);
    if (mounted) closeFbSheet(context);
    if (mounted) fbGoBack(context);''',
      'what waits for a person': '''
    final isSure = await confirmFb(context, title: title);
    if (isSure) context.pop();
    final chosen = await showFbSheet<String>(context, builder: build);
    if (chosen != null) context.go(chosen);
    final isDone = await context.push<bool>(Links.lists) ?? false;
    if (isDone) Navigator.of(context).pop();''',
      'moving first and waiting then': '''
    Navigator.of(context).pop();
    await api.post(path);''',
      'waiting only on the other way': '''
    if (isNew) {
      await api.post(path);
    } else {
      context.pop();
    }''',
      'waiting only in another case': '''
    switch (choice) {
      case Choice.save:
        await api.post(path);
      case Choice.forget:
        context.pop();
    }''',
      'a tap on what was built after waiting': '''
    final names = await api.get(path);
    setState(() => _row = FbRow(onTap: () => context.pop(names)));''',
      'a message': '''
    await api.post(path);
    if (mounted) showFbToast(context, 'context.pop()');''',
      'an exception that says why': '''
    await alert.startSos();
    // check:ignore the own help comes first
    router.go(Links.emergency);''',
    };
    for (final MapEntry(key: what, value: body) in fine.entries) {
      test(what, () => expect(look(body), isEmpty));
    }

    test('a method that asks a person', () {
      const body = '''
    if (await _isSure()) context.pop();''';
      const more = '''
  Future<bool> _isSure() async {
    final l10n = context.l10n;
    return await confirmFb(context, title: l10n.listsDelete);
  }''';
      expect(look(body, more: more), isEmpty);
    });
  });
}
