import 'package:fambrella/domain/session/session_store.dart';

import '../../support/app.dart';

/// Somebody to call. Without an [id] a close contact, who fills a free place.
Json contactJson(String name, String phone, {String? id, String? relation}) => {
  'id': id,
  'name': name,
  'phone': phone,
  'relation': relation,
};

final mehmetToCall = contactJson('Mehmet', '+905550000002');
final selin = contactJson(
  'Selin',
  '+905550000008',
  id: 'selin',
  relation: 'Kardeşi',
);

/// A card nobody has written anything on.
Json emptyCardJson({List<Json>? contacts}) => {
  'bloodType': null,
  'allergies': const <String>[],
  'conditions': const <String>[],
  'notes': null,
  'birthDate': null,
  'includeMeds': true,
  'showOnLockScreen': false,
  'waiting': false,
  'asked': null,
  'medicines': const <Json>[],
  'contacts': contacts,
};

/// Ayşe's, with everything.
Json fullCardJson() => {
  ...emptyCardJson(contacts: [mehmetToCall, selin]),
  'bloodType': 'A+',
  'allergies': ['Arı sokması'],
  'conditions': ['Astım'],
  'notes': 'Spreyim çantamın ön cebinde',
  'birthDate': '1985-06-12',
  'showOnLockScreen': true,
  'medicines': [
    {'name': 'Antibiyotik', 'dose': '1 kapsül'},
    {'name': 'Magnezyum', 'dose': '1 tablet'},
  ],
};

/// What somebody else has entered, before the person has said yes.
Json askedJson({String by = 'mehmet', String what = 'medicine'}) => {
  'by': by,
  'what': what,
};

/// The part of the server that keeps the card of one person, and their yes or no.
class CardServer {
  CardServer(
    this._app, {
    this.me = 'ayse',
    String? of,
    Json? card,
    bool hasAgreed = true,
  }) : of = of ?? me,
       card = card ?? fullCardJson() {
    _app.server
      ..on('GET $path', (_) => this.card)
      ..on('PUT $path', (request) {
        puts.add(request.body! as Json);
        return this.card = {...this.card, ...puts.last};
      });
    if (this.of != me) return;
    if (!hasAgreed) {
      _app.server.answer('GET /me', {
        'user': _user(null),
        'memberships': [membershipJson(me: me)],
      });
      _app.replace.add(
        savedSessionProvider.overrideWithValue(
          SavedSession.fromJson({...sessionJson(me: me), 'user': _user(null)}),
        ),
      );
    }
    _app.server.on('PUT /me/consents/health', (request) {
      final given = (request.body! as Json)['given'] as bool;
      answers.add(given);
      this.card = {...this.card, 'asked': null, if (given) ...?onceAgreed};
      final user = _user(given ? '2026-12-30T06:41:00.000Z' : null);
      _app.server.answer('GET /me', {
        'user': user,
        'memberships': [membershipJson(me: me)],
      });
      return user;
    });
  }

  final TestApp _app;

  /// Who uses this phone, and whose card it is.
  final String me;
  final String of;
  Json card;

  /// What the server had kept until the yes, for example what somebody else entered.
  Json? onceAgreed;

  /// What the app has sent.
  final puts = <Json>[];
  final answers = <bool>[];

  String get path => '$familyPath/members/$of/health-card';
  Json _user(String? agreedAt) => {
    ...userJson(id: me),
    'consents': {
      'terms': {'version': '2026-12-30', 'at': '2026-03-01T09:00:00.000Z'},
      if (agreedAt != null) 'health': {'version': '2026-12-30', 'at': agreedAt},
    },
  };
}
