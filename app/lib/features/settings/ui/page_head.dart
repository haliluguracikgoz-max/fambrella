import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// The top of a page with a face, or the umbrella, at the end of its title.
class PageHead extends StatelessWidget {
  const PageHead({
    required this.title,
    required this.end,
    this.subtitle,
    this.onTap,
    this.tapHint,
    super.key,
  });

  final InlineSpan title;
  final String? subtitle;

  /// 60 high.
  final Widget end;

  /// For the words. What stands at the end answers for itself.
  final VoidCallback? onTap;

  /// Spoken: what a tap does.
  final String? tapHint;

  static const endSize = 60.0;

  @override
  Widget build(BuildContext context) {
    final t = context.type;
    return Padding(
      padding: const EdgeInsets.fromLTRB(20, 4, 20, 20),
      child: Row(
        spacing: FbSpace.item,
        children: [
          Expanded(
            child: Align(
              alignment: AlignmentDirectional.centerStart,
              child: Semantics(
                header: true,
                button: onTap != null,
                hint: tapHint,
                child: FbTap(
                  onTap: onTap,
                  borderRadius: FbRadius.fieldAll,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    spacing: FbSpace.x1,
                    children: [
                      Text.rich(title, style: t.title),
                      if (subtitle != null)
                        Text(
                          subtitle!,
                          style: t.body.tinted(context.colors.inkSoft),
                        ),
                    ],
                  ),
                ),
              ),
            ),
          ),
          end,
        ],
      ),
    );
  }
}
