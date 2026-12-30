import 'dart:async';

import 'package:fambrella/core/outbox/outbox.dart';
import 'package:fambrella/features/settings/data/notify_prefs.dart';
import 'package:fambrella/features/settings/ui/page_parts.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// "Neyi duymak istersin?" What always comes stands below the question, so that nobody
/// looks for its switch.
class NotificationsPage extends ConsumerStatefulWidget {
  const NotificationsPage({super.key});

  @override
  ConsumerState<NotificationsPage> createState() => _NotificationsPageState();
}

class _NotificationsPageState extends ConsumerState<NotificationsPage> {
  late final StreamSubscription<OutboxResult> _results;

  @override
  void initState() {
    super.initState();
    _results = ref.read(outboxProvider).results.listen(_onResult);
  }

  @override
  void dispose() {
    unawaited(_results.cancel());
    super.dispose();
  }

  /// The switch goes back by itself when the server says no. Here is why.
  void _onResult(OutboxResult result) {
    final error = result.error;
    if (error == null || !isNotifyChange(result.item)) return;
    unawaited(ref.read(outboxProvider).discard(result.item.id));
    showFbToast(context, error.text(context.l10n));
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final familyId = ref.watch(activeFamilyProvider);
    if (familyId == null) return const FbPage(body: FbGone());
    final prefs = ref.watch(notifyPrefsProvider(familyId));
    final refresh = ref.read(notifyPrefsProvider(familyId).notifier).refresh;
    final isBlocked =
        ref.watch(protectionProvider).valueOrNull?[Guard.notifications] ==
        GuardState.missing;
    return FbPage(
      title: l10n.settingsNotifyTitle,
      subtitle: l10n.settingsNotifyAlways,
      onRefresh: refresh,
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (isBlocked)
            Padding(
              padding: FbSpace.page.copyWith(bottom: FbSpace.item),
              child: FbBanner(
                tone: FbTone.warn,
                icon: FbIcons.bellSlash,
                title: l10n.settingsNotifyBlocked,
                actionLabel: l10n.settingsNotifyAllow,
                onAction: () => unawaited(
                  quietly(
                    () => ref.read(fbCoreProvider).fix(Guard.notifications),
                  ),
                ),
              ),
            ),
          FbData(
            value: prefs,
            onRetry: refresh,
            skeleton: const FbSkeletonRows(count: 8, avatar: false),
            builder: (context, prefs) => FbGroup.plain(
              children: [
                for (final kind in NotifyKind.offered)
                  FbSwitchRow(
                    title: kind.words(l10n),
                    subtitle: kind.detail(l10n),
                    value: prefs.wants(kind),
                    onChanged: (on) =>
                        unawaited(chooseNotify(ref, familyId, kind, on: on)),
                  ),
              ],
            ),
          ),
          if (_onlyHere(l10n) case final note?) PageNote(note),
        ],
      ),
    );
  }

  /// Every family has its own answers. Only somebody in several needs to know.
  String? _onlyHere(L10n l10n) {
    final session = ref.watch(sessionProvider);
    final count = session is SignedIn ? session.memberships?.length ?? 0 : 0;
    final family = ref.watch(familyNowProvider)?.name;
    return count < 2 || family == null
        ? null
        : l10n.settingsNotifyOnly(family: context.format.isolate(family));
  }
}

extension NotifyKindWords on NotifyKind {
  String words(L10n l10n) => switch (this) {
    NotifyKind.arrivals => l10n.settingsNotifyArrivals,
    NotifyKind.battery => l10n.settingsNotifyBattery,
    NotifyKind.chat => l10n.settingsNotifyChat,
    NotifyKind.meds => l10n.settingsNotifyMeds,
    NotifyKind.calendar => l10n.settingsNotifyCalendar,
    NotifyKind.lists => l10n.settingsNotifyLists,
    NotifyKind.moods => l10n.settingsNotifyMoods,
    NotifyKind.family => l10n.settingsNotifyFamily,
  };

  String? detail(L10n l10n) => switch (this) {
    // They ring on the phone itself. The switch is for what others do.
    NotifyKind.meds || NotifyKind.calendar => l10n.settingsNotifyMedsDetail,
    NotifyKind.family => l10n.settingsNotifyFamilyDetail,
    _ => null,
  };
}
