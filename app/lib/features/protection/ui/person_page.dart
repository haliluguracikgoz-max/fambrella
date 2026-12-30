import 'package:fambrella/features/protection/data/settings.dart';
import 'package:fambrella/features/protection/data/their_protection.dart';
import 'package:fambrella/features/protection/ui/rows.dart';
import 'package:fambrella/features/protection/ui/setting_words.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Whether somebody else can be reached, for whoever looks after them. Nothing can be put
/// right from afar: the page says how it is and where they find it themselves.
class PersonProtectionPage extends ConsumerWidget {
  const PersonProtectionPage(this.memberId, {super.key});

  final String memberId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final family = ref.watch(familyNowProvider);
    final member = family?.member(memberId);
    if (family == null ||
        member == null ||
        !family.canSee(member, Private.safety)) {
      return FbPage(
        body: family == null ? const FbSkeletonRows() : const FbGone(),
      );
    }
    final value = ref.watch(theirProtectionProvider(memberId));
    Future<void> refresh() =>
        ref.read(theirProtectionProvider(memberId).notifier).refresh();
    final theirs = value.hasError ? null : value.valueOrNull?.value;
    final news = theirs == null
        ? null
        : _News.of(theirs, member, context.format);
    return FbPage(
      title: news?.title ?? context.l10n.protectionTitle,
      subtitle: news?.means,
      face: FbAvatar(
        name: member.name,
        colorIndex: member.colorIndex,
        photoUrl: member.photoUrl,
        size: FbHead.faceSize,
        state: news?.face ?? FbPersonState.ok,
      ),
      onRefresh: refresh,
      bottom: (news?.isWrong ?? false) && canCall(member)
          ? FbButton(
              context.l10n.protectionCall,
              icon: FbIcons.phone,
              onPressed: () => callPhone(context, member.phone!),
            )
          : null,
      body: FbData(
        value: value,
        onRetry: refresh,
        builder: (context, theirs) =>
            _Rows(theirs, news: _News.of(theirs, member, context.format)),
      ),
    );
  }
}

/// How it is, in the order in which it matters.
@immutable
class _News {
  const _News(
    this.title,
    this.means, {
    this.face = FbPersonState.ok,
    this.isWrong = true,
    this.settings,
  });

  factory _News.of(TheirProtection theirs, Member member, FbFormat format) {
    final l10n = format.l10n;
    final name = format.isolate(member.firstName);
    final presence = member.presence;
    if (theirs.isAppOff) {
      return _News(
        l10n.protectionOfAppOff(name: name),
        l10n.protectionOfAppOffMeans,
        face: FbPersonState.paused,
      );
    }
    if (presence?.state == PresenceState.paused) {
      return _News(
        l10n.protectionOfOff(name: name),
        l10n.protectionOfOffMeans,
        face: FbPersonState.paused,
      );
    }
    if (theirs.reportedAt == null) {
      return _News(
        l10n.protectionOfUnknown(name: name),
        l10n.protectionOfUnknownMeans,
        face: theirs.isConnected ? FbPersonState.ok : FbPersonState.noSignal,
      );
    }
    final settings = presence?.ringer == Ringer.totalSilence
        ? theirs.settings.asMute()
        : theirs.settings;
    if (!theirs.isConnected) {
      final last = theirs.lastSeenAt;
      return _News(
        l10n.protectionOfNoLink(name: name),
        last == null ? null : l10n.protectionOfLastSeen(ago: format.ago(last)),
        face: FbPersonState.noSignal,
        settings: settings,
      );
    }
    return settings.isReady
        ? _News(
            l10n.protectionOfReady(name: name),
            null,
            isWrong: false,
            settings: settings,
          )
        : _News(
            l10n.protectionOf(name: name, n: settings.missing.length),
            l10n.protectionOfMeans,
            settings: settings,
          );
  }

  final String title;
  final String? means;

  /// The face says what the title says, also when the family has heard something else.
  final FbPersonState face;
  final bool isWrong;

  /// Null when they say nothing at the moment.
  final PhoneSettings? settings;
}

class _Rows extends StatelessWidget {
  const _Rows(this.theirs, {required this.news});

  final TheirProtection theirs;
  final _News news;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final settings = news.settings;
    if (settings == null) return const SizedBox.shrink();
    final faults = faultsIn(settings, l10n, ofOther: true);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final (i, fault) in faults.indexed) ...[
          if (i > 0) const FbHairline(indent: 60),
          FaultRow(fault, isFirst: i == 0),
        ],
        if (faults.isNotEmpty) const SizedBox(height: 24),
        if (theirs.isConnected) QuietRow(l10n.protectionConnectedNow),
        FineSettings(settings, ofOther: true),
        if (faults.isNotEmpty)
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 20, 20, FbSpace.item),
            child: Text(
              l10n.protectionOnlyThere,
              style: context.type.caption.copyWith(
                color: context.colors.inkSoft,
              ),
            ),
          ),
      ],
    );
  }
}
