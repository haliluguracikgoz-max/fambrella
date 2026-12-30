import 'package:fambrella/features/family/data/family_calls.dart';
import 'package:fambrella/features/family/data/invites.dart';
import 'package:fambrella/features/family/family_module.dart';
import 'package:fambrella/features/family/ui/family_words.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:uuid/uuid.dart';

/// "Kimi çağırıyorsun?": a name, which may stay empty, and what they will be here.
class InviteWhoPage extends ConsumerStatefulWidget {
  const InviteWhoPage({super.key});

  @override
  ConsumerState<InviteWhoPage> createState() => _InviteWhoPageState();
}

class _InviteWhoPageState extends ConsumerState<InviteWhoPage> with FbSending {
  static const _roles = [Role.adult, Role.elder, Role.child, Role.caregiver];

  /// The same for every attempt, so that a slow answer never keeps two places.
  final _id = const Uuid().v4();
  final _name = TextEditingController();
  Role _role = Role.adult;

  /// Nobody but a parent or guardian decides for somebody of 13 to 17, and this is never
  /// ticked beforehand.
  bool _isGuardian = false;

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  Future<void> _prepare() async {
    late Invite invite;
    final isPrepared = await send(() async {
      invite = await ref
          .read(familyCallsProvider)
          .invite(id: _id, role: _role, name: _name.text.trim());
    });
    if (isPrepared && mounted) {
      context.pushReplacement(
        invitePath(invite.memberId ?? invite.id),
        extra: invite,
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final isNew = ref.watch(stageProvider) == AppStage.setup;
    void later() => context.go(Links.start);
    return PopScope(
      canPop: !isNew,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) later();
      },
      child: FbPage(
        title: l10n.familyWhoTitle,
        // Said once, and before anybody is invited.
        subtitle: FbBuild.billing ? l10n.familyWhoPays : null,
        // Right after the family was made there is nothing behind this page.
        hasBack: !isNew,
        bottom: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (_role == Role.child)
              GuardianTick(
                isTicked: _isGuardian,
                onChanged: (value) => setState(() => _isGuardian = value),
              ),
            if (problem case final problem?)
              Padding(
                padding: const EdgeInsets.only(bottom: FbSpace.item),
                child: FbProblem(problem),
              ),
            FbButton(
              l10n.familyPrepare,
              busy: isSending,
              onPressed: _role != Role.child || _isGuardian ? _prepare : null,
            ),
            if (isNew) ...[
              const SizedBox(height: FbSpace.x2),
              FbButton.quiet(l10n.coreNotNow, expand: true, onPressed: later),
            ],
          ],
        ),
        body: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: FbSpace.page,
              child: FbTextField(
                controller: _name,
                hint: l10n.familyWhoHint,
                spokenLabel: l10n.familyWhoHint,
                maxLength: 40,
                textCapitalization: TextCapitalization.words,
                textInputAction: TextInputAction.done,
              ),
            ),
            const SizedBox(height: FbSpace.x4),
            for (final role in _roles)
              FbChoiceRow(
                title: role.text(l10n),
                subtitle: role.means(l10n),
                selected: role == _role,
                onTap: () => setState(() => _role = role),
              ),
          ],
        ),
      ),
    );
  }
}

/// "Annesi, babası veya vasisiyim." Its circle stands at the end, so that it cannot be
/// taken for a fifth role.
class GuardianTick extends StatelessWidget {
  const GuardianTick({
    required this.isTicked,
    required this.onChanged,
    super.key,
  });

  final bool isTicked;
  final ValueChanged<bool> onChanged;

  @override
  Widget build(BuildContext context) => MergeSemantics(
    child: Semantics(
      checked: isTicked,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: () => onChanged(!isTicked),
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 56),
          child: Padding(
            padding: const EdgeInsets.only(bottom: FbSpace.item),
            child: Row(
              spacing: FbSpace.x4,
              children: [
                Expanded(
                  child: Text(
                    context.l10n.familyGuardian,
                    style: context.type.body,
                  ),
                ),
                FbCheckMark(value: isTicked),
              ],
            ),
          ),
        ),
      ),
    ),
  );
}
