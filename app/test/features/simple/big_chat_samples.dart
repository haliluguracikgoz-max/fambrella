import 'package:clock/clock.dart';

import '../../domain/chat/chat_samples.dart';
import 'simple_samples.dart';

export '../../domain/chat/chat_samples.dart';
export 'simple_samples.dart';

/// The private conversation of Nermin and somebody else.
String withNermin(String id) => directId('nermin', id);

/// The page of a conversation with the big buttons.
String bigChat(String id) => '/simple/chat/$id';

/// Nermin writes with the big buttons, to a server that does what the real one does.
class NerminsChat {
  NerminsChat(
    this.app, {
    this.family = const [],
    this.ayse = const [],
    this.mehmet = const [],
    this.change = const {},
    Iterable<String> who = everybody,
    Map<String, Json> members = const {},
  }) : phone = bigButtons(app, who: who, change: members) {
    final samples = ChatSamples(app.look.language);
    final partners = {
      for (final person in who)
        if (person != 'nermin') withNermin(person): person,
    };
    app.server
      ..on(
        'GET $familyPath/conversations',
        (_) => listToJson([
          _conversation(familyId, family),
          for (final MapEntry(key: id, value: person) in partners.entries)
            if (_messages(id).isNotEmpty || change[id] != null)
              _conversation(id, _messages(id), partner: person),
        ]),
      )
      ..answer('GET $familyPath/quick-replies', {'items': samples.quickReplies})
      ..answer('POST $familyPath/media', {
        'mediaId': 'new',
        'url': '/media/new',
      });
    for (final id in [familyId, ...partners.keys]) {
      app.server
        ..on(
          'GET ${conversation(id)}/messages',
          (_) => messagesJson(_messages(id)),
        )
        ..on('POST ${conversation(id)}/read', (_) {
          _read.add(id);
          return null;
        })
        ..on('POST ${conversation(id)}/messages', (request) {
          final body = request.body! as Json;
          return {
            ...messageJson(
              body.str('id'),
              to: id,
              from: 'nermin',
              at: timeToJson(clock.now()),
              body: body.strOrNull('body'),
              kind: body.str('kind'),
            ),
            'voice': body['voice'],
          };
        });
    }
  }

  final TestApp app;
  final BigPhone phone;
  final List<Json> family;
  final List<Json> ayse;
  final List<Json> mehmet;

  /// What the server says differently about a conversation.
  final Map<String, Json> change;
  final _read = <String>{};

  List<Json> _messages(String id) => id == familyId
      ? family
      : id == withNermin('ayse')
      ? ayse
      : id == withNermin('mehmet')
      ? mehmet
      : const [];

  Json _conversation(String id, List<Json> messages, {String? partner}) => {
    ...conversationJson(
      id,
      partner: partner,
      last: messages.lastOrNull,
      unread: _read.contains(id)
          ? 0
          : messages
                .where(
                  (message) =>
                      message['fromId'] != 'nermin' &&
                      !(message['readBy']! as List).contains('nermin'),
                )
                .length,
    ),
    if (partner != null) 'memberIds': ['nermin', partner],
    ...?change[id],
  };

  /// What she has sent to [id], in the order of the server.
  List<Json> sentTo(String id) => [
    for (final request in app.server.called(
      'POST ${conversation(id)}/messages',
    ))
      request.body! as Json,
  ];
}

/// Something that Ayşe has written to Nermin.
Json fromAyse(String id, String body, {required String at, bool isRead = true}) =>
    messageJson(
      id,
      to: withNermin('ayse'),
      from: 'ayse',
      at: at,
      body: body,
      read: isRead ? ['nermin'] : [],
    );

/// And the other way round.
Json toAyse(String id, String body, {required String at}) => messageJson(
  id,
  to: withNermin('ayse'),
  from: 'nermin',
  at: at,
  body: body,
  read: ['ayse'],
);
