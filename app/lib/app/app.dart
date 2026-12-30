import 'dart:async';

import 'package:fambrella/app/app_controller.dart';
import 'package:fambrella/app/router.dart';
import 'package:fambrella/app/strip_frame.dart';
import 'package:fambrella/core/l10n/language_controller.dart';
import 'package:fambrella/core/media/media_store.dart';
import 'package:fambrella/core/theme/theme_controller.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_localizations/flutter_localizations.dart';

class FambrellaApp extends ConsumerWidget {
  const FambrellaApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final language = ref.watch(languageProvider);
    final arabic = language == FbLanguage.ar;
    return MaterialApp.router(
      title: 'Fambrella',
      debugShowCheckedModeBanner: false,
      routerConfig: ref.watch(routerProvider),
      theme: fbTheme(brightness: Brightness.light, arabic: arabic),
      darkTheme: fbTheme(brightness: Brightness.dark, arabic: arabic),
      themeMode: ref.watch(themeModeProvider),
      locale: language.locale,
      supportedLocales: [for (final l in FbLanguage.values) l.locale],
      localizationsDelegates: const [
        L10n.delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      builder: (context, child) => _Frame(child: child!),
    );
  }
}

/// Around every page: photos, system bars, what lies above everything.
class _Frame extends ConsumerStatefulWidget {
  const _Frame({required this.child});

  final Widget child;

  @override
  ConsumerState<_Frame> createState() => _FrameState();
}

class _FrameState extends ConsumerState<_Frame> {
  late final AppLifecycleListener _lifecycle;

  /// Whether the page in front is one of an emergency.
  late bool _isEmergency;

  @override
  void initState() {
    super.initState();
    _isEmergency = isEmergencyPage(ref.read(pathProvider));
    final app = ref.read(appControllerProvider);
    _lifecycle = AppLifecycleListener(onShow: app.shown, onHide: app.hidden);
    WidgetsBinding.instance.addPostFrameCallback((_) => unawaited(app.begin()));
  }

  @override
  void dispose() {
    _lifecycle.dispose();
    super.dispose();
  }

  ImageProvider _photo(String url) => MediaImage(url, ref.read(mediaProvider));

  @override
  Widget build(BuildContext context) {
    ref.listen(pathProvider, (_, path) {
      final isEmergency = isEmergencyPage(path);
      if (isEmergency && !_isEmergency) {
        ScaffoldMessenger.of(context).clearSnackBars();
      }
      _isEmergency = isEmergency;
    });
    final isIn = ref.watch(sessionProvider) is SignedIn;
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: fbSystemBars(context),
      child: MediaQuery.withClampedTextScaling(
        maxScaleFactor: 2,
        child: FbPhotos(
          resolve: _photo,
          child: FbToasts(
            isEmergency: () => _isEmergency,
            child: Listener(
              behavior: HitTestBehavior.translucent,
              onPointerDown: (_) => ref.read(lastTouchProvider).now(),
              child: Stack(
                children: [
                  StripFrame(child: widget.child),
                  if (isIn)
                    for (final module in ref.watch(featureModulesProvider))
                      if (module.overlay?.call(context, ref) case final overlay?
                          when !(module.hidesOverlay?.call(
                                ref,
                                ref.watch(pathProvider),
                              ) ??
                              false))
                        Positioned.fill(child: overlay),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
