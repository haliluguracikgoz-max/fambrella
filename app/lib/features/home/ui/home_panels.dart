import 'dart:async';

import 'package:fambrella/features/home/ui/home_sheet.dart';
import 'package:fambrella/features/home/ui/today_part.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Lights somebody, or everybody with null.
typedef Lights = void Function(String? memberId);

/// How much of the page a list of people takes: four rows, and the next one peeps out.
const _list = 0.402;

/// Before the family is there, or when it cannot be fetched.
HomePanel familyPanel(WidgetRef ref) {
  final family = ref.watch(familyProvider);
  return HomePanel(
    about: ('family', family.hasError),
    part: _list,
    body: FbData(
      value: family,
      onRetry: ref.read(familyProvider.notifier).refresh,
      builder: (_, _) => const SizedBox.shrink(),
    ),
  );
}

/// Everybody else: where they are, each on one row. A tap lights them.
HomePanel everybodyPanel(FamilyState family, Lights light) => HomePanel(
  about: 'everybody',
  part: _list,
  body: Padding(
    padding: const EdgeInsets.only(top: 4, bottom: 8),
    child: _People(
      family,
      light,
      last: family.active.length > 2 ? const _AskEverybody() : null,
    ),
  ),
);

/// Nobody else has joined yet.
HomePanel alonePanel(FamilyState family) => HomePanel(
  about: 'alone',
  title: _Alone(family),
  body: const SizedBox.shrink(),
);

/// The protection is switched off on this phone. Nobody can push the button out of sight.
HomePanel protectionOffPanel(
  BuildContext context,
  WidgetRef ref,
  FamilyState family,
  Lights light,
) {
  final l10n = context.l10n;
  return HomePanel(
    about: 'protection off',
    part: 0.525,
    title: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _Head(
          title: l10n.homeProtectionOff,
          line: _Line(l10n.homeProtectionOffBody),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 20, 20, 12),
          child: FbButton(
            l10n.homeSwitchOn,
            onPressed: () => unawaited(ref.read(fbCoreProvider).resume()),
          ),
        ),
      ],
    ),
    body: Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: _People(family, light),
    ),
  );
}

/// Where I am, and who sees me there.
HomePanel myPanel(
  BuildContext context,
  WidgetRef ref,
  FamilyState family,
  Lights light,
) {
  final me = family.me;
  final card = personCardOf(context, ref, me);
  return HomePanel(
    about: (me.id, card != null),
    title: card == null
        ? _MyHead(me, onClose: () => light(null))
        : _Card(card, onClose: () => light(null)),
    beginsWithSun: card is SunCard,
    actions: card == null ? _actions(family, me) : null,
    body: TodayPart(me),
    more: PersonActionRows(family: family, member: me),
  );
}

/// What this phone may know about somebody else, and what one can do for them.
HomePanel personPanel(
  BuildContext context,
  WidgetRef ref,
  FamilyState family,
  Member member,
  Lights light, {
  required bool hasMap,
}) {
  void close() => light(null);
  final rows = PersonActionRows(family: family, member: member);
  final card = personCardOf(context, ref, member);
  if (card != null) {
    return HomePanel(
      about: (member.id, 'card'),
      title: _Card(card, onClose: close),
      beginsWithSun: card is SunCard,
      body: TodayPart(member),
      more: rows,
    );
  }

  final sight = _Sight.of(
    member,
    ref.watch(locationsProvider).valueOrNull?.value ?? const Locations(),
  );
  final isPaused = member.presence?.state == PresenceState.paused;
  final isOff = member.presence?.isOff ?? false;
  final head = _PersonHead(member, sight, hasMap: hasMap, onClose: close);
  final day = sight == _Sight.exact && !isOff
      ? TodayPart(
          member,
          switchedOffAt: isPaused ? member.presence?.lastSeenAt : null,
        )
      : const SizedBox(height: FbSpace.x6);
  if (isPaused) {
    final hasAlarms = ref.watch(licenceProvider)?.hasAlarmsWhenOff ?? true;
    return HomePanel(
      about: (member.id, 'protection off', sight),
      title: head,
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _WhatGetsThrough(family, member),
          const SizedBox(height: 16),
          Padding(
            padding: FbSpace.page,
            child: _Line(
              !isOff
                  ? context.l10n.homeTheirProtectionOff
                  : hasAlarms
                  ? context.l10n.coreAppOffMeans
                  : context.l10n.coreAppOffMeansAll,
            ),
          ),
          day,
        ],
      ),
      more: rows,
    );
  }
  final actions = _actions(family, member);
  if (sight == _Sight.hiddenByMe) {
    final comesFirst = _buttonComesFirst(context);
    return HomePanel(
      about: (member.id, sight),
      title: head,
      actions: comesFirst ? null : actions,
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _ShareAgain(member),
          if (comesFirst) ...[actions, const SizedBox(height: 20)],
        ],
      ),
      more: rows,
    );
  }
  return HomePanel(
    about: (member.id, sight),
    title: head,
    actions: actions,
    body: day,
    more: rows,
  );
}

