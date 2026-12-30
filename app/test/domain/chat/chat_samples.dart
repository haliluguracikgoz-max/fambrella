import 'dart:async';
import 'dart:io';

import 'package:clock/clock.dart';
import 'package:fambrella/domain/chat/chat.dart';
import 'package:fambrella/domain/chat/voice_devices.dart';
import 'package:flutter/services.dart';

import '../../support/app.dart';

export 'package:fambrella/domain/chat/chat.dart';

export '../../support/app.dart';

/// The private conversation of Ayşe and somebody else.
String withAyse(String id) => directId('ayse', id);

String conversation(String id) => '$familyPath/conversations/$id';

/// How a voice sounds: 48 levels.
const wave = [
  24, 30, 48, 62, 70, 58, 40, 46, 82, 90, 64, 52, 34, 38, 54, 66, 88, 94, 70,
  60, 40, 36, 28, 30, 48, 62, 76, 80, 54, 46, 34, 40, 62, 70, 86, 78, 48, 40,
  28, 26, 42, 48, 60, 66, 36, 30, 20, 16, //
];

/// A time of today, or [day] days earlier.
String at(int hour, int minute, {int day = 0}) => timeToJson(
  DateTime(shotTime.year, shotTime.month, shotTime.day - day, hour, minute),
);

Json messageJson(
  String id, {
  required String from,
  required String at,
  String to = familyId,
  String? body,
  int? voiceSeconds,
  bool hasSound = true,
  String kind = 'text',
  String? deletedAt,
  bool isRemoved = false,
  List<String> has = const [],
  List<String> read = const [],
}) => {
  'id': id,
  'conversationId': to,
  'fromId': from,
  'kind': voiceSeconds == null ? kind : 'voice',
  'body': deletedAt == null ? body : null,
  'voice': voiceSeconds == null || deletedAt != null
      ? null
      : {
          'mediaId': hasSound ? 'sound-$id' : null,
          'ms': voiceSeconds * 1000,
          'wave': hasSound ? wave : <int>[],
        },
  'at': at,
  'deletedAt': deletedAt,
  'removed': isRemoved,
  'deliveredTo': {...has, ...read}.toList(),
  'readBy': read,
};

Json conversationJson(
  String id, {
  String? partner,
  Json? last,
  int unread = 0,
  bool muted = false,
  bool blocked = false,
  bool writable = true,
  String? notice,
  List<Json> former = const [],
}) => {
  'id': id,
  'kind': partner == null ? 'family' : 'direct',
  'memberIds': partner == null ? everybody : ['ayse', partner],
  'former': former,
  'last': last,
  'unread': unread,
  'muted': muted,
  'blocked': blocked,
  'writable': writable && notice == null,
  'notice': notice,
};

/// As the server answers: the newest first.
Json messagesJson(List<Json> oldestFirst, {String? before}) => {
  'items': oldestFirst.reversed.toList(),
  'nextBefore': before,
};

/// What people write in the pictures, in the language of the picture.
class ChatSamples {
  const ChatSamples(this.language);

  final FbLanguage language;

  String _(String tr, String en, String ar) => switch (language) {
    FbLanguage.tr => tr,
    FbLanguage.ar => ar,
    _ => en,
  };

  static const _toAll = ['mehmet', 'zeynep', 'can', 'nermin'];

