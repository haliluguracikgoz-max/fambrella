import 'dart:async';

import 'package:fambrella/core/l10n/language_controller.dart';
import 'package:fambrella/domain/session/legal.dart';
import 'package:fambrella/features/auth/data/sign_in.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// The first page anybody sees: one promise under the umbrella, one button. When there is
/// more to know, somebody was invited or signed out from elsewhere, it stands there
/// instead of the promise.
class WelcomeScreen extends ConsumerStatefulWidget {
  const WelcomeScreen({super.key});

  @override
  ConsumerState<WelcomeScreen> createState() => _WelcomeScreenState();
}

class _WelcomeScreenState extends ConsumerState<WelcomeScreen> {
  @override
  void initState() {
    super.initState();
    // The app was closed while its owner looked for the code: go on there.
    if (ref.read(sentCodeProvider) != null) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted) return;
        whenInFront(context, () => unawaited(context.push(Links.signIn)));
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final session = ref.watch(sessionProvider);
    final code = ref.watch(keptInviteProvider);
    final invitation = code == null
        ? null
        : ref.watch(invitationProvider(code));
    final invited = invitation?.valueOrNull;
    final open = ref.read(openLegalPageProvider);

    // Nobody should learn it after typing an address.
    final trial = !FbBuild.billing
        ? null
        : invited?.role == Role.child
        ? l10n.authTrialChild
        : l10n.authTrial;

    // Good news is said large, a reason in the size of a title.
    final (title, line, isLarge) = switch ((session, invited)) {
      (_, final invited?) => (
        invited.title(context.format),
        [invited.line(context.format), ?trial].join('\n'),
        true,
      ),
      (SignedOut(wasRemoved: true), _) => (
        l10n.authOffTitle,
        l10n.authOffBody,
        false,
      ),
      _ when invitation?.hasValue ?? false => (
        l10n.coreInviteGone,
        [l10n.authInviteGoneBody, ?trial].join('\n'),
        false,
      ),
      _ => (l10n.authTagline, trial, true),
    };
    final start = FbButton(
      l10n.authStart,
      onPressed: () => context.push(Links.signIn),
    );
    // With very large letters the words scroll and the button stays.
    final isHuge = context.textScale > 1.5;
    return FbUmbrellaPage.low(
      umbrella: FbUmbrella(
        places: [
          null,
          null,
          if (invited == null)
            null
          else
            FbUmbrellaPlace(
              id: 'inviter',
              name: invited.inviterFirstName,
              face: (size) => FbAvatar(
                name: invited.inviterName,
                colorIndex: Invitation.inviterColor,
                size: size,
              ),
            ),
        ],
        lit: 2,
        edge: FbUmbrella.low(context),
        opens: true,
      ),
      onCanopy: const FbCanopyBar(start: _Language()),
      bottom: isHuge ? start : null,
      children: [
        const Padding(
          padding: FbSpace.page,
          child: Align(
            alignment: AlignmentDirectional.centerStart,
            child: _WordMark(),
          ),
        ),
        const SizedBox(height: 16),
        AnimatedSwitcher(
          duration: FbMotion.fast,
          layoutBuilder: (now, before) => Stack(
            alignment: AlignmentDirectional.bottomStart,
            children: [...before, ?now],
          ),
          child: SizedBox(
            key: ValueKey(title),
            width: double.infinity,
            child: FbStepTitle(
              title,
              subtitle: line,
              isLarge: isLarge && !isHuge,
            ),
          ),
        ),
        SizedBox(height: isHuge ? FbSpace.x4 : 28),
        Padding(
          padding: FbSpace.page,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (!isHuge) ...[start, const SizedBox(height: FbSpace.item)],
              LinkedText(
                l10n.authTerms,
                style: context.type.caption.tinted(context.colors.inkSoft),
                links: {
                  'terms': () => open(LegalPage.terms),
                  'privacy': () => open(LegalPage.privacy),
                },
              ),
            ],
          ),
        ),
      ],
    );
  }
}

/// A signature and not a headline.
class _WordMark extends StatelessWidget {
  const _WordMark();

  static const _width = 88.0;
  static const _shape = 3897 / 729;

  @override
  Widget build(BuildContext context) => Semantics(
    // check:ignore the name is the same in every language
    label: 'Fambrella',
    child: const FbPicture('wordmark', height: _width / _shape),
  );
}

/// The language of the app in its own name. Opens the seven there are.
class _Language extends ConsumerWidget {
  const _Language();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final color = context.colors.onCanopy;
    return Semantics(
      button: true,
      label: context.l10n.settingsLanguage,
      child: FbTap(
        onTap: () => unawaited(chooseLanguage(context)),
        borderRadius: FbRadius.fieldAll,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: FbSize.touch),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12),
            child: Row(
              children: [
                Icon(FbIcons.globe, size: 20, color: color),
                const SizedBox(width: 8),
                Text(
                  ref.watch(languageProvider).nativeName,
                  style: context.type.label.tinted(color),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
