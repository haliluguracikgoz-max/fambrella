import 'dart:async';
import 'dart:convert';

import 'package:clock/clock.dart';
import 'package:fambrella/core/api/api_error.dart';
import 'package:fambrella/core/api/json.dart';
import 'package:fambrella/core/fb_build.dart';
import 'package:fambrella/core/live/live_connection.dart';
import 'package:fambrella/core/native/native.dart';
import 'package:fambrella/core/network.dart';
import 'package:fambrella/core/services.dart';
import 'package:fambrella/core/storage/settings_store.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

enum LicenceState {
  /// The first seven days, with everything.
  trial,

  /// Paid.
  active,

  /// Neither. Only a few pages are open, see `gate`.
  ended,
}

/// Where somebody has bought it, and where it is changed and cancelled.
enum LicenceStore { play, app }

/// What was bought.
enum LicenceKind {
  /// Goes on by itself until the person cancels.
  subscription,

  /// Paid once, over after that.
  year,
}

/// What lets a person use the app. It belongs to the account: every phone on which they
/// sign in has the same.
@immutable
class Licence {
  const Licence({
    required this.id,
    required this.state,
    this.until,
    this.renews = false,
    this.store,
    this.kind,
    this.hasAlarms = true,
    this.hasAlarmsWhenOff = true,
  });

  factory Licence.fromJson(Json json) => Licence(
    id: json.str('licenceId'),
    // A word this version does not know never locks anybody out.
    state: json.choice('state', LicenceState.values, or: LicenceState.active),
    until: json.timeOrNull('until'),
    renews: json.flag('renews'),
    store: json['store'] == null
        ? null
        : json.choice('store', LicenceStore.values, or: LicenceStore.play),
    kind: json['kind'] == null
        ? null
        : json.choice('kind', LicenceKind.values, or: LicenceKind.subscription),
    hasAlarms: json.flag('alarms', or: true),
    hasAlarmsWhenOff: json.flag('alarmsWhenOff', or: true),
  );

  /// The only thing the store service learns about the person.
  final String id;
  final LicenceState state;

  /// When the trial or the paid time ends, or when it has ended. Null without an end.
  final DateTime? until;

  /// False once the person has cancelled.
  final bool renews;

  /// Null as long as nothing was bought.
  final LicenceStore? store;

  /// Null as long as nothing was bought.
  final LicenceKind? kind;

  /// Whether this phone can hold and hear an SOS, whatever [state] says.
  final bool hasAlarms;

  /// Whether a siren and an SOS still get through to somebody else whose app is off.
  /// [hasAlarms] only knows about this person.
  final bool hasAlarmsWhenOff;

  bool get isOpen => state != LicenceState.ended;

  /// [until] as long as it is still to come. While the store tries to collect a payment
  /// again the licence goes on although its date is over, and there is none to show.
  DateTime? get comingEnd {
    final until = this.until;
    return until != null && until.isAfter(clock.now()) ? until : null;
  }

  /// The last days of a single year, from the first message about its end on. Nothing
  /// renews it, so the next one is offered then.
  bool get isYearNearlyOver {
    final end = comingEnd;
    return state == LicenceState.active &&
        kind == LicenceKind.year &&
        end != null &&
        end.difference(clock.now()) < const Duration(days: 3);
  }

  Json toJson() => {
    'licenceId': id,
    'state': state.wire,
    'until': until == null ? null : timeToJson(until!),
    'renews': renews,
    'store': store?.wire,
    'kind': kind?.wire,
    'alarms': hasAlarms,
    'alarmsWhenOff': hasAlarmsWhenOff,
  };

  Licence ended() => Licence(
    id: id,
    state: LicenceState.ended,
    until: until,
    store: store,
    kind: kind,
    hasAlarms: hasAlarms,
    hasAlarmsWhenOff: hasAlarmsWhenOff,
  );

  @override
  bool operator ==(Object other) =>
      other is Licence &&
      other.id == id &&
      other.state == state &&
      other.until == until &&
      other.renews == renews &&
      other.store == store &&
      other.kind == kind &&
      other.hasAlarms == hasAlarms &&
      other.hasAlarmsWhenOff == hasAlarmsWhenOff;

