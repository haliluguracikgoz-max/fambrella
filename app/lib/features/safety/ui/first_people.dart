import 'dart:async';

import 'package:fambrella/features/safety/ui/not_watched.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// Who hears first of [member], for the texts that speak to the person who reads them.
@immutable
class FirstPeople {
  factory FirstPeople(FamilyState family, Member member) {
    final all = firstToHear(family, member);
    final hearing = [
      for (final person in all)
        if (!person.isAppOff) person,
    ];
    return FirstPeople._(family, member, all, hearing.isEmpty ? all : hearing);
  }

  const FirstPeople._(this.family, this.member, this.all, this.people);

  final FamilyState family;
  final Member member;

  /// With those whose app is off, so that one can choose somebody else.
  final List<Member> all;

  /// Who does hear it. Only when the app of all of them is off it is [all].
  final List<Member> people;

  /// They hear nothing first, whatever was chosen.
  List<Member> get silent => [
    for (final person in all)
      if (person.isAppOff) person,
  ];

  bool get _hasMe => people.any(family.isMe);

  /// Picks the sentence: only the reader, the reader and others, one other, others.
  String get who => switch (people.length) {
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
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _faces(context),
        NotWatched(
          context.l10n.safetyFirstOff(
            n: silent.length,
            names: context.format.names([
              for (final person in silent) person.name,
            ]),
          ),
          onTap: () => _choose(context),
        ),
      ],
    );
  }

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
            child: Wrap(
              spacing: FbSpace.item,
              runSpacing: FbSpace.item,
              children: [
                for (final person in first.all)
                  MemberAvatar(person, showState: person.isAppOff),
                const _Plus(),
              ],
            ),
          ),
        ),
      ),
    ),
  );

  void _choose(BuildContext context) =>
      unawaited(showCloseContactsSheet(context, first.member.id));
}

class _Plus extends StatelessWidget {
  const _Plus();

  @override
  Widget build(BuildContext context) => Container(
    width: 44,
    height: 44,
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
    required this.then,
    required this.onTap,
    this.warns = false,
    super.key,
  });

  final String title;
  final String then;
  final VoidCallback onTap;

  /// It is off although somebody wants it: until a day.
  final bool warns;

  @override
  Widget build(BuildContext context) => FbRow(
    title: title,
    subtitle: then,
    subtitleColor: warns ? context.colors.warn : null,
    arrow: true,
    onTap: onTap,
  );
}
