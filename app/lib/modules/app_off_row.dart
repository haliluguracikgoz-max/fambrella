import 'package:fambrella/core/ui/ui.dart';
import 'package:fambrella/domain/domain.dart';
import 'package:fambrella/modules/calling.dart';
import 'package:flutter/material.dart';

/// Below the faces one chooses from: somebody chosen does not hear of it, because
/// Fambrella is off on their phone. What does not reach them is the [title]. At the end
/// is the way that does.
class AppOffRow extends StatelessWidget {
  const AppOffRow(this.member, {required this.title, super.key});

  final Member member;
  final String title;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final phone = member.phone;
    return FbRow(
      leading: MemberAvatar(member),
      title: title,
      subtitle: l10n.coreAppOff,
      trailing: phone == null || phone.isEmpty
          ? null
          // Of its own, so that a screen reader does not take the whole line for it.
          : Semantics(
              container: true,
              child: FbIconButton(
                FbIcons.phone,
                label: l10n.sosCallSomebody(
                  name: context.format.isolate(member.name),
                ),
                onPressed: () => callPhone(context, phone),
              ),
            ),
    );
  }
}
