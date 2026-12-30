import 'dart:async';

import 'package:fambrella/features/feed/data/feed_lines.dart';
import 'package:fambrella/features/feed/data/feed_providers.dart';
import 'package:fambrella/features/feed/ui/feed_row.dart';
import 'package:fambrella/features/feed/ui/feed_words.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// "Akış": what happened in the family, the newest first.
class FeedScreen extends ConsumerWidget {
  const FeedScreen({this.memberId, super.key});

  /// Only what this person did. The faces at the end of the lines lead here.
  final String? memberId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final family = ref.watch(familyNowProvider);
    final newest = ref.watch(newestFeedProvider(memberId));
    final feed = ref.watch(feedProvider(memberId));
    final refresh = ref.read(newestFeedProvider(memberId).notifier).refresh;
    final person = family?.member(memberId ?? '');
    final days = family == null || newest.hasError
        ? const <_Day>[]
        : _days(context, ref, family);
    // What only a newer app understands may be all there is so far.
    final hasMore = !newest.hasError && feed.next != null;
    final isEmpty =
        newest.hasValue && !newest.hasError && days.isEmpty && !hasMore;

    final hasList = days.isNotEmpty || hasMore;

    return FbPage(
      title: switch (person) {
        null when isEmpty => null,
        null => _titleOf(context, ref, days.firstOrNull?.day),
        // The name stands above the list, beside the face.
        _ when hasList => null,
        Member(:final name) => name,
      },
      onRefresh: refresh,
      bottom: isEmpty && person == null ? _addHome(context, ref) : null,
      slivers: !hasList
          ? null
          : [
              if (person != null) SliverToBoxAdapter(child: _Person(person)),
              if (newest.valueOrNull case final saved? when saved.isOffline)
                SliverToBoxAdapter(
                  child: Padding(
                    padding: FbSpace.page.copyWith(bottom: FbSpace.item),
                    child: FbOfflineNote(since: saved.at),
                  ),
                ),
              _list(context, ref, days, feed.next),
            ],
      body: hasList
          ? null
          : FbData(
              value: newest,
              onRetry: refresh,
              isEmpty: (_) => true,
              empty: FbEmpty(
                picture: 'places',
                title: l10n.feedEmptyTitle,
                body: l10n.feedEmptyBody,
              ),
              builder: (_, _) => const SizedBox.shrink(),
            ),
    );
  }

  /// The first day is the title, the others are headings.
  String _titleOf(BuildContext context, WidgetRef ref, DateTime? first) {
    final today = ref.watch(dayProvider);
    if (first == null) return context.l10n.feedEarlier;
    if (first == today) return context.l10n.feedToday;
    if (first == DateTime(today.year, today.month, today.day - 1)) {
      return context.l10n.feedYesterday;
    }
    return context.format.sentence(context.format.day(first));
  }

  /// The lines as they are shown, without what nobody can read here.
  List<_Day> _days(BuildContext context, WidgetRef ref, FamilyState family) {
    final former = ref.watch(feedProvider(memberId)).people;
    final writer = FeedWriter(context.format, family, former: former);

    FeedPerson? personOf(String id) =>
        switch ((family.member(id), former[id])) {
          (final member?, _) => (
            name: member.name,
            colorIndex: member.colorIndex,
            photoUrl: member.photoUrl,
          ),
          (_, final former?) => (
            name: former.name,
            colorIndex: former.colorIndex,
            photoUrl: null,
          ),
          _ => null,
        };

    // Always in the same order, so that the same people look the same.
    final order = {
      for (final (i, member) in family.members.indexed) member.id: i,
    };
    Widget row(FeedLine line, FeedWords words) {
      final ids = [
        for (final id in writer.peopleOf(line))
          // The title already says whose list this is.
          if (id != memberId) id,
      ]..sort((a, b) => (order[a] ?? 99).compareTo(order[b] ?? 99));
      final members = [for (final id in ids) ?family.member(id)];
      return FeedRow(
        key: ValueKey(line.id),
        time: context.format.clock(line.at),
        words: words,
        people: [for (final id in ids) ?personOf(id)],
        onPeople: members.isEmpty
            ? null
            : () => unawaited(_show(context, members)),
        peopleLabel: members.length == 1
            ? context.l10n.feedOnlyOne(
                name: context.format.isolate(members.single.name),
              )
            : context.l10n.feedChoose,
      );
    }

    return [
      for (final (:day, :lines) in ref.watch(feedDaysProvider(memberId)))
        if ([
              for (final line in lines)
                if (writer.write(line) case final words?) row(line, words),
            ]
            case final rows when rows.isNotEmpty)
          (day: day, rows: rows),
    ];
  }

  Widget _list(
    BuildContext context,
    WidgetRef ref,
    List<_Day> days,
    String? next,
  ) {
    final items = [
      for (final (i, (:day, :rows)) in days.indexed) ...[
        if (i > 0 || memberId != null) _Heading(day, isFirst: i == 0),
        ...rows,
      ],
      if (next != null)
        _Older(
          key: ValueKey(next),
          load: ref.read(feedProvider(memberId).notifier).loadOlder,
        ),
    ];
    // One list for everything: its end is built when it comes near the screen, and that
    // is when it loads what was before.
    return SliverList.builder(
      itemCount: items.length,
      itemBuilder: (_, i) => items[i],
    );
  }

  /// Without a home on the map nobody can arrive there.
  Widget? _addHome(BuildContext context, WidgetRef ref) {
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

  /// One page further, so that "back" shows everybody again.
  static Future<void> _show(BuildContext context, List<Member> members) async {
    final member = members.length == 1
        ? members.single
        : await showFbSheet<Member>(
            context,
            builder: (context) => FbSheet(
              title: context.l10n.feedChoose,
              children: [
                for (final member in members)
                  FbRow(
                    leading: MemberAvatar(member, showState: false),
                    title: member.name,
                    chevron: false,
                    onTap: () => Navigator.of(context).pop(member),
                  ),
              ],
            ),
          );
    if (member == null || !context.mounted) return;
    unawaited(context.push('/feed?member=${member.id}'));
  }
}

/// Whose list it is, as on the person's own page.
class _Person extends StatelessWidget {
  const _Person(this.member);

  final Member member;

  @override
  Widget build(BuildContext context) => Padding(
    padding: FbSpace.page.copyWith(top: FbSpace.x1, bottom: FbSpace.x6),
    child: Row(
      spacing: FbSpace.item,
      children: [
        Expanded(
          child: Semantics(
            header: true,
            child: Text(member.name, style: context.type.title),
          ),
        ),
        MemberAvatar(member, size: 60, showState: false),
      ],
    ),
  );
}

typedef _Day = ({DateTime day, List<Widget> rows});

class _Heading extends StatelessWidget {
  const _Heading(this.day, {required this.isFirst});

  final DateTime day;
  final bool isFirst;

  @override
  Widget build(BuildContext context) => Padding(
    padding: FbSpace.page.copyWith(top: isFirst ? 0 : 24, bottom: 6),
    child: Semantics(
      header: true,
      child: Text(
        context.format.sentence(context.format.day(day)),
        style: context.type.heading,
      ),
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
