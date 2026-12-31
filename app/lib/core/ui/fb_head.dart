import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:fambrella/core/ui/fb_whole_words.dart';
import 'package:flutter/widgets.dart';

/// The words at the top of a page or a sheet, and beside them the face of the person they
/// are about.
class FbHead extends StatelessWidget {
  const FbHead({this.title, this.subtitle, this.face, super.key});

  final String? title;

  /// One short line, or a sentence that explains.
  final String? subtitle;

  /// An avatar of [faceSize].
  final Widget? face;

  static const faceSize = 60.0;

  @override
  Widget build(BuildContext context) {
    final words = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      spacing: FbSpace.x1,
      children: [
        if (title != null) FbTitle(title!),
        if (subtitle != null)
          FbWholeWords(
            child: Text(
              subtitle!,
              style: context.type.body.tinted(context.colors.inkSoft),
            ),
          ),
      ],
    );
    return face == null
        ? words
        : Row(
            spacing: FbSpace.x4,
            children: [
              Expanded(child: words),
              face!,
            ],
          );
  }
}
