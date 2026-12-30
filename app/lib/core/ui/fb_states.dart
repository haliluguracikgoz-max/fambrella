import 'package:fambrella/core/api/api_error.dart';
import 'package:fambrella/core/api/cached.dart';
import 'package:fambrella/core/l10n/l10n.dart';
import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:fambrella/core/ui/fb_button.dart';
import 'package:fambrella/core/ui/fb_icons.dart';
import 'package:fambrella/core/ui/fb_picture.dart';
import 'package:fambrella/core/ui/fb_time.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

/// The one widget for data from the server: skeleton while loading, the content,
/// "nothing here yet", "not there any more", an error with a way out, and the age
/// of the data without internet.
///
/// ```dart
/// FbData(
///   value: ref.watch(medsProvider),
///   onRetry: () => ref.invalidate(medsProvider),
///   isEmpty: (meds) => meds.isEmpty,
///   empty: FbEmpty(...),
///   builder: (context, meds) => ...,
/// )
/// ```
class FbData<T> extends StatelessWidget {
  const FbData({
    required this.value,
    required this.builder,
    required this.onRetry,
    this.skeleton = const FbSkeletonRows(),
    this.isEmpty,
    this.empty,
    this.gone,
    super.key,
  });

  final AsyncValue<Cached<T>> value;
  final Widget Function(BuildContext context, T data) builder;
  final VoidCallback onRetry;

  /// Should look like the content will look.
  final Widget skeleton;
  final bool Function(T data)? isEmpty;
  final Widget? empty;

  /// Instead of the plain [FbGone].
  final Widget? gone;

  @override
  Widget build(BuildContext context) {
    // An error keeps the data from before inside; it must not be shown any more.
    final cached = value.hasError ? null : value.valueOrNull;
    if (cached != null) {
      final data = cached.value;
      final showEmpty = empty != null && (isEmpty?.call(data) ?? false);
      final content = showEmpty ? empty! : builder(context, data);
      if (!cached.isOffline) return content;
      final note = Padding(
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 12),
        child: FbOfflineNote(since: cached.at),
      );
      // A message goes to the middle of what the note leaves free.
      if (content is FbMessage) {
        return IntrinsicHeight(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              note,
              Expanded(child: content),
            ],
          ),
        );
      }
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [note, content],
      );
    }
    final error = value.error;
    if (error != null && !value.isLoading) {
      if (error is ApiError && error.isGone) return gone ?? const FbGone();
      return FbErrorState(error: error, onRetry: onRetry);
    }
    return Semantics(
      label: context.l10n.coreLoading,
      child: ExcludeSemantics(child: _Delayed(child: skeleton)),
    );
  }
}

/// Keeps a skeleton away for a moment, because saved data is there at once.
class _Delayed extends StatelessWidget {
  const _Delayed({required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) => TweenAnimationBuilder<double>(
    tween: Tween(begin: 0, end: 1),
    duration: const Duration(milliseconds: 350),
    curve: const Interval(0.4, 1),
    builder: (context, value, child) => Opacity(opacity: value, child: child),
    child: child,
  );
}

/// A calm full-page message: picture, one line, one explanation, one way on.
class FbMessage extends StatelessWidget {
  const FbMessage({
    required this.title,
    this.picture,
    this.icon,
    this.body,
    this.action,
    super.key,
  });

  /// From `assets/pictures`.
  final String? picture;

  /// When there is no picture for it.
  final IconData? icon;
  final String title;
  final String? body;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final t = context.type;
    return Center(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(32, 24, 32, 48),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 360),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              if (picture != null) ...[
                FbPicture(picture!, height: 148),
                const SizedBox(height: 24),
              ] else if (icon != null) ...[
                Icon(icon, size: 32, color: c.inkSoft),
                const SizedBox(height: 16),
              ],
              Semantics(
                header: true,
                child: Text(
                  title,
                  style: t.heading,
                  textAlign: TextAlign.center,
                ),
              ),
              if (body != null) ...[
                const SizedBox(height: 6),
                Text(
                  body!,
                  style: t.body.tinted(c.inkSoft),
                  textAlign: TextAlign.center,
                ),
              ],
              if (action != null) ...[const SizedBox(height: 24), action!],
            ],
          ),
        ),
      ),
    );
  }
}