/// In very large text the filled button stands directly below the title. After everything
/// else it would be out of sight on a sheet that leaves something of the map.
bool _buttonComesFirst(BuildContext context) => context.textScale > 1.5;

/// The round buttons, with the distance to the title above them.
Widget _actions(FamilyState family, Member member) => Padding(
  padding: const EdgeInsets.only(top: 20),
  child: PersonQuickActions(family: family, member: member),
);

/// How exactly I may see somebody.
enum _Sight {
  exact,
  approximate,
  hidden,
  hiddenByMe;

  factory _Sight.of(Member member, Locations locations) =>
      switch (locations.hidden[member.id]) {
        HiddenReason.them => hidden,
        HiddenReason.me => hiddenByMe,
        HiddenReason.noData || null =>
          locations[member.id]?.approximate ?? false ? approximate : exact,
      };
}

/// The title, one line and the way back to everybody.
class _Head extends StatelessWidget {
  const _Head({required this.title, this.line, this.onTap, this.onClose});

  final String title;
  final Widget? line;
  final VoidCallback? onTap;
  final VoidCallback? onClose;

  @override
  Widget build(BuildContext context) {
    final words = Padding(
      padding: EdgeInsetsDirectional.only(
        start: FbSpace.margin,
        end: onClose == null ? FbSpace.margin : 4,
        top: 8,
        bottom: 4,
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [FbTitle(title), ?line],
      ),
    );
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Expanded(
          child: onTap == null
              ? words
              : FbTap(
                  onTap: onTap,
                  child: SizedBox(width: double.infinity, child: words),
                ),
        ),
        if (onClose != null)
          Padding(
            padding: const EdgeInsetsDirectional.only(end: 4),
            child: FbIconButton(
              FbIcons.x,
              label: context.l10n.coreClose,
              onPressed: onClose,
            ),
          ),
      ],
    );
  }
}

/// Room under the umbrella, or for whom it is kept already.
class _Alone extends ConsumerWidget {
  const _Alone(this.family);

  final FamilyState family;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final invited = [
      for (final member in family.members)
        if (!member.isActive) member,
    ];
    // Only those who may invite know of an invitation without a name.
    final invites = family.canManage
        ? ref.watch(invitesProvider).valueOrNull?.value
        : null;
    return FbLiveBuilder(
      builder: (context) {
        final nameless = [
          for (final invite in invites ?? const <Invite>[])
            if (invite.memberId == null && invite.isOpen) invite,
        ];
        final ids = [
          for (final member in invited) member.id,
          for (final invite in nameless) invite.id,
        ];
        final line = _Line(
          ids.isEmpty ? l10n.homeAloneBody : l10n.homeKeptBody,
        );
        final comesFirst = _buttonComesFirst(context);
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _Head(
              title: ids.isEmpty
                  ? l10n.homeAlone
                  : invited.isEmpty
                  ? l10n.homeKeptNameless(n: nameless.length)
                  : l10n.homeKept(
                      n: invited.length,
                      names: context.format.names([
                        for (final member in invited) member.name,
                      ]),
                    ),
              line: comesFirst ? null : line,
            ),
            SizedBox(height: comesFirst ? FbSpace.item : 20),
            if (family.canManage)
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
                child: FbButton(
                  ids.isEmpty
                      ? l10n.homeAloneInvite
                      : l10n.homeKeptOpen(n: ids.length),
                  onPressed: () => unawaited(
                    context.push<void>(switch (ids) {
                      [] => Links.inviteSomebody,
                      [final id] => Links.invitation(id),
                      _ => Links.family,
                    }),
                  ),
                ),
              ),
            if (comesFirst)
              Padding(
                padding: const EdgeInsets.fromLTRB(20, 0, 20, 20),
                child: line,
              ),
          ],
        );
      },
    );
  }
}

