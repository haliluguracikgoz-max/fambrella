import 'package:clock/clock.dart';
import 'package:fambrella/features/sos/data/sos_providers.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/foundation.dart';

/// Who gets the silent SOS of this person.
@immutable
class SilentChoice {
  const SilentChoice({
    this.to,
    this.contacts,
    this.sameNumber = const {},
    this.gone = const [],
  });

  factory SilentChoice.fromJson(Json json) => SilentChoice(
    to: json['to'] is String ? null : json.strings('to').toSet(),
    contacts: json['contacts'] is String
        ? null
        : json.strings('contacts').toSet(),
    sameNumber: json.strings('sameNumber').toSet(),
    gone: json.list('gone', (one) => one.str('name')),
  );

  /// Member ids. Null: the whole family.
  final Set<String>? to;

  /// Emergency contacts by id. Null: all of them.
  final Set<String>? contacts;

  /// Contacts, on or off, with a phone number of somebody who is left out. It may be the
  /// second entry of that very person, so the server switches them off once.
  final Set<String> sameNumber;

  /// Names of chosen people and contacts who are no longer there. They still get a text
  /// message, so that nobody can cut the help off by removing them.
  final List<String> gone;

  bool reaches(String memberId) => to?.contains(memberId) ?? true;
  bool texts(String contactId) => contacts?.contains(contactId) ?? true;

  /// Of these people and [contacts] nobody is left.
  bool isEmpty(Iterable<String> contacts) =>
      (to?.isEmpty ?? false) && !contacts.any(texts);

  /// The whole family and, of the [contacts], everybody whom the person has not switched
  /// off themselves.
  SilentChoice forEverybody(Iterable<String> contacts) {
    final on = contacts.where((id) => texts(id) || sameNumber.contains(id));
    return SilentChoice(
      contacts: on.length == contacts.length ? null : on.toSet(),
    );
  }

  /// Exactly these people, and nobody who joins later.
  SilentChoice only(Iterable<String> people) => SilentChoice(
    to: people.toSet(),
    contacts: contacts,
    sameNumber: sameNumber,
  );

  SilentChoice onlyContacts(Iterable<String> contacts) =>
      SilentChoice(to: to, contacts: contacts.toSet(), sameNumber: sameNumber);

  /// A contact with the number of somebody left out who is on all the same has been
  /// switched on by the person.
  Json toJson() => {
    'to': to?.toList() ?? 'family',
    'contacts': contacts?.toList() ?? 'all',
    'sameNumber': [...sameNumber.where(texts)],
  };
}

/// When this phone shows the choice, if it does not yet: somebody else may have signed in
/// here with a code from the person's mails. Then every page has to say the same, whether
/// there is a choice or not.
final silentChoiceOpensProvider = Provider.autoDispose<DateTime?>((ref) {
  final from = switch (ref.watch(sessionProvider)) {
    SignedIn(:final silentSosFrom?) => silentSosFrom,
    _ => null,
  };
  return from != null && from.isAfter(clock.now()) ? from : null;
});

/// Asked anew each time and never kept on the phone: whoever is left out may be holding
/// it, and must not find out that there is a choice.
final silentChoiceProvider =
    AsyncNotifierProvider.autoDispose<OwnSilentChoice, SilentChoice>(
      OwnSilentChoice.new,
    );

class OwnSilentChoice extends AutoDisposeAsyncNotifier<SilentChoice> {
  /// What the server has said last.
  late SilentChoice _known;

  /// What the person has tapped since.
  SilentChoice? _wanted;
  Future<void>? _sending;

  /// Who one is in this family is known before the family is.
  String get _path {
    final me = ref.read(myMembershipsProvider)[ref.read(familyIdProvider)];
    return '${ref.read(familyPathProvider)}/members/$me/silent-sos';
  }

  @override
  Future<SilentChoice> build() async {
    ref.watch(familyPathProvider);
    return _known = _read(await ref.watch(apiProvider).get(_path));
  }

  /// Shown at once. The answer says what the server made of it.
  Future<void> choose(SilentChoice next) {
    state = AsyncData(_wanted = next);
    return _sending ??= _send().whenComplete(() => _sending = null);
  }

  /// One after the other, so that the last word of the person is also the last one the
  /// server hears. It gets there even if the page is closed meanwhile.
  Future<void> _send() async {
    final api = ref.read(apiProvider);
    final path = _path;
    final open = ref.keepAlive();
    try {
      do {
        final wanted = _wanted!;
        _known = _read(await api.put(path, wanted.toJson()));
        if (identical(_wanted, wanted)) _wanted = null;
      } while (_wanted != null);
      state = AsyncData(_known);
    } on ApiError {
      _wanted = null;
      state = AsyncData(_known);
      rethrow;
    } finally {
      open.close();
    }
  }

  static SilentChoice _read(Object? answer) =>
      SilentChoice.fromJson(answer! as Json);
}

/// Whether a silent SOS would reach no phone in the family. False as long as nobody can
/// tell, for example without internet.
final silentReachesNobodyProvider = Provider.autoDispose<bool>((ref) {
  if (ref.watch(silentChoiceOpensProvider) != null) return false;
  final others = ref.watch(familyNowProvider)?.others;
  final choice = ref.watch(silentChoiceProvider).valueOrNull;
  if (others == null || choice == null) return false;
  return !others.any((other) => choice.reaches(other.id));
});

/// Whether these are the same phone, by the last nine digits as the server does it:
/// people type `+90 0555…` too.
bool isSamePhone(String a, String b) => _endOf(a) == _endOf(b);

String _endOf(String phone) {
  final digits = phone.replaceAll(RegExp('[^0-9]'), '');
  return digits.length <= 9 ? digits : digits.substring(digits.length - 9);
}