  List<Json> get family => [
    messageJson(
      'f1',
      from: 'can',
      at: at(20, 47, day: 1),
      body: _('Şarj aletimi buldum', 'Found my charger', 'وجدت الشاحن'),
      read: everybody,
    ),
    messageJson(
      'f2',
      from: 'nermin',
      at: at(8, 2),
      body: _(
        'Akşama mantı açıyorum, hepinizi bekliyorum',
        'I’m making mantı tonight, I expect all of you',
        'أحضّر المانتي للعشاء، أنتظركم جميعًا',
      ),
      read: everybody,
    ),
    messageJson(
      'f3',
      from: 'zeynep',
      at: at(8, 14),
      body: _(
        'Yaşasın! Bol yoğurtlu olsun',
        'Yes! Lots of yoghurt please',
        'رائع! مع الكثير من اللبن',
      ),
      read: everybody,
    ),
    messageJson(
      'f4',
      from: 'mehmet',
      at: at(8, 31),
      body: _('Tatlı benden', 'Dessert is on me', 'الحلوى عليّ'),
      read: everybody,
    ),
    messageJson(
      'f5',
      from: 'mehmet',
      at: at(8, 32),
      body: _(
        '18:30 vapurundayım',
        'I’m on the 18:30 ferry',
        'سأكون في عبّارة 18:30',
      ),
      read: everybody,
    ),
    messageJson(
      'f6',
      from: 'ayse',
      at: at(8, 46),
      body: _(
        'Dişçiden çıkınca biz de geliriz',
        'We’ll come right after the dentist',
        'سنأتي بعد طبيب الأسنان',
      ),
      read: _toAll,
    ),
    messageJson('f7', from: 'kemal', at: at(9, 12), voiceSeconds: 18),
  ];

  List<Json> get zeynep => [
    messageJson(
      'z1',
      to: withAyse('zeynep'),
      from: 'zeynep',
      at: at(8, 26),
      body: _('Geldim', 'I’m here', 'وصلت'),
      kind: 'quick',
      read: ['ayse'],
    ),
    messageJson(
      'z2',
      to: withAyse('zeynep'),
      from: 'ayse',
      at: at(8, 31),
      body: _(
        'Günaydın kuzum, iyi dersler',
        'Good morning sweetheart, have a good day',
        'صباح الخير حبيبتي، يومًا موفقًا',
      ),
      read: ['zeynep'],
    ),
    messageJson(
      'z3',
      to: withAyse('zeynep'),
      from: 'zeynep',
      at: at(9, 20),
      body: _(
        'Bugün antrenman var',
        'There’s practice today',
        'لدي تدريب اليوم',
      ),
      read: ['ayse'],
    ),
    messageJson(
      'z4',
      to: withAyse('zeynep'),
      from: 'zeynep',
      at: at(9, 21),
      body: _('17:30 gibi biter', 'Ends around 17:30', 'ينتهي حوالي 17:30'),
      read: ['ayse'],
    ),
  ];

  String get pickUp => _(
    'Seni kapıdan alırım',
    'I’ll pick you up at the door',
    'سآخذك من عند الباب',
  );

  String get hungry => _('Aç mısın', 'Are you hungry', 'هل أنت جائعة');

  /// The sentence of the server in a private conversation that is over.
  String get closed => _(
    'Bu konuşmaya artık yazılamıyor.',
    'You can’t write here any more.',
    'لم يعد بالإمكان الكتابة في هذه المحادثة.',
  );

  /// The sentence of the server for an account that we have limited.
  String get limited => _(
    'Bir bildirim yüzünden hesabını kısıtladık: mesaj, soru, siren ve davet '
        'kapalı, listelere ve takvime yazamazsın. SOS ve korumanın geri kalanı '
        'çalışmaya devam ediyor. Bir yanlışlık varsa support@fambrella.online '
        'adresine yaz.',
    'We’ve limited your account after a report: no messages, questions, sirens '
        'or invitations, and no writing in lists or the calendar. SOS and all '
        'your protection still work. If this is a mistake, write to '
        'support@fambrella.online.',
    'قيّدنا حسابك بعد بلاغ وصلنا: لا رسائل ولا أسئلة ولا صفّارات ولا دعوات، ولا '
        'كتابة في القوائم أو التقويم. نداء الاستغاثة وبقية الحماية يعملان '
        'كالمعتاد. إن كان في الأمر خطأ، فاكتب إلى support@fambrella.online.',
  );

