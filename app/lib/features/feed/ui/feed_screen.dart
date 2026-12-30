import 'dart:async';

import 'package:fambrella/features/feed/data/feed_lines.dart';
import 'package:fambrella/features/feed/data/feed_providers.dart';
import 'package:fambrella/features/feed/ui/feed_row.dart';
import 'package:fambrella/features/feed/ui/feed_words.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// "Akış": what happened in the family, the newest first.
class FeedScreen extends ConsumerStatefulWidget {
  const FeedScreen({this.memberId, super.key});

  /// Starts with what one person did, for example from their page.
  final String? memberId;

  @override
  ConsumerState<FeedScreen> createState() => _FeedScreenState();
}

class _FeedScreenState extends ConsumerState<FeedScreen> {
  late String? _memberId = widget.memberId;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final family = ref.watch(familyNowProvider);
    final newest = ref.watch(newestFeedProvider(_memberId));
    final refresh = ref.read(newestFeedProvider(_memberId).notifier).refresh;
    final days = newest.hasError
        ? const <FeedDay>[]
        : ref.watch(feedDaysProvider(_memberId));
    final person = _memberId == null ? null : family?.member(_memberId!);
    final isToday = days.isNotEmpty && days.first.day == ref.watch(dayProvider);
    final isEmpty = !newest.hasError && newest.hasValue && days.isEmpty;

    final header = person == null
        ? null
        : _Person(person, onEverybody: () => _show(null));
    final data = FbData(
      value: newest,
      onRetry: refresh,
      isEmpty: (_) => true,
      empty: person == null
          ? FbEmpty(
              picture: 'places',
              title: l10n.feedEmptyTitle,
              body: l10n.feedEmptyBody,
            )
          : FbEmpty(
              icon: FbIcons.clockCounterClockwise,
              title: l10n.feedNobodyTitle,
              body: l10n.feedNobodyBody(
                name: context.format.isolate(person.name),
              ),
            ),
      builder: (_, _) => const SizedBox.shrink(),
    );
    return FbPage(
      title: isEmpty && person == null
          ? null
          : isToday
          ? l10n.feedToday
          : l10n.feedEarlier,
      actions: [
        if ((family?.active.length ?? 0) > 1 && (!isEmpty || person != null))
          FbIconButton(
            FbIcons.funnel,
            label: l10n.feedFilter,
            onPressed: () => unawaited(_choose(family!)),
          ),
      ],
      onRefresh: refresh,
      bottom: isEmpty && person == null ? _addHome(context) : null,
      slivers: days.isEmpty || family == null
          ? null
          : [
              if (header != null) SliverToBoxAdapter(child: header),
              if (newest.valueOrNull case final saved? when saved.isOffline)
                SliverToBoxAdapter(
                  child: Padding(
                    padding: FbSpace.page.copyWith(bottom: FbSpace.item),
                    child: FbOfflineNote(since: saved.at),
                  ),
                ),
              ..._list(context, days, family),
            ],
      body: days.isNotEmpty && family != null
          ? null
          : header == null
          ? data
          : Column(children: [header, data]),
    );
  }

  List<Widget> _list(
    BuildContext context,
    List<FeedDay> days,
    FamilyState family,
  ) {
    final format = context.format;
    final writer = FeedWriter(format, family);
    final feed = ref.watch(feedProvider(_memberId));

    FeedPerson? personOf(String id) {
      if (family.member(id) case final member?) {
        return (
          name: member.name,
          colorIndex: member.colorIndex,
          photoUrl: member.photoUrl,
        );
      }
      final former = feed.people[id];
      return former == null
          ? null
          : (name: former.name, colorIndex: former.colorIndex, photoUrl: null);
    }

    // Always in the same order, so that the same people look the same.
    final order = {
      for (final (i, member) in family.members.indexed) member.id: i,
    };
    List<FeedPerson> peopleOf(FeedLine line) {
      final ids = [
        for (final id in writer.peopleOf(line))
          // Whose list this is stands above it.
          if (id != _memberId) id,
      ];
      if (line.entries.length > 1) {
        ids.sort((a, b) => (order[a] ?? 99).compareTo(order[b] ?? 99));
      }
      return [for (final id in ids) ?personOf(id)];
    }

    return [
      for (final (i, (:day, :lines)) in days.indexed) ...[
        // The title of the page already says "today".
        if (i > 0 || day != ref.watch(dayProvider))
          SliverToBoxAdapter(
            child: Padding(
              padding: FbSpace.page.copyWith(top: i == 0 ? 0 : 24, bottom: 6),
              child: Semantics(
                header: true,
                child: Text(
                  format.sentence(format.day(day)),
                  style: context.type.heading,
                ),
              ),
            ),
          ),
        SliverList.builder(
          itemCount: lines.length,
          itemBuilder: (_, i) => FeedRow(
            key: ValueKey(lines[i].id),
            time: format.clock(lines[i].at),
            words: writer.write(lines[i]),
            people: peopleOf(lines[i]),
          ),
        ),
      ],
      if (feed.next case final next?)
        // Built only when it comes near the screen, and that is when it loads.
        SliverList.builder(
          itemCount: 1,
          itemBuilder: (_, _) => _Older(
            key: ValueKey(next),
            load: ref.read(feedProvider(_memberId).notifier).loadOlder,
          ),
        ),
    ];
  }

  /// Without a home on the map nobody can arrive there.
  Widget? _addHome(BuildContext context) {
    final places = ref.watch(placesProvider).valueOrNull?.value;
    final canAdd =
        ref.watch(familyNowProvider)?.canEditPlaces == true &&
        places != null &&
        places.every((place) => place.kind != PlaceKind.home);
    return canAdd
        ? FbButton(
            context.l10n.feedAddHome,
            onPressed: () => unawaited(context.push('/places')),
          )
        : null;
  }

  void _show(String? memberId) => setState(() => _memberId = memberId);

  Future<void> _choose(FamilyState family) async {
    final choice = await showFbSheet<({String? id})>(
      context,
      builder: (context) => FbSheet(
        title: context.l10n.feedFilterTitle,
        children: [
          FbChoiceRow(
            leading: const _Everybody(),
            title: context.l10n.feedEverybody,
            selected: _memberId == null,
            onTap: () => Navigator.of(context).pop((id: null)),
          ),
          for (final member in family.meLast)
            if (member.isActive)
              FbChoiceRow(
                leading: MemberAvatar(member, showState: false),
                title: family.isMe(member)
                    ? context.l10n.coreNameYou(name: member.name)
                    : member.name,
                selected: _memberId == member.id,
                onTap: () => Navigator.of(context).pop((id: member.id)),
              ),
        ],
      ),
    );
    if (choice != null && mounted) _show(choice.id);
  }
}

