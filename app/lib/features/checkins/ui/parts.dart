import 'dart:async';

import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

/// Small faces at the end of a line. Null when there are none.
FbAvatarStack? facesOf(List<Member> people, {double size = 28, int max = 4}) =>
    people.isEmpty
    ? null
    : FbAvatarStack(
        size: size,
        max: max,
        people: [
          for (final member in people)
            (
              name: member.name,
              colorIndex: member.colorIndex,
              photoUrl: member.photoUrl,
            ),
        ],
      );

bool canCall(Member? member) => (member?.phone ?? '').isNotEmpty;

void callPerson(Member member) =>
    unawaited(quietly(() => launchUrl(Uri(scheme: 'tel', path: member.phone))));

/// Of its own, so that a screen reader does not take the whole line for the button.
class CallButton extends StatelessWidget {
  const CallButton(this.member, {super.key});

  final Member member;

  @override
  Widget build(BuildContext context) => Semantics(
    container: true,
    child: FbIconButton(
      FbIcons.phone,
      label: context.l10n.checkinsCallPerson(
        name: context.format.isolate(member.name),
      ),
      onPressed: () => callPerson(member),
    ),
  );
}

/// "İyiyim" to [question], or to the whole family: whether the server has it. Null when it
/// refused it, and then [context] has shown why.
Future<bool?> sayOk(
  BuildContext context,
  WidgetRef ref, {
  Checkin? question,
  String? note,
}) async {
  try {
    return await ref
        .read(checkinActionsProvider)
        .sayOk(question: question, note: note);
  } on ApiError catch (error) {
    if (context.mounted) showFbToast(context, error.text(context.l10n));
    return null;
  }
}

/// What stands at the lower edge of a page, one button below the other.
class LowerButtons extends StatelessWidget {
  const LowerButtons({required this.children, super.key});

  final List<Widget> children;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    mainAxisSize: MainAxisSize.min,
    spacing: FbSpace.item,
    children: children,
  );

  /// The height of all of them, for one of them.
  static double heightAround(BuildContext button) {
    var height = 0.0;
    button.visitAncestorElements((element) {
      if (element.widget is! LowerButtons) return true;
      height = element.size?.height ?? 0;
      return false;
    });
    return height;
  }
}

/// One of the [LowerButtons], for what happens on the server now or visibly not. What went
/// wrong is said above them, because this one has to be pressed again.
class ChangeButton extends StatefulWidget {
  const ChangeButton(
    this.label, {
    required this.action,
    this.after,
    this.isQuiet = false,
    super.key,
  });

  final String label;
  final Future<void> Function() action;
  final void Function(BuildContext context)? after;
  final bool isQuiet;

  @override
  State<ChangeButton> createState() => _ChangeButtonState();
}

class _ChangeButtonState extends State<ChangeButton> {
  bool _isBusy = false;

  Future<void> _run() async {
    setState(() => _isBusy = true);
    try {
      await widget.action();
      if (mounted) widget.after?.call(context);
    } on ApiError catch (error) {
      if (!mounted) return;
      showFbToast(
        context,
        error.text(context.l10n),
        above: FbSpace.item + LowerButtons.heightAround(context),
      );
    } finally {
      if (mounted) setState(() => _isBusy = false);
    }
  }

  @override
  Widget build(BuildContext context) => widget.isQuiet
      ? FbButton.quiet(
          widget.label,
          expand: true,
          busy: _isBusy,
          onPressed: _run,
        )
      : FbButton.outline(widget.label, busy: _isBusy, onPressed: _run);
}
