import 'dart:async';
import 'dart:math' as math;

import 'package:fambrella/features/places/data/place_alerts.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// "Haber ver … gelince … ayrılınca": everybody except me with two ticks each. A tick
/// counts at once, there is no button. In large letters there are no columns, but two
/// answers below every name.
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

    Future<void> change(Member member, Wish wish) async {
      try {
        await ref
            .read(placeWishesProvider(placeId).notifier)
            .set(member.id, wish);
      } on ApiError catch (error) {
        if (context.mounted) showFbToast(context, error.text(context.l10n));
      }
    }

    return LayoutBuilder(
      builder: (context, space) {
        final columns = _Columns.of(context, space.maxWidth);
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _Heading(columns),
            for (final (i, member) in people.indexed) ...[
              if (i > 0) const FbHairline(indent: _besideFace),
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
      },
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

/// From the edge of the screen to the names.
const _besideFace = FbSpace.margin + _Who.face + FbSpace.item;

/// "Haber ver", and what the two columns are.
class _Heading extends StatelessWidget {
  const _Heading(this.columns);

  final _Columns? columns;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final caption = _Columns.captionOf(context);
    return Padding(
      padding: FbSpace.page,
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 40),
        child: Row(
          children: [
            Expanded(
              child: Semantics(
                header: true,
                child: Text(l10n.placesTell, style: context.type.heading),
              ),
            ),
            // Every tick says by itself what it is for.
            if (columns case final columns?) ...[
              ExcludeSemantics(child: Text(l10n.placesArrives, style: caption)),
              ExcludeSemantics(
                child: SizedBox(
                  width: columns.step,
                  child: Text(
                    l10n.placesLeaves,
                    style: caption,
                    textAlign: TextAlign.end,
                  ),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

/// Words and circles of a column end on the same line. The box of a tick is larger than
/// its circle and reaches into the margin.
class _Columns {
  const _Columns(this.step);

  /// Null where names and heads would touch.
  static _Columns? of(BuildContext context, double width) {
    if (context.textScale > 1.15) return null;
    final l10n = context.l10n;
    final caption = captionOf(context);
    final step = math.max(
      64.0,
      widthOf(context, l10n.placesLeaves, caption) + FbSpace.x4,
    );
    final heading =
        widthOf(context, l10n.placesTell, context.type.heading) +
        FbSpace.item +
        widthOf(context, l10n.placesArrives, caption) +
        step;
    return heading <= width - 2 * FbSpace.margin ? _Columns(step) : null;
  }

  static TextStyle captionOf(BuildContext context) =>
      context.type.caption.tinted(context.colors.inkSoft);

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

  /// Null: the answers stand below the name.
  final _Columns? columns;
  final ValueChanged<Wish> onChanged;

  void _arrives(bool on) =>
      onChanged(Wish(onArrive: on, onLeave: wish.onLeave));
  void _leaves(bool on) =>
      onChanged(Wish(onArrive: wish.onArrive, onLeave: on));

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final name = context.format.isolate(member.name);
    final arrives = l10n.placesTellArrives(name: name);
    final leaves = l10n.placesTellLeaves(name: name);
    final columns = this.columns;
    if (columns == null) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(padding: FbSpace.page, child: _Who(member)),
          Padding(
            padding: const EdgeInsetsDirectional.only(
              start: _besideFace,
              end: FbSpace.margin,
              bottom: FbSpace.x2,
            ),
            child: Wrap(
              spacing: FbSpace.x4,
              children: [
                _Answer(
                  l10n.placesArrives,
                  value: wish.onArrive,
                  label: arrives,
                  onChanged: _arrives,
                ),
                _Answer(
                  l10n.placesLeaves,
                  value: wish.onLeave,
                  label: leaves,
                  onChanged: _leaves,
                ),
              ],
            ),
          ),
        ],
      );
    }
    return Padding(
      padding: const EdgeInsetsDirectional.only(
        start: FbSpace.margin,
        end: _Columns.end,
      ),
      child: Row(
        children: [
          Expanded(child: _Who(member)),
          FbCheck(value: wish.onArrive, label: arrives, onChanged: _arrives),
          SizedBox(width: columns.between),
          FbCheck(value: wish.onLeave, label: leaves, onChanged: _leaves),
        ],
      ),
    );
  }
}

/// A tick with its word behind it. Both are what one touches.
class _Answer extends StatelessWidget {
  const _Answer(
    this.word, {
    required this.value,
    required this.label,
    required this.onChanged,
  });

  final String word;
  final bool value;

  /// Spoken: what is checked, and for whom.
  final String label;
  final ValueChanged<bool> onChanged;

  @override
  Widget build(BuildContext context) => Semantics(
    container: true,
    checked: value,
    label: label,
    onTap: () => onChanged(!value),
    excludeSemantics: true,
    child: GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: () => onChanged(!value),
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: FbSize.touch),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          spacing: FbSpace.x2,
          children: [
            FbCheckMark(value: value),
            Flexible(child: Text(word, style: context.type.caption)),
          ],
        ),
      ),
    ),
  );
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

  static const face = 44.0;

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
          size: face,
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