/// Stands where the others have their face.
class _Everybody extends StatelessWidget {
  const _Everybody();

  @override
  Widget build(BuildContext context) => CircleAvatar(
    radius: 22,
    backgroundColor: context.colors.line,
    child: Icon(FbIcons.users, size: 24, color: context.colors.ink),
  );
}

/// Whose list this is, and the way back to everybody.
class _Person extends StatelessWidget {
  const _Person(this.member, {required this.onEverybody});

  final Member member;
  final VoidCallback onEverybody;

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsetsDirectional.fromSTEB(20, 0, 8, 8),
    // In large text the way back moves below the name.
    child: OverflowBar(
      alignment: MainAxisAlignment.spaceBetween,
      children: [
        Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            // The name stands where the words of the lines stand.
            SizedBox(
              width: FbTimeRow.columnOf(context) + FbSpace.item,
              child: Align(
                alignment: AlignmentDirectional.centerStart,
                child: MemberAvatar(member, size: 28, showState: false),
              ),
            ),
            Flexible(child: Text(member.name, style: context.type.label)),
          ],
        ),
        FbButton.quiet(
          context.l10n.feedShowEverybody,
          dense: true,
          onPressed: onEverybody,
        ),
      ],
    ),
  );
}

/// The end of what is loaded: fetches what was before.
class _Older extends StatefulWidget {
  const _Older({required this.load, super.key});

  final Future<void> Function() load;

  @override
  State<_Older> createState() => _OlderState();
}

class _OlderState extends State<_Older> {
  ApiError? _problem;

  @override
  void initState() {
    super.initState();
    unawaited(_load());
  }

  Future<void> _load() async {
    try {
      await widget.load();
    } on ApiError catch (e) {
      if (mounted) setState(() => _problem = e);
    }
  }

  @override
  Widget build(BuildContext context) => switch (_problem) {
    null => const FbSkeletonRows(count: 3),
    final problem => Padding(
      padding: const EdgeInsetsDirectional.fromSTEB(20, 12, 8, 12),
      child: Row(
        children: [
          Expanded(
            child: Text(
              problem.text(context.l10n),
              style: context.type.caption.tinted(context.colors.inkSoft),
            ),
          ),
          FbButton.quiet(
            context.l10n.coreRetry,
            dense: true,
            onPressed: () {
              setState(() => _problem = null);
              unawaited(_load());
            },
          ),
        ],
      ),
    ),
  };
}
