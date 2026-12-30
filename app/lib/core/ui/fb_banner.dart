import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:fambrella/core/ui/fb_button.dart';
import 'package:fambrella/core/ui/fb_icon_button.dart';
import 'package:fambrella/core/ui/fb_icons.dart';
import 'package:fambrella/core/ui/fb_tap.dart';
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
        child: Padding(
          padding: EdgeInsetsDirectional.fromSTEB(
            16,
            14,
            onClose == null ? 16 : 4,
            actionLabel == null ? 14 : 6,
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Icon(icon, color: foreground, size: 22),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(title, style: t.label),
                    if (message != null) ...[
                      const SizedBox(height: 2),
                      Text(message!, style: t.caption.tabular.tinted(c.ink)),
                    ],
                    if (actionLabel != null)
                      Transform.translate(
                        offset: Offset(
                          Directionality.of(context) == TextDirection.ltr
                              ? -14
                              : 14,
                          0,
                        ),
                        child: FbButton.quiet(
                          actionLabel!,
                          onPressed: onAction,
                          dense: true,
                        ),
                      ),
                  ],
                ),
              ),
              if (onClose != null)
                Transform.translate(
                  offset: const Offset(0, -12),
                  child: FbIconButton(
                    FbIcons.x,
                    label: closeLabel!,
                    onPressed: onClose,
                    color: c.inkSoft,
                  ),
                ),
            ],
          ),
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
