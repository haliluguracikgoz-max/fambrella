import 'dart:async';

import 'package:fambrella/core/l10n/language_controller.dart';
import 'package:fambrella/domain/session/legal.dart';
import 'package:fambrella/features/auth/data/sign_in.dart';
import 'package:fambrella/features/auth/ui/language_sheet.dart';
import 'package:fambrella/features/auth/ui/linked_text.dart';
import 'package:fambrella/features/auth/ui/welcome_umbrella.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// The first page anybody sees: the promise stands under the umbrella.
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
  Widget build(BuildContext context) => AnnotatedRegion<SystemUiOverlayStyle>(
    value: fbSystemBars(context, darkBehind: true),
    child: Scaffold(
      backgroundColor: context.colors.ground,
      body: LayoutBuilder(
        builder: (context, space) => SingleChildScrollView(
          child: ConstrainedBox(
            constraints: BoxConstraints(minHeight: space.maxHeight),
            child: const IntrinsicHeight(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Expanded(child: _Umbrella()),
                  _Promise(),
                ],
              ),
            ),
          ),
        ),
      ),
    ),
  );
}

class _Umbrella extends ConsumerWidget {
  const _Umbrella();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.colors;
    final type = context.type;
    return ConstrainedBox(
      constraints: BoxConstraints(
        minHeight: MediaQuery.paddingOf(context).top + 208,
      ),
      child: Stack(
        fit: StackFit.expand,
        children: [
          const WelcomeUmbrella(),
          SafeArea(
            bottom: false,
            child: Align(
              alignment: Alignment.topCenter,
              child: Padding(
                padding: const EdgeInsetsDirectional.fromSTEB(20, 4, 6, 0),
                child: Row(
                  children: [
                    Expanded(
                      child: Text(
                        'Fambrella',
                        style: type.heading.tinted(c.onCanopy),
                      ),
                    ),
                    FbTap(
                      onTap: () => showLanguageSheet(context),
                      borderRadius: FbRadius.fieldAll,
                      child: Semantics(
                        button: true,
                        label: context.l10n.authLanguage,
                        child: Padding(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 14,
                            vertical: 12,
                          ),
                          child: Row(
                            children: [
                              const Icon(
                                FbIcons.globe,
                                size: 20,
                                color: FbColors.inkOnTint,
                              ),
                              const SizedBox(width: 8),
                              Text(
                                ref.watch(languageProvider).nativeName,
                                style: type.label.tinted(FbColors.inkOnTint),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _Promise extends ConsumerWidget {
  const _Promise();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final type = context.type;
    final c = context.colors;
    final session = ref.watch(sessionProvider);
    final wasRemoved = session is SignedOut && session.wasRemoved;
    final open = ref.read(openLegalPageProvider);
    return SafeArea(
      top: false,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(20, 28, 20, 16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Semantics(
              header: true,
              child: Text(l10n.authWelcomeTitle, style: type.display),
            ),
            const SizedBox(height: FbSpace.item),
            Text(l10n.authWelcomeBody, style: type.body.tinted(c.inkSoft)),
            if (wasRemoved) ...[
              const SizedBox(height: FbSpace.x6),
              FbBanner(
                tone: FbTone.warn,
                icon: FbIcons.signOut,
                title: l10n.authRemovedTitle,
                message: l10n.authRemovedBody,
              ),
            ],
            const SizedBox(height: FbSpace.group),
            FbButton(
              l10n.authStart,
              onPressed: () => context.push(Links.signIn),
            ),
            const SizedBox(height: FbSpace.item),
            LinkedText(
              l10n.authTerms,
              style: type.caption.tinted(c.inkSoft),
              links: {
                'terms': () => open(LegalPage.terms),
                'privacy': () => open(LegalPage.privacy),
              },
            ),
          ],
        ),
      ),
    );
  }
}