/// Nothing here yet, and what to do about it.
class FbEmpty extends FbMessage {
  const FbEmpty({
    required super.title,
    super.picture,
    super.icon,
    super.body,
    super.action,
    super.key,
  });
}

/// Something went wrong and there is no earlier data to show.
class FbErrorState extends StatelessWidget {
  const FbErrorState({required this.error, required this.onRetry, super.key});

  final Object error;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final error = this.error;
    final offline = error is ApiError && error.code == ApiErrorCode.offline;
    return FbMessage(
      icon: offline ? FbIcons.wifiSlash : FbIcons.warningCircle,
      title: offline ? l10n.coreOfflineTitle : l10n.coreErrorTitle,
      body: offline
          ? l10n.coreOfflineBody
          : error is ApiError
          ? error.text(l10n)
          : l10n.coreErrorBody,
      action: FbButton.outline(
        l10n.coreRetry,
        onPressed: onRetry,
        expand: false,
      ),
    );
  }
}

/// A link or a list pointed at something that was deleted or is no longer shared.
class FbGone extends StatelessWidget {
  const FbGone({this.title, this.body, this.action, super.key});

  final String? title;
  final String? body;
  final Widget? action;

  @override
  Widget build(BuildContext context) => FbMessage(
    icon: FbIcons.umbrellaSimple,
    title: title ?? context.l10n.coreGoneTitle,
    body: body ?? context.l10n.coreGoneBody,
    action: action,
  );
}

/// One quiet line above data that was saved on the phone.
class FbOfflineNote extends StatelessWidget {
  const FbOfflineNote({required this.since, super.key});

  final DateTime since;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(FbIcons.wifiSlash, size: 18, color: c.inkSoft),
        const SizedBox(width: 8),
        Expanded(
          child: FbLiveText(
            (context, format) =>
                context.l10n.coreOfflineSince(when: format.ago(since)),
            style: context.type.caption.tabular.tinted(c.inkSoft),
          ),
        ),
      ],
    );
  }
}

/// A soft grey block where text or a picture will be.
class FbSkeleton extends StatelessWidget {
  const FbSkeleton({this.width, this.height = 14, this.radius = 7, super.key});

  const FbSkeleton.circle(double size, {super.key})
    : width = size,
      height = size,
      radius = size / 2;

  final double? width;
  final double height;
  final double radius;

  @override
  Widget build(BuildContext context) => Container(
    width: width,
    height: height,
    decoration: BoxDecoration(
      color: context.colors.line,
      borderRadius: BorderRadius.circular(radius),
    ),
  );
}

/// Breathes slowly while something loads. Stands still with reduced motion.
class FbSkeletonPulse extends StatefulWidget {
  const FbSkeletonPulse({required this.child, super.key});

  final Widget child;

  @override
  State<FbSkeletonPulse> createState() => _FbSkeletonPulseState();
}

class _FbSkeletonPulseState extends State<FbSkeletonPulse>
    with SingleTickerProviderStateMixin {
  late final _controller = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1100),
    lowerBound: 0.55,
    value: 1,
  );

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (context.reduceMotion) {
      _controller
        ..stop()
        ..value = 1;
    } else if (!_controller.isAnimating) {
      _controller.repeat(reverse: true);
    }
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) =>
      FadeTransition(opacity: _controller, child: widget.child);
}

/// The usual skeleton: rows with a round picture and two lines.
class FbSkeletonRows extends StatelessWidget {
  const FbSkeletonRows({this.count = 5, this.avatar = true, super.key});

  final int count;
  final bool avatar;

  @override
  Widget build(BuildContext context) {
    const widths = [148.0, 112.0, 176.0, 128.0, 160.0];
    return FbSkeletonPulse(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          for (var i = 0; i < count; i++)
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
              child: Row(
                children: [
                  if (avatar) ...[
                    const FbSkeleton.circle(44),
                    const SizedBox(width: 12),
                  ],
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        FbSkeleton(width: widths[i % widths.length]),
                        const SizedBox(height: 8),
                        FbSkeleton(
                          width: widths[(i + 2) % widths.length] * 0.7,
                          height: 11,
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}
