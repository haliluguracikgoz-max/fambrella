import 'dart:async';
import 'dart:math' as math;

import 'package:fambrella/features/places/data/place_alerts.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// "Haber ver … gelince … ayrılınca": everybody except me with two ticks each. A tick
/// counts at once, there is no button.
class AlertGrid extends ConsumerWidget {
  const AlertGrid({required this.placeId, required this.wishes, super.key});

  final String placeId;

  /// What the server knows, with everything that is still on its way there.
  final Wishes wishes;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final people = ref.watch(familyNowProvider)?.others ?? const <Member>[];
    final shares = ref.watch(sharesProvider).valueOrNull?.value;
    final caption = context.type.caption.tinted(context.colors.inkSoft);
    final columns = _Columns.of(context, caption);

    Future<void> change(Member member, Wish wish) async {
      try {
        await ref
            .read(placeWishesProvider(placeId).notifier)
            .set(member.id, wish);
      } on ApiError catch (error) {
        if (context.mounted) showFbToast(context, error.text(context.l10n));
      }
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _Heading(columns: columns, caption: caption),
        for (final (i, member) in people.indexed) ...[
          if (i > 0) const FbHairline(indent: 76),
          switch (_reason(l10n, shares, member)) {
            final reason? => _Unknown(member: member, reason: reason),
            null => _Person(
              member: member,
              wish: wishes[member.id] ?? const Wish(),
              columns: columns,
              onChanged: (wish) => unawaited(change(member, wish)),
            ),
          },
        ],
      ],
    );
  }

  /// Why nobody would hear of this person here. Null when everything works.
  static String? _reason(L10n l10n, Shares? shares, Member member) =>
      switch (shares?[member.id]) {
        _ when member.presence?.isOff ?? false => l10n.coreAppOff,
        null => null,
        MemberShare(:final mine) when mine.now == ShareMode.off =>
          l10n.coreLocationHiddenByMe,
        MemberShare(theirs: ShareMode.off) => l10n.coreLocationHidden,
        MemberShare(theirs: ShareMode.approximate) => l10n.coreApproximate,
        MemberShare() => null,
      };
}

/// "Haber ver", and what the two columns are. Very large words stand above each other.
class _Heading extends StatelessWidget {
  const _Heading({required this.columns, required this.caption});

  final _Columns columns;
  final TextStyle caption;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final style = context.type.heading;
    final heading = Semantics(
      header: true,
      child: Text(l10n.placesTell, style: style),
    );
    // Every tick says by itself what it is for.
    final captions = ExcludeSemantics(
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(l10n.placesArrives, style: caption),
          SizedBox(
            width: columns.step,
            child: Text(
              l10n.placesLeaves,
              style: caption,
              textAlign: TextAlign.end,
            ),
          ),
        ],
      ),
    );
    final needed =
        widthOf(context, l10n.placesTell, style) +
        FbSpace.item +
        widthOf(context, l10n.placesArrives, caption) +
        columns.step;
    return Padding(
      padding: FbSpace.page,
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 40),
        child: LayoutBuilder(
          builder: (context, space) => needed <= space.maxWidth
              ? Row(
                  children: [
                    Expanded(child: heading),
                    captions,
                  ],
                )
              : Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    heading,
                    Align(
                      alignment: AlignmentDirectional.centerEnd,
                      child: captions,
                    ),
                  ],
                ),
        ),
      ),
    );
  }
}

/// Words and circles of a column end on the same line. The box of a tick is larger than
/// its circle and reaches into the margin.
class _Columns {
  const _Columns(this.step);

  factory _Columns.of(BuildContext context, TextStyle caption) => _Columns(
    math.max(
      64,
      widthOf(context, context.l10n.placesLeaves, caption) + FbSpace.x4,
    ),
  );

  /// From the end of the first column to the end of the second.
  final double step;

  static const _mark = 26.0;
  static const _beyond = (FbSize.touch - _mark) / 2;

  double get between => step - FbSize.touch;
  static const end = FbSpace.margin - _beyond;
}

class _Person extends StatelessWidget {
  const _Person({
    required this.member,
    required this.wish,
    required this.columns,
    required this.onChanged,
  });

  final Member member;
  final Wish wish;
  final _Columns columns;
  final ValueChanged<Wish> onChanged;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final name = context.format.isolate(member.name);
    return Padding(
      padding: const EdgeInsetsDirectional.only(
        start: FbSpace.margin,
        end: _Columns.end,
      ),
      child: Row(
        children: [
          Expanded(child: _Who(member)),
          FbCheck(
            value: wish.onArrive,
            label: l10n.placesTellArrives(name: name),
            onChanged: (on) =>
                onChanged(Wish(onArrive: on, onLeave: wish.onLeave)),
          ),
          SizedBox(width: columns.between),
          FbCheck(
            value: wish.onLeave,
            label: l10n.placesTellLeaves(name: name),
            onChanged: (on) =>
                onChanged(Wish(onArrive: wish.onArrive, onLeave: on)),
          ),
        ],
      ),
    );
  }
}

/// Somebody of whom nothing can be heard here stays in the list, with the reason. What
/// was ticked before is kept for the day it works again.
class _Unknown extends StatelessWidget {
  const _Unknown({required this.member, required this.reason});

  final Member member;
  final String reason;

  @override
  Widget build(BuildContext context) => MergeSemantics(
    child: Padding(
      padding: FbSpace.page,
      child: Wrap(
        alignment: WrapAlignment.spaceBetween,
        crossAxisAlignment: WrapCrossAlignment.center,
        spacing: FbSpace.item,
        children: [
          _Who(member, isPale: true),
          Text(
            reason,
            style: context.type.caption.tinted(context.colors.inkSoft),
          ),
        ],
      ),
    ),
  );
}

class _Who extends StatelessWidget {
  const _Who(this.member, {this.isPale = false});

  final Member member;
  final bool isPale;

  @override
  Widget build(BuildContext context) => ConstrainedBox(
    constraints: const BoxConstraints(minHeight: 56),
    child: Row(
      mainAxisSize: isPale ? MainAxisSize.min : MainAxisSize.max,
      spacing: FbSpace.item,
      children: [
        FbAvatar(
          name: member.name,
          colorIndex: member.colorIndex,
          photoUrl: member.photoUrl,
          size: 44,
          state: isPale ? FbPersonState.waiting : FbPersonState.ok,
        ),
        Flexible(
          child: FbWholeWords(
            child: Text(
              context.format.standing(member.name),
              style: context.type.body.tinted(
                isPale ? context.colors.inkSoft : context.colors.ink,
              ),
            ),
          ),
        ),
      ],
    ),
  );
}