/// Quiet words below a title.
class _Line extends StatelessWidget {
  const _Line(this.text);

  final String text;

  @override
  Widget build(BuildContext context) =>
      Text(text, style: context.type.body.tinted(context.colors.inkSoft));
}

/// What a feature says about somebody in place of everything else, like a trip. It leaves
/// room for the button at the end of its first line.
class _Card extends StatelessWidget {
  const _Card(this.card, {required this.onClose});

  final Widget card;
  final VoidCallback onClose;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final isSun = card is SunCard;
    return Stack(
      children: [
        Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Container(height: 8, color: isSun ? c.sun : null),
            card,
          ],
        ),
        PositionedDirectional(
          top: 0,
          end: 4,
          child: FbIconButton(
            FbIcons.x,
            label: context.l10n.coreClose,
            color: isSun ? c.onSun : null,
            onPressed: onClose,
          ),
        ),
      ],
    );
  }
}

class _PersonHead extends ConsumerWidget {
  const _PersonHead(
    this.member,
    this.sight, {
    required this.hasMap,
    required this.onClose,
  });

  final Member member;
  final _Sight sight;
  final bool hasMap;
  final VoidCallback onClose;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final headline = headlineOf(context, ref, member);
    if (headline != null) {
      return _Head(
        title: headline.title,
        line: switch (headline.line) {
          final line? => _Line(line),
          null => null,
        },
        onTap: () => unawaited(
          context.push<void>(headline.link ?? Links.person(member.id)),
        ),
        onClose: onClose,
      );
    }
    final words = ref.watch(wordsProvider);
    final today = sight == _Sight.exact ? _todayOf(ref, member) : null;
    // That somebody cannot be seen matters less than that their phone is off.
    final isReachable = switch (member.presence?.state) {
      PresenceState.ok || PresenceState.lowBattery || null => true,
      _ => false,
    };
    final share = ref.watch(
      sharesProvider.select((read) => read.valueOrNull?.value[member.id]),
    );
    return FbLiveBuilder(
      builder: (context) {
        final l10n = context.l10n;
        final now = words(member, context.format, today: today);
        return _Head(
          title: now.title,
          line: PersonLine(
            now,
            where: !isReachable
                ? null
                : switch (sight) {
                    _Sight.approximate when hasMap => l10n.homeInsideCircle,
                    _Sight.hiddenByMe => context.format.upTo(
                      share?.mine.ends,
                      l10n.coreLocationHiddenByMe,
                    ),
                    _ => null,
                  },
          ),
          onTap: () => unawaited(context.push<void>(Links.person(member.id))),
          onClose: onClose,
        );
      },
    );
  }
}

class _MyHead extends ConsumerWidget {
  const _MyHead(this.me, {required this.onClose});

  final Member me;
  final VoidCallback onClose;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final words = ref.watch(wordsProvider);
    final today = _todayOf(ref, me);
    final isKnown = ref.watch(
      locationsProvider.select(
        (read) => read.valueOrNull?.value[me.id] != null,
      ),
    );
    final shares = ref.watch(sharesProvider).valueOrNull?.value;
    final problem = ref.watch(sendingProblemProvider);
    return FbLiveBuilder(
      builder: (context) {
        final l10n = context.l10n;
        final now = words(me, context.format, today: today);
        return _Head(
          title: switch (now.spot) {
            final spot? => l10n.homeMe(spot: spot.name),
            null => me.name,
          },
          line: PersonLine(
            now,
            where: isKnown || now.spot != null ? null : l10n.homeMeUnknown,
            end: shares == null
                ? null
                : context.format.seenBy(shares.seenBy, problem: problem),
          ),
          onTap: () => unawaited(context.push<void>(Links.person(me.id))),
          onClose: onClose,
        );
      },
    );
  }
}

/// Knows since when somebody is on the way, or somewhere without a name.
HistoryDay? _todayOf(WidgetRef ref, Member member) => ref
    .watch(historyProvider((memberId: member.id, day: ref.watch(dayProvider))))
    .valueOrNull
    ?.value;

