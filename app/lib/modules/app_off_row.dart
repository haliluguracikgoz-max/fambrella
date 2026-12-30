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
  Widget build(BuildContext context) => FbRow(
    leading: MemberAvatar(member),
    title: title,
    subtitle: context.l10n.coreAppOff,
    trailing: canCall(member) ? CallButton(member) : null,
  );
}
