import '../../support/app.dart';

/// Lets the server keep what the app sets, and answer the way the real one does.
/// [mine] and [theirs] are how it begins, see [sharesJson].
void teachShares(
  TestApp app, {
  String me = 'ayse',
  Iterable<String> who = everybody,
  Map<String, Json> mine = const {},
  Map<String, String> theirs = const {},
}) {
  final now = {...mine};
  Json answer() => sharesJson(me: me, who: who, mine: now, theirs: theirs);
  void set(String id, Json change) {
    final before = now[id] ?? shareJson('precise');
    now[id] = {
      'mode': change['mode'] ?? before['mode'],
      'chosen': before['chosen'] == true || change.containsKey('mode'),
      // A mode alone also ends what was only for a while.
      'temp': change['temp'],
    };
  }

  app.server
    ..on('GET $familyPath/shares', (_) => answer())
    ..on('PUT $familyPath/shares', (request) {
      for (final id in who) {
        set(id, request.body! as Json);
      }
      return answer();
    });
  for (final id in who) {
    app.server.on('PUT $familyPath/shares/$id', (request) {
      set(id, request.body! as Json);
      return readList(
        answer(),
        (item) => item,
      ).firstWhere((item) => item['memberId'] == id);
    });
  }
}

/// What the app told the server about sharing: who, and what.
List<List<Object?>> changesOf(TestApp app) => [
  for (final request in app.server.requests)
    if (request.method == 'PUT' &&
        request.path.startsWith('$familyPath/shares'))
      [request.path.split('/').last, request.body],
];