/// Whoever has switched the protection off still hears a call and reads a message, and
/// so does somebody on whose phone Fambrella is off.
class _WhatGetsThrough extends ConsumerWidget {
  const _WhatGetsThrough(this.family, this.member);

  final FamilyState family;
  final Member member;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final actions = quickActionsOf(ref, family, member);
    if (actions.isEmpty) return const SizedBox.shrink();
    if (actions.length > 2) return _actions(family, member);

    void press(PersonAction action) => action.onPressed(context, ref, member);
    // A call comes last among the round buttons, but it is what gets through at once.
    final [...others, surest] = actions;
    final first = FbButton(
      surest.label(context.l10n),
      icon: surest.icon,
      onPressed: () => press(surest),
    );
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 20, 20, 0),
      child: others.isEmpty
          ? first
          : FbTwoButtons(
              first,
              FbButton.outline(
                others.single.label(context.l10n),
                icon: others.single.icon,
                expand: true,
                onPressed: () => press(others.single),
              ),
            ),
    );
  }
}

/// I have switched my location off for somebody, so neither sees the other.
class _ShareAgain extends ConsumerWidget {
  const _ShareAgain(this.member);

  final Member member;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final share = ref.watch(
      sharesProvider.select((read) => read.valueOrNull?.value[member.id]),
    );
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 24, 20, 20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        spacing: FbSpace.item,
        children: [
          FbButton(
            l10n.homeShareAgain,
            onPressed: share == null
                ? null
                : () => unawaited(shareAgain(context, ref, share)),
          ),
          Text(
            share?.theirs == ShareMode.off
                ? l10n.homeShareAgainOneWay
                : l10n.homeShareAgainBody,
            style: context.type.caption.tinted(context.colors.inkSoft),
            textAlign: TextAlign.center,
          ),
        ],
      ),
    );
  }
}

/// Everybody but me, with hairlines that start at the names.
class _People extends StatelessWidget {
  const _People(this.family, this.light, {this.last});

  final FamilyState family;
  final Lights light;
  final Widget? last;

  @override
  Widget build(BuildContext context) => FbGroup.people(
    children: [
      for (final member in family.others)
        _PersonRow(member, onTap: () => light(member.id)),
      ?last,
    ],
  );
}

class _PersonRow extends ConsumerWidget {
  const _PersonRow(this.member, {required this.onTap});

  final Member member;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final words = ref.watch(wordsProvider);
    final state = ref.watch(
      locationsProvider.select(
        (read) =>
            (read.valueOrNull?.value ?? const Locations()).stateOf(member),
      ),
    );
    return _Row(
      onTap: onTap,
      leading: FbAvatar(
        name: member.name,
        colorIndex: member.colorIndex,
        photoUrl: member.photoUrl,
        // The line below the name says it.
        state: state == FbPersonState.lowBattery ? FbPersonState.ok : state,
      ),
      child: FbLiveBuilder(
        builder: (context) {
          final now = words(member, context.format);
          return Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              FbWholeWords(child: Text(now.title, style: context.type.body)),
              PersonLine.small(now),
            ],
          );
        },
      ),
    );
  }
}

/// What goes to everybody stands where everybody is, and says what a tap sends.
class _AskEverybody extends StatelessWidget {
  const _AskEverybody();

  @override
  Widget build(BuildContext context) => _Row(
    onTap: () => unawaited(context.push<void>(Links.askEverybody)),
    leading: const SizedBox(width: 44, child: Icon(FbIcons.handWaving)),
    child: Text(context.l10n.homeAskEverybody, style: context.type.body),
  );
}

class _Row extends StatelessWidget {
  const _Row({required this.leading, required this.child, required this.onTap});

  final Widget leading;
  final Widget child;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => FbTap(
    onTap: onTap,
    child: ConstrainedBox(
      constraints: const BoxConstraints(minHeight: 60),
      child: Padding(
        padding: const EdgeInsets.symmetric(
          horizontal: FbSpace.margin,
          vertical: 8,
        ),
        child: Row(
          spacing: FbSpace.item,
          children: [
            leading,
            Expanded(child: child),
          ],
        ),
      ),
    ),
  );
}
