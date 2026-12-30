import '../../support/app.dart';

const sirensPath = '$familyPath/sirens';

/// Sounded by [from], [since] ago. [to] says what became of it for each person.
Json sirenJson({
  required Map<String, String> to,
  String id = 'siren-1',
  String from = 'ayse',
  String? message = 'Beni ara',
  Duration since = const Duration(seconds: 24),
}) => {
  'id': id,
  'fromId': from,
  'message': message,
  'at': ago(since),
  'stoppedAt': null,
  'targets': [
    for (final MapEntry(key: memberId, value: state) in to.entries)
      {'memberId': memberId, 'state': state, 'at': ago(since)},
  ],
};

/// The answer to `GET /sirens`.
Json sirensJson({
  List<Json> items = const [],
  List<String> refusedBy = const [],
}) => {'items': items, 'refusedBy': refusedBy};

extension SirenServer on TestApp {
  /// A server that rings every phone and tells how it goes on.
  void ringsEverywhere() {
    server
      ..answer('GET $sirensPath', sirensJson())
      ..on('POST $sirensPath', (request) {
        final body = request.body! as Json;
        return sirenJson(
          id: body.str('id'),
          message: body.strOrNull('message'),
          since: Duration.zero,
          to: {for (final id in body.strings('memberIds')) id: 'sent'},
        );
      });
  }

  /// What was asked for last.
  Json get pressed => server.called('POST $sirensPath').last.body! as Json;

  /// From here on the phones say this.
  void phonesSay(
    Map<String, String> to, {
    Duration since = const Duration(seconds: 3),
  }) {
    final siren = sirenJson(
      id: pressed.str('id'),
      message: pressed.strOrNull('message'),
      since: since,
      to: to,
    );
    server
      ..answer('GET $sirensPath', sirensJson(items: [siren]))
      ..on('POST $sirensPath/${siren.str('id')}/stop', (_) => siren)
      ..emit('siren.changed', {
        'id': siren.str('id'),
        'memberId': to.keys.first,
      });
  }
}