  @override
  int get hashCode => Object.hash(
    id,
    state,
    until,
    renews,
    store,
    kind,
    hasAlarms,
    hasAlarmsWhenOff,
  );
}

/// The licence of whoever is signed in, known from the first frame on. Null while nobody
/// has told this phone, and in a build that sells nothing: then nothing is closed.
///
/// Only the server decides. A phone without a connection goes on with what it knows and
/// never closes by looking at its clock.
final licenceProvider = NotifierProvider<LicenceController, Licence?>(
  LicenceController.new,
);

class LicenceController extends Notifier<Licence?> {
  static const _key = 'user.licence';

  Future<void>? _asking;
  bool _isUnsure = false;

  @override
  Licence? build() {
    final account = ref.watch(accountKeyProvider);
    if (!FbBuild.billing) return null;
    final refusals = ref
        .watch(apiProvider)
        .refusals
        .listen((_) => unawaited(_refused()));
    final live = ref.watch(liveProvider);
    final events = live.events
        .where((event) => event.type == 'licence.changed')
        .listen((event) => _read(event.data));
    final resyncs = live.resyncs.listen((_) => unawaited(ask()));
    ref
      ..onDispose(refusals.cancel)
      ..onDispose(events.cancel)
      ..onDispose(resyncs.cancel);
    onNetworkBack(ref, () {
      if (_isUnsure) unawaited(ask());
    });
    return account == null ? null : _known();
  }

  /// What `GET /me` says about it. Also right before somebody is signed in, so that no
  /// page of the family shows for a moment.
  Future<void> take(Licence licence) async {
    if (!FbBuild.billing) return;
    _isUnsure = false;
    final wasClosed = state?.isOpen == false;
    if (state != licence) state = licence;
    await ref
        .read(settingsStoreProvider)
        .set(_key, jsonEncode(licence.toJson()));
    if (!wasClosed || !licence.isOpen) return;
    // By itself the native side notices only when the app is opened or left, and until
    // then nothing would protect the person.
    unawaited(quietly(ref.read(fbCoreProvider).syncNow));
    _readEverythingAgain();
  }

  /// Asks the server what counts. Never throws: without an answer everything stays.
  Future<void> ask() => _asking ??= _ask().whenComplete(() => _asking = null);

  Future<void> _ask() async {
    try {
      _read(await ref.read(apiProvider).sendNow('GET', '/me/licence'));
    } on ApiError {
      _isUnsure = true;
    }
  }

  /// Has the server look at what was paid, after buying and restoring. Throws an
  /// [ApiError].
  Future<Licence?> refresh() async {
    _read(await ref.read(apiProvider).sendNow('POST', '/me/licence/refresh'));
    return state;
  }

  /// The server has closed a door. A late answer from before a purchase says the same,
  /// so it is asked once more before the app closes.
  Future<void> _refused() async {
    if (state?.isOpen == false) return;
    await ask();
    if (!_isUnsure || ref.read(accountKeyProvider) == null) return;
    // It has said no and cannot be reached any more.
    state = (state ?? const Licence(id: '', state: LicenceState.ended)).ended();
  }

  void _read(Object? json) {
    if (json is Json && ref.read(accountKeyProvider) != null) {
      unawaited(take(Licence.fromJson(json)));
    }
  }

  Licence? _known() {
    final text = ref.read(settingsStoreProvider)[_key];
    if (text == null) return null;
    try {
      return Licence.fromJson(jsonDecode(text) as Json);
    } on Object {
      return null;
    }
  }

  /// While it was closed every page was refused, and nothing of the family came in.
  void _readEverythingAgain() {
    final live = ref.read(liveProvider);
    if (live.status.value == LiveStatus.off) return;
    live
      ..stop()
      ..start();
  }
}

/// Whether the licence has ended, so that only a few pages are open.
final isClosedProvider = Provider<bool>(
  (ref) => !(ref.watch(licenceProvider)?.isOpen ?? true),
);
