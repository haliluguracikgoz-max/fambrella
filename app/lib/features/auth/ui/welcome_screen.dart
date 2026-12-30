import 'package:fambrella/core/l10n/language_controller.dart';
import 'package:fambrella/features/auth/ui/language_sheet.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// The first page anybody sees.
class WelcomeScreen extends ConsumerWidget {
  const WelcomeScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l10n = context.l10n;
    final c = context.colors;
    final session = ref.watch(sessionProvider);
    final wasRemoved = session is SignedOut && session.wasRemoved;
    return Scaffold(
      backgroundColor: c.ground,
      body: SafeArea(
        child: LayoutBuilder(
          builder: (context, space) => SingleChildScrollView(
            child: ConstrainedBox(
              constraints: BoxConstraints(minHeight: space.maxHeight),
              child: IntrinsicHeight(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Align(
                      alignment: AlignmentDirectional.centerEnd,
                      child: FbButton.quiet(
                        ref.watch(languageProvider).nativeName,
                        icon: FbIcons.translate,
                        expand: false,
                        onPressed: () => showLanguageSheet(context),
                      ),
                    ),
                    if (wasRemoved)
                      Padding(
                        padding: FbSpace.page,
                        child: FbBanner(
                          tone: FbTone.warn,
                          icon: FbIcons.signOut,
                          title: l10n.authRemovedTitle,
                          message: l10n.authRemovedBody,
                        ),
                      ),
                    const Expanded(
                      child: Padding(
                        padding: EdgeInsets.symmetric(vertical: 24),
                        child: FittedBox(
                          fit: BoxFit.scaleDown,
                          child: FbPicture('welcome', height: 232),
                        ),
                      ),
                    ),
                    Padding(
                      padding: FbSpace.page,
                      child: Semantics(
                        header: true,
                        child: Text(
                          l10n.authWelcomeTitle,
                          style: context.type.display,
                        ),
                      ),
                    ),
                    const SizedBox(height: FbSpace.item),
                    Padding(
                      padding: FbSpace.page,
                      child: Text(
                        l10n.authWelcomeBody,
                        style: context.type.body.tinted(c.inkSoft),
                      ),
                    ),
                    const SizedBox(height: FbSpace.group),
                    Padding(
                      padding: FbSpace.page,
                      child: FbButton(
                        l10n.authStart,
                        onPressed: () => context.push(Links.signIn),
                      ),
                    ),
                    const SizedBox(height: FbSpace.x6),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
