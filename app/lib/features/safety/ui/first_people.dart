import 'dart:async';

import 'package:fambrella/features/safety/ui/not_watched.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Who hears first of [member], for the texts that speak to the person who reads them.
@immutable
class FirstPeople {
  factory FirstPeople(FamilyState family, Member member) {
    final all = family.alarmContactsOf(member);
    return FirstPeople._(
      family,
      member,
      all: all,
      people: [
        for (final person in all)
          if (!person.hearsNothing) person,
      ],
      hasOthers: family.active.any(
        (other) => other.id != member.id && !other.hearsNothing,
      ),
    );
  }

  const FirstPeople._(
    this.family,
    this.member, {
    required this.all,
    required this.people,
    required this.hasOthers,
  });

  final FamilyState family;
  final Member member;

  /// With those whose app is off, so that one can choose somebody else.
  final List<Member> all;

  /// Who does hear it. When this is empty, everybody else in the family does.
  final List<Member> people;

  /// Whether there is anybody at all whose app is on.
  final bool hasOthers;

  /// They hear nothing first, whatever was chosen.
  List<Member> get silent => [
    for (final person in all)
      if (person.hearsNothing) person,
  ];

  bool get _hasMe => people.any(family.isMe);

  /// Picks the sentence: only the reader, the reader and others, one other, others, the
  /// whole family, nobody.
  String get who => switch (people.length) {
    0 => hasOthers ? 'family' : 'nobody',
    1 => _hasMe ? 'you' : 'one',
    _ => _hasMe ? 'both' : 'many',
  };

  /// "sen, Nermin ve Kemal"
  String names(BuildContext context) => context.format.names([
    if (_hasMe) context.l10n.safetyYou,
    for (final person in people)
      if (!family.isMe(person)) person.name,
  ]);
}

/// The same people as in the title, to look at and to change.
class FirstFaces extends StatelessWidget {
  const FirstFaces(this.first, {super.key});

  final FirstPeople first;

  @override
  Widget build(BuildContext context) {
    final silent = first.silent;
    if (silent.isEmpty) return _faces(context);
    final l10n = context.l10n;
    final n = silent.length;
    final names = context.format.names([
      for (final person in silent) person.name,
    ]);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _faces(context),
        if (first.hasOthers)
          NotWatched(
            l10n.safetyFirstOff(n: n, names: names),
            onTap: () => _choose(context),
          )
        else
          NotWatched(l10n.safetyAllOff(n: n, names: names)),
      ],
    );
  }

  static const _face = 44.0;

  Widget _faces(BuildContext context) => Padding(
    padding: const EdgeInsetsDirectional.fromSTEB(12, 0, 12, 12),
    child: Align(
      alignment: AlignmentDirectional.centerStart,
      child: Semantics(
        container: true,
        button: true,
        label: context.l10n.safetyChooseFirst,
        excludeSemantics: true,
        onTap: () => _choose(context),
        child: FbTap(
          borderRadius: BorderRadius.circular(FbRadius.sheet),
          onTap: () => _choose(context),
          child: Padding(
            padding: const EdgeInsets.all(FbSpace.x2),
            child: _row(context),
          ),
        ),
      ),
    ),
  );

  /// Closer together when they fit into one line that way.
  Widget _row(BuildContext context) {
    final count = first.all.length + 1;
    final room = MediaQuery.sizeOf(context).width - 2 * FbSpace.margin;
    final wide = count * _face + (count - 1) * FbSpace.item;
    final gap = wide <= room ? FbSpace.item : FbSpace.x2;
    final faces = [
      for (final person in first.all)
        MemberAvatar(person, size: _face, showState: person.hearsNothing),
    ];
    final last = faces.isEmpty ? null : faces.removeLast();
    return Wrap(
      spacing: gap,
      runSpacing: FbSpace.item,
      children: [
        ...faces,
        // In a second line the plus would look like a button of its own.
        Row(
          mainAxisSize: MainAxisSize.min,
          spacing: gap,
          children: [?last, const _Plus(_face)],
        ),
      ],
    );
  }

  void _choose(BuildContext context) =>
      unawaited(showCloseContactsSheet(context, first.member.id));
}

class _Plus extends StatelessWidget {
  const _Plus(this.size);

  final double size;

  @override
  Widget build(BuildContext context) => Container(
    width: size,
    height: size,
    decoration: BoxDecoration(
      shape: BoxShape.circle,
      border: Border.all(color: context.colors.line, width: 1.5),
    ),
    child: Icon(FbIcons.plus, size: 20, color: context.colors.ink),
  );
}

/// An "if" and below it its "then". Behind it is something to choose.
class IfRow extends StatelessWidget {
  const IfRow({
    required this.title,
    required String this.then,
    required this.onTap,
    this.warns = false,
    super.key,
  });

  /// Only the "if", because nothing follows from it at the moment.
  const IfRow.resting({required this.title, required this.onTap, super.key})
    : then = null,
      warns = false;

  final String title;
  final String? then;
  final VoidCallback onTap;

  /// It is off although somebody wants it: until a day.
  final bool warns;

  @override
  Widget build(BuildContext context) => FbRow(
    title: title,
    titleColor: then == null ? context.colors.inkSoft : null,
    subtitle: then,
    subtitleColor: warns ? context.colors.warn : null,
    arrow: true,
    onTap: onTap,
  );
}
