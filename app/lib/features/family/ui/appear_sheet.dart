import 'dart:async';

import 'package:fambrella/features/family/data/family_calls.dart';
import 'package:fambrella/features/family/ui/family_words.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// "Nermin nasıl görünsün?": name, place in the family and colour. The photo is only for
/// the person to set.
Future<void> showAppearSheet(BuildContext context, Member member) =>
    showFbSheet<void>(context, builder: (_) => _AppearSheet(member));

class _AppearSheet extends ConsumerStatefulWidget {
  const _AppearSheet(this.member);

  final Member member;

  @override
  ConsumerState<_AppearSheet> createState() => _AppearSheetState();
}

class _AppearSheetState extends ConsumerState<_AppearSheet> with FbSending {
  late final _name = TextEditingController(text: widget.member.name);
  late final _relation = TextEditingController(text: widget.member.relation);
  late int _color = widget.member.colorIndex % FbColors.tints.length;

  @override
  void dispose() {
    _name.dispose();
    _relation.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final member = widget.member;
    final name = _name.text.trim();
    if (name.isEmpty) return;
    final relation = _relation.text.trim();
    final changes = <String, Object?>{
      if (name != member.name) 'displayName': name,
      if (relation != (member.relation ?? ''))
        'relation': relation.isEmpty ? null : relation,
      if (_color != member.colorIndex) 'colorIndex': _color,
    };
    if (changes.isEmpty) return Navigator.of(context).pop();
    final isSaved = await send(
      () => ref.read(familyCallsProvider).change(member, changes),
    );
    if (isSaved && mounted) Navigator.of(context).pop();
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final member = widget.member;
    final whose = ref.watch(familyNowProvider)?.whose(member) ?? 'theirs';
    return FbSheet(
      title: l10n.familyAppearTitle(
        whose: whose,
        name: context.format.isolate(member.name),
      ),
      face: ListenableBuilder(
        listenable: _name,
        builder: (_, _) => FbAvatar(
          name: _name.text.trim().isEmpty ? member.name : _name.text,
          colorIndex: _color,
          photoUrl: member.photoUrl,
          size: FbHead.faceSize,
        ),
      ),
      actions: [
        if (problem case final problem?) FbProblem(problem),
        ValueListenableBuilder(
          valueListenable: _name,
          builder: (_, typed, _) => FbButton(
            l10n.coreSave,
            busy: isSending,
            onPressed: typed.text.trim().isEmpty ? null : _save,
          ),
        ),
      ],
      children: [
        Padding(
          padding: FbSpace.page,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              FbTextField(
                controller: _name,
                hint: l10n.familyAppearName,
                spokenLabel: l10n.familyAppearName,
                maxLength: 40,
                textCapitalization: TextCapitalization.words,
                textInputAction: TextInputAction.next,
              ),
              const SizedBox(height: FbSpace.item),
              FbTextField(
                controller: _relation,
                hint: l10n.familyAppearRelation(whose: whose),
                spokenLabel: l10n.familyAppearRelation(whose: whose),
                maxLength: 40,
                textCapitalization: TextCapitalization.sentences,
                textInputAction: TextInputAction.done,
              ),
              const SizedBox(height: FbSpace.x4),
              _Colors(
                chosen: _color,
                onChosen: (color) => setState(() => _color = color),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

/// The eight soft colours, for the face, the ring on the map and the dots in the
/// calendar.
class _Colors extends StatelessWidget {
  const _Colors({required this.chosen, required this.onChosen});

  final int chosen;
  final ValueChanged<int> onChosen;

  static const _disc = 32.0;

  /// The ring and the air between it and the disc.
  static const _ring = 2.0;
  static const _air = 3.0;

  @override
  Widget build(BuildContext context) {
    final ink = context.colors.ink;
    return LayoutBuilder(
      builder: (context, room) {
        // The first and the last disc stand on the margins.
        final step = (room.maxWidth - _disc) / (FbColors.tints.length - 1);
        return SizedBox(
          height: FbSize.touch,
          child: Stack(
            clipBehavior: Clip.none,
            children: [
              for (final (i, tint) in FbColors.tints.indexed)
                PositionedDirectional(
                  start: i * step - (step - _disc) / 2,
                  width: step,
                  height: FbSize.touch,
                  child: Semantics(
                    button: true,
                    inMutuallyExclusiveGroup: true,
                    checked: i == chosen,
                    label: context.l10n.familyColor(index: '$i'),
                    child: GestureDetector(
                      behavior: HitTestBehavior.opaque,
                      onTap: () => onChosen(i),
                      child: Center(
                        child: AnimatedContainer(
                          duration: FbMotion.fast,
                          padding: const EdgeInsets.all(_air),
                          decoration: BoxDecoration(
                            shape: BoxShape.circle,
                            border: Border.all(
                              color: i == chosen
                                  ? ink
                                  : ink.withValues(alpha: 0),
                              width: _ring,
                            ),
                          ),
                          child: DecoratedBox(
                            decoration: BoxDecoration(
                              shape: BoxShape.circle,
                              color: tint,
                            ),
                            child: const SizedBox.square(dimension: _disc),
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
            ],
          ),
        );
      },
    );
  }
}
