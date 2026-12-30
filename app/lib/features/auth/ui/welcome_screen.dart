import 'dart:async';

import 'package:fambrella/core/l10n/language_controller.dart';
import 'package:fambrella/domain/session/legal.dart';
import 'package:fambrella/features/auth/data/sign_in.dart';
import 'package:fambrella/features/auth/ui/language_sheet.dart';
import 'package:fambrella/features/auth/ui/linked_text.dart';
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
        if (mounted) unawaited(context.push(Links.signIn));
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

    // Good news is said large, a reason in the size of a title.
    final (title, line, isLarge) = switch ((session, invited)) {
      (_, final invited?) => (invited.title(l10n), invited.line(l10n), true),
      (SignedOut(wasRemoved: true), _) => (
        l10n.authOffTitle,
        l10n.authOffBody,
        false,
      ),
      _ when invitation?.hasValue ?? false => (
        l10n.coreInviteGone,
        l10n.authInviteGoneBody,
        false,
      ),
      _ => (l10n.authTagline, null, true),
    };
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
        leastEdge: MediaQuery.paddingOf(context).top + 144,
        opens: true,
      ),
      onCanopy: const FbCanopyBar(start: _Language()),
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
            child: FbStepTitle(title, subtitle: line, isLarge: isLarge),
          ),
        ),
        const SizedBox(height: 28),
        Padding(
          padding: FbSpace.page,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              FbButton(
                l10n.authStart,
                onPressed: () => context.push(Links.signIn),
              ),
              const SizedBox(height: FbSpace.item),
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
      label: context.l10n.authLanguage,
      child: FbTap(
        onTap: () => showLanguageSheet(context),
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
