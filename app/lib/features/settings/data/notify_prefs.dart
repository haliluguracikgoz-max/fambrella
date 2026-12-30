import 'package:fambrella/modules/modules.dart';
import 'package:flutter/foundation.dart';

/// What somebody can choose not to hear about, in the order of the page. The names are
/// those of the contract.
///
/// SOS, sirens, questions and their answers, timers and new sign-ins always come, and so
/// do the reminders of one's own.
enum NotifyKind {
  /// Also trips.
  arrivals,

  /// Also phones that are off or cannot be reached.
  battery,
  chat,
  meds(isHealth: true),
  calendar,
  lists,
  moods(isHealth: true),

  /// Joining, leaving, and an "İyiyim" nobody asked for.
  family;

  const NotifyKind({this.isHealth = false});

  final bool isHealth;

  static final List<NotifyKind> offered = [
    for (final kind in values)
      if (FbBuild.health || !kind.isHealth) kind,
  ];
}

/// Which kinds the person wants to hear about in one family. All of them, until somebody
/// says otherwise.
@immutable
class NotifyPrefs {
  const NotifyPrefs(this._off);

  factory NotifyPrefs.fromJson(Json json) =>
      const NotifyPrefs({}).changedBy(json);

  final Set<NotifyKind> _off;

  bool wants(NotifyKind kind) => !_off.contains(kind);

  /// After a change as it is sent: `{"lists": false}`.
  NotifyPrefs changedBy(Json changes) => NotifyPrefs({
    for (final kind in NotifyKind.values)
      if (!changes.flag(kind.name, or: wants(kind))) kind,
  });
}

const _queue = 'notification-prefs';
String _queueOf(String familyId) => '$_queue/$familyId';
String _pathOf(String familyId) => '/families/$familyId/$_queue';

bool isNotifyChange(OutboxItem item) => item.queue.startsWith('$_queue/');

/// By the id of the family. What this phone could not send yet is already in it.
final notifyPrefsProvider = cachedReadBy<NotifyPrefs, String>(
  request: (_, familyId) => ReadRequest(_pathOf(familyId)),
  decode: (json) => NotifyPrefs.fromJson(json! as Json),
  unsent: (familyId) =>
      Unsent(_queueOf(familyId), (prefs, item) => prefs.changedBy(item.body!)),
);

/// Goes through the outbox, so it also works without internet. Only what was changed is
/// sent: this phone may not know yet what the person has changed on another one.
Future<void> chooseNotify(
  WidgetRef ref,
  String familyId,
  NotifyKind kind, {
  required bool on,
}) => ref
    .read(outboxProvider)
    .add(
      queue: _queueOf(familyId),
      method: 'PUT',
      path: _pathOf(familyId),
      body: {kind.name: on},
    );
