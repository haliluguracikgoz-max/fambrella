import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:fambrella/core/ui/fb_button.dart';
import 'package:fambrella/core/ui/fb_icon_button.dart';
import 'package:fambrella/core/ui/fb_icons.dart';
import 'package:fambrella/core/ui/fb_tap.dart';
import 'package:fambrella/core/ui/fb_whole_words.dart';
import 'package:flutter/material.dart';

/// What a banner is about. Red is for emergencies and nothing else.
enum FbTone {
  info,
  safe,
  warn,
  sos;

  (Color background, Color foreground) of(FbColors c) => switch (this) {
    info => (c.rainSoft, c.rain),
    safe => (c.safeSoft, c.safe),
    warn => (c.warnSoft, c.warn),
    sos => (c.sosSoft, c.sosText),
  };
}

/// One thing the person should know now, with at most one thing to do about it.
class FbBanner extends StatelessWidget {
  const FbBanner({
    required this.tone,
    required this.icon,
    required this.title,
    this.message,
    this.actionLabel,
    this.onAction,
    this.onTap,
    this.onClose,
    this.closeLabel,
    this.floating = false,
    super.key,
  }) : assert(
         onClose == null || closeLabel != null,
         'The close button needs a spoken label',
       );

  final FbTone tone;
  final IconData icon;
  final String title;
  final String? message;
  final String? actionLabel;
  final VoidCallback? onAction;

  /// Opens details. The whole banner reacts.
  final VoidCallback? onTap;
  final VoidCallback? onClose;
  final String? closeLabel;

  /// With the soft shadow, when it lies on the map.
  final bool floating;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final t = context.type;
    final (background, foreground) = tone.of(c);
    final banner = Semantics(
      container: true,
      liveRegion: tone == FbTone.sos || tone == FbTone.warn,
      child: FbTap(
        onTap: onTap,
        color: background,
        borderRadius: FbRadius.cardAll,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Padding(
                  padding: const EdgeInsetsDirectional.fromSTEB(16, 14, 12, 0),
                  child: Icon(icon, color: foreground, size: 22),
                ),
                Expanded(
                  child: Padding(
                    padding: EdgeInsetsDirectional.only(
                      top: 14,
                      end: onClose == null ? 16 : 0,
                      bottom: actionLabel == null ? 14 : 0,
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        FbWholeWords(child: Text(title, style: t.label)),
                        if (message != null) ...[
                          const SizedBox(height: 2),
                          FbWholeWords(
                            child: Text(
                              message!,
                              style: t.caption.tabular.tinted(c.ink),
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                ),
                if (onClose != null)
                  Padding(
                    padding: const EdgeInsetsDirectional.only(top: 2, end: 4),
                    child: FbIconButton(
                      FbIcons.x,
                      label: closeLabel!,
                      onPressed: onClose,
                      color: c.inkSoft,
                    ),
                  ),
              ],
            ),
            if (actionLabel != null)
              Padding(
                // Its word stands below the others, its touch area begins earlier.
                padding: const EdgeInsetsDirectional.fromSTEB(36, 0, 4, 6),
                child: FbButton.quiet(
                  actionLabel!,
                  onPressed: onAction,
                  dense: true,
                ),
              ),
          ],
        ),
      ),
    );
    if (!floating) return banner;
    return DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: FbRadius.cardAll,
        boxShadow: [fbShadow(context)],
      ),
      child: banner,
    );
  }
}