  List<Json> get conversations => [
    conversationJson(familyId, last: family.last, unread: 1),
    conversationJson(
      withAyse('zeynep'),
      partner: 'zeynep',
      last: zeynep.last,
      unread: 2,
    ),
    conversationJson(
      withAyse('mehmet'),
      partner: 'mehmet',
      last: messageJson(
        'm1',
        to: withAyse('mehmet'),
        from: 'ayse',
        at: at(8, 20),
        body: _(
          'Kestaneyi unutma',
          'Don’t forget the chestnuts',
          'لا تنسَ الكستناء',
        ),
      ),
    ),
    conversationJson(
      withAyse('can'),
      partner: 'can',
      last: messageJson(
        'c1',
        to: withAyse('can'),
        from: 'can',
        at: at(17, 5, day: 1),
        body: _(
          'Şarj aletim okulda kalmış',
          'I left my charger at school',
          'نسيت شاحني في المدرسة',
        ),
      ),
    ),
    conversationJson(
      withAyse('nermin'),
      partner: 'nermin',
      last: messageJson(
        'n1',
        to: withAyse('nermin'),
        from: 'ayse',
        at: at(19, 40, day: 2),
        body: _('Akşam ararım', 'I’ll call tonight', 'سأتصل مساءً'),
      ),
    ),
  ];

  List<String> get quickReplies => [
    _('Yoldayım', 'On my way', 'أنا في الطريق'),
    _('Geldim', 'I’m here', 'وصلت'),
    _('5 dakikaya oradayım', 'There in 5 minutes', 'أصل بعد 5 دقائق'),
    _('Seni arayacağım', 'I’ll call you', 'سأتصل بك'),
    _('Tamam', 'OK', 'حسنًا'),
    _('Şu an müsait değilim', 'Can’t talk right now', 'لا أستطيع الآن'),
  ];
}

/// Teaches the server everything about messages, in the way the real one does it.
void teachChat(
  TestApp app, {
  List<Json>? conversations,
  Map<String, List<Json>> messages = const {},
}) {
  final samples = ChatSamples(app.look.language);
  final server = app.server
    ..answer(
      'GET $familyPath/conversations',
      listToJson(conversations ?? samples.conversations),
    )
    ..answer('GET $familyPath/quick-replies', {'items': samples.quickReplies})
    ..on('PUT $familyPath/quick-replies', (request) => request.body)
    ..answer('POST $familyPath/reports', null)
    ..answer('POST $familyPath/media', {'mediaId': 'new', 'url': '/media/new'});
  final all = {
    familyId: samples.family,
    withAyse('zeynep'): samples.zeynep,
    ...messages,
  };
  final partners = {
    for (final person in everybody)
      if (person != 'ayse') withAyse(person): person,
  };
  for (final id in [familyId, ...partners.keys]) {
    server
      ..answer('GET ${conversation(id)}/messages', messagesJson(all[id] ?? []))
      ..answer('POST ${conversation(id)}/read', null)
      ..on('POST ${conversation(id)}/messages', (request) {
        final body = request.body! as Json;
        return {
          ...messageJson(
            body.str('id'),
            to: id,
            from: 'ayse',
            at: timeToJson(clock.now()),
            body: body.strOrNull('body'),
            kind: body.str('kind'),
          ),
          'voice': body['voice'],
        };
      })
      ..on('PATCH ${conversation(id)}', (request) {
        final body = request.body! as Json;
        return conversationJson(
          id,
          partner: partners[id],
          muted: body.flag('muted'),
          blocked: body.flag('blocked'),
          writable: !body.flag('blocked'),
        );
      });
  }
  for (final message in all.values.expand((list) => list)) {
    server.answer('DELETE $familyPath/messages/${message['id']}', null);
  }
}

/// A new message arrives over the live connection.
void arrive(TestApp app, Json message) =>
    app.server.emit('chat.message', {'message': message});

/// A folder on the computer in the place of the one of the phone.
Directory usePhoneFolder() {
  final folder = Directory.systemTemp.createTempSync('fambrella_chat');
  const channel = MethodChannel('plugins.flutter.io/path_provider');
  final messenger =
      TestWidgetsFlutterBinding.ensureInitialized().defaultBinaryMessenger
        ..setMockMethodCallHandler(channel, (_) async => folder.path);
  addTearDown(() {
    messenger.setMockMethodCallHandler(channel, null);
    try {
      folder.deleteSync(recursive: true);
    } on FileSystemException {
      // Windows keeps a file that is still being sent.
    }
  });
  return folder;
}

/// A microphone that hears what the test tells it.
class FakeMicrophone extends Microphone {
  /// Puts itself in the place of the one of the phone.
  FakeMicrophone({this.isAllowedAlready = true, this.saysYes = true}) {
    final real = Microphone.open;
    Microphone.open = () => this;
    addTearDown(() => Microphone.open = real);
  }

  bool isAllowedAlready;

  /// What the person answers when the system asks.
  bool saysYes;

  /// Until then it opens.
  Completer<void>? opening;
  Exception? problem;

  /// What is left behind on the phone when it stops.
  int bytes = 40000;
  final calls = <String>[];
  final _levels = StreamController<int>.broadcast(sync: true);
  final _interruptions = StreamController<void>.broadcast(sync: true);
  String? _path;

  void hear(Iterable<int> levels) => levels.forEach(_levels.add);

  /// A call comes in.
  void interrupt() => _interruptions.add(null);

  @override
  Future<bool> isAllowed({required bool ask}) async {
    if (!ask) return isAllowedAlready;
    calls.add('ask');
    return isAllowedAlready = saysYes;
  }

  @override
  Future<void> start(String path) async {
    await opening?.future;
    if (problem case final problem?) throw problem;
    calls.add('start');
    _path = path;
  }

  @override
  Stream<int> get levels => _levels.stream;

  @override
  Stream<void> get interruptions => _interruptions.stream;

  @override
  Future<void> stop() async {
    calls.add('stop');
    if (_path case final path?) {
      File(path)
        ..parent.createSync(recursive: true)
        ..writeAsBytesSync(Uint8List(bytes));
    }
    _path = null;
  }

  @override
  Future<void> dispose() async => calls.add('dispose');
}

/// A loudspeaker that says what it plays.
class FakeLoudspeaker extends Loudspeaker {
  /// Puts itself in the place of the one of the phone.
  FakeLoudspeaker() {
    final real = Loudspeaker.open;
    Loudspeaker.open = () => this;
    addTearDown(() => Loudspeaker.open = real);
  }

  final calls = <String>[];
  Exception? problem;
  final _positions = StreamController<Duration>.broadcast(sync: true);
  final _playing = StreamController<bool>.broadcast(sync: true);
  final _finished = StreamController<void>.broadcast(sync: true);

  void at(Duration position) => _positions.add(position);
  void finish() => _finished.add(null);

  /// A call or another app takes the sound.
  void interrupt() => _playing.add(false);

  @override
  Future<void> load(String path) async {
    if (problem case final problem?) throw problem;
    calls.add('load ${path.split(RegExp(r'[/\\]')).last}');
  }

  @override
  Future<void> play() async {
    calls.add('play');
    _playing.add(true);
  }

  @override
  Future<void> pause() async {
    calls.add('pause');
    _playing.add(false);
  }

  @override
  Future<void> seek(Duration to) async => calls.add('seek ${to.inSeconds}');

  @override
  Future<void> setSpeed(double speed) async => calls.add('speed $speed');

  @override
  Stream<Duration> get positions => _positions.stream;

  @override
  Stream<bool> get playing => _playing.stream;

  @override
  Stream<void> get finished => _finished.stream;

  @override
  Future<void> dispose() async => calls.add('dispose');
}
