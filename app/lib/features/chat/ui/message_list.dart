import 'dart:async';
import 'dart:math' as math;

import 'package:fambrella/domain/chat/chat.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';

/// The messages, the newest at the bottom.
///
/// Whoever is there stays there: a new message pushes the others up. Whoever reads
/// further up is left in peace, and a round button says how many have come. To make that
/// possible the list has two halves that grow away from each other, so nothing that is
/// added on either end can move what is on the screen.
class MessageList extends StatefulWidget {
  const MessageList({
    required this.lines,
    required this.builder,
    required this.onSeen,
    required this.hasEarlier,
    required this.loadEarlier,
    this.startsAt,
    super.key,
  });

  /// Oldest first.
  final List<Line> lines;
  final Widget Function(Line line) builder;

  /// The newest message is on the screen.
  final VoidCallback onSeen;

  final bool hasEarlier;

  /// False when it did not work.
  final Future<bool> Function() loadEarlier;

  /// The first message that was not read. When all of them do not fit on the screen, the
  /// list opens here and not at the end.
  final String? startsAt;

  @override
  State<MessageList> createState() => MessageListState();
}

enum _Earlier { idle, loading, failed }

class MessageListState extends State<MessageList> {
  static const _middle = ValueKey('middle');

  final _scroll = _TalkScroll();

  /// The first line of the lower half. Null: everything belongs to the upper one.
  late String? _lowerFrom = widget.startsAt;

  /// How many have come since the person has left the end, or null while they are there.
  final _missed = ValueNotifier<int?>(null);
  late String? _lastSeen = widget.startsAt == null ? _newest : _readBefore();

  /// Lines that have just come and grow into the list.
  final _arriving = <String>{};
  _Earlier _earlier = _Earlier.idle;

  String? get _newest => widget.lines.lastOrNull?.id;

  String? _readBefore() => widget.lines
      .takeWhile((line) => line.id != widget.startsAt)
      .lastOrNull
      ?.id;

  /// Whether the newest message is on the screen.
  bool get isAtNewest => _missed.value == null;

  @override
  void didUpdateWidget(MessageList oldWidget) {
    super.didUpdateWidget(oldWidget);
    final known = {for (final line in oldWidget.lines) line.id};
    final last = widget.lines.lastIndexWhere((line) => known.contains(line.id));
    final added = widget.lines.sublist(last + 1);
    if (added.isEmpty || last < 0) return;
    _lowerFrom ??= added.first.id;
    // A whole page that comes at once after an hour without internet is just there.
    if (isAtNewest && added.length <= 3) {
      _arriving.addAll(added.map((line) => line.id));
    }
    final isMine = added.any((line) => line.isMine && line.unsent != null);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      if (isMine) {
        unawaited(toNewest());
      } else {
        _look(_scroll.position);
      }
    });
  }

  @override
  void dispose() {
    _scroll.dispose();
    _missed.dispose();
    super.dispose();
  }

  /// Goes to the newest message. From far away it only runs the last screen.
  Future<void> toNewest() async {
    if (!_scroll.hasClients) return;
    final position = _scroll.position;
    final distance = position.pixels - position.minScrollExtent;
    if (distance > position.viewportDimension) {
      setState(() => _lowerFrom = null);
      position.jumpTo(position.viewportDimension);
      await WidgetsBinding.instance.endOfFrame;
      if (!mounted) return;
    }
    if (context.reduceMotion || distance < 1) {
      _scroll.jumpTo(_scroll.position.minScrollExtent);
    } else {
      await _scroll.animateTo(
        _scroll.position.minScrollExtent,
        duration: FbMotion.fast,
        curve: FbMotion.ease,
      );
      // It may have grown on the way.
      if (mounted) _scroll.jumpTo(_scroll.position.minScrollExtent);
    }
  }

  void _look(ScrollMetrics metrics) {
    if (metrics.extentBefore < 24) {
      _missed.value = null;
      _lastSeen = _newest;
      widget.onSeen();
    } else if (metrics.extentBefore > 96 || _missed.value != null) {
      final from = widget.lines.lastIndexWhere((line) => line.id == _lastSeen);
      _missed.value = widget.lines
          .skip(from + 1)
          .where((line) => !line.isMine)
          .length;
    }
    final isNear = metrics.extentAfter < metrics.viewportDimension;
    if (isNear && widget.hasEarlier && _earlier == _Earlier.idle) {
      unawaited(_loadEarlier());
    }
  }

  Future<void> _loadEarlier() async {
    setState(() => _earlier = _Earlier.loading);
    final isThere = await widget.loadEarlier();
    if (!mounted) return;
    setState(() => _earlier = isThere ? _Earlier.idle : _Earlier.failed);
  }

  Widget _half(List<Line> lines, {Key? key}) => SliverList.builder(
    key: key,
    itemCount: lines.length,
    itemBuilder: (context, i) {
      final line = lines[i];
      return _Arrival(
        key: ValueKey(line.id),
        isNew: _arriving.contains(line.id),
        onDone: () => _arriving.remove(line.id),
        child: widget.builder(line),
      );
    },
    findChildIndexCallback: (key) {
      final i = lines.indexWhere((line) => ValueKey(line.id) == key);
      return i < 0 ? null : i;
    },
  );

  @override
  Widget build(BuildContext context) {
    final lines = widget.lines;
    final found = lines.indexWhere((line) => line.id == _lowerFrom);
    final cut = found < 0 ? lines.length : found;
    return Stack(
      children: [
        NotificationListener<ScrollMetricsNotification>(
          onNotification: (change) {
            _look(change.metrics);
            return false;
          },
          child: NotificationListener<ScrollUpdateNotification>(
            onNotification: (change) {
              _look(change.metrics);
              return false;
            },
            child: CustomScrollView(
              controller: _scroll,
              reverse: true,
              center: _middle,
              physics: const _StaysAtNewest(
                parent: AlwaysScrollableScrollPhysics(),
              ),
              keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
              slivers: [
                // From here on downwards.
                const SliverToBoxAdapter(child: SizedBox(height: FbSpace.item)),
                _half(lines.sublist(cut)),
                // From here on upwards.
                _half(lines.sublist(0, cut).reversed.toList(), key: _middle),
                SliverToBoxAdapter(
                  child: _Top(
                    state: widget.hasEarlier ? _earlier : null,
                    onRetry: _loadEarlier,
                  ),
                ),
              ],
            ),
          ),
        ),
        PositionedDirectional(
          end: FbSpace.margin,
          bottom: FbSpace.x2,
          child: ValueListenableBuilder(
            valueListenable: _missed,
            builder: (context, missed, _) => AnimatedSwitcher(
              duration: context.reduceMotion ? Duration.zero : FbMotion.fast,
              child: missed == null
                  ? const SizedBox.shrink()
                  : _ToNewest(count: missed, onPressed: toNewest),
            ),
          ),
        ),
      ],
    );
  }
}

/// What stands above the oldest message that is here.
class _Top extends StatelessWidget {
  const _Top({required this.state, required this.onRetry});

  /// Null when there is nothing before it.
  final _Earlier? state;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) => switch (state) {
    null || _Earlier.idle => const SizedBox(height: FbSpace.x4),
    _Earlier.loading => const Padding(
      padding: EdgeInsets.all(FbSpace.x4),
      child: Center(child: FbSpinner()),
    ),
    _Earlier.failed => Padding(
      padding: const EdgeInsets.fromLTRB(20, 16, 20, 0),
      child: Column(
        children: [
          Text(
            context.l10n.chatEarlierFailed,
            textAlign: TextAlign.center,
            style: context.type.caption.tinted(context.colors.inkSoft),
          ),
          FbButton.quiet(
            context.l10n.coreRetry,
            dense: true,
            onPressed: onRetry,
          ),
        ],
      ),
    ),
  };
}

/// Back to the end, with the number of messages that have come in the meantime.
class _ToNewest extends StatelessWidget {
  const _ToNewest({required this.count, required this.onPressed});

  final int count;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final l10n = context.l10n;
    return Semantics(
      button: true,
      label: [
        l10n.chatToNewest,
        if (count > 0) l10n.chatNew(n: count),
      ].join('. '),
      child: DecoratedBox(
        decoration: ShapeDecoration(
          shape: const StadiumBorder(),
          shadows: [fbShadow(context)],
        ),
        child: FbTap(
          onTap: onPressed,
          color: c.card,
          shape: const StadiumBorder(),
          child: ConstrainedBox(
            constraints: const BoxConstraints(minWidth: 48, minHeight: 48),
            child: Padding(
              padding: EdgeInsets.symmetric(horizontal: count > 0 ? 16 : 12),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  if (count > 0) ...[
                    ExcludeSemantics(
                      child: Text('$count', style: context.type.label.tabular),
                    ),
                    const SizedBox(width: 6),
                  ],
                  Icon(FbIcons.arrowDown, size: count > 0 ? 20 : 24),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// A line that has just come pushes the others up instead of making them jump.
class _Arrival extends StatefulWidget {
  const _Arrival({
    required this.isNew,
    required this.onDone,
    required this.child,
    super.key,
  });

  final bool isNew;
  final VoidCallback onDone;
  final Widget child;

  @override
  State<_Arrival> createState() => _ArrivalState();
}

class _ArrivalState extends State<_Arrival>
    with SingleTickerProviderStateMixin {
  AnimationController? _grow;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_grow != null || !widget.isNew) return;
    _grow = AnimationController(vsync: this, duration: FbMotion.fast);
    if (context.reduceMotion) {
      _grow!.value = 1;
      widget.onDone();
    } else {
      _grow!.forward().whenComplete(widget.onDone);
    }
  }

  @override
  void dispose() {
    _grow?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final grow = _grow;
    if (grow == null) return widget.child;
    return SizeTransition(
      sizeFactor: grow.drive(CurveTween(curve: FbMotion.ease)),
      axisAlignment: -1,
      child: widget.child,
    );
  }
}

/// While the newest message is on the screen it stays there, whatever is added, grows or
/// shrinks.
class _StaysAtNewest extends ScrollPhysics {
  const _StaysAtNewest({super.parent});

  @override
  _StaysAtNewest applyTo(ScrollPhysics? ancestor) =>
      _StaysAtNewest(parent: buildParent(ancestor));

  @override
  double adjustPositionForNewDimensions({
    required ScrollMetrics oldPosition,
    required ScrollMetrics newPosition,
    required bool isScrolling,
    required double velocity,
  }) {
    // Not where the last picture was drawn, but where it is now: something may come in
    // the very moment in which somebody moves away.
    final wasThere = newPosition.pixels <= oldPosition.minScrollExtent + 1;
    return wasThere && !isScrolling
        ? newPosition.minScrollExtent
        : super.adjustPositionForNewDimensions(
            oldPosition: oldPosition,
            newPosition: newPosition,
            isScrolling: isScrolling,
            velocity: velocity,
          );
  }
}

class _TalkScroll extends ScrollController {
  _TalkScroll() : super(keepScrollOffset: false);

  @override
  ScrollPosition createScrollPosition(
    ScrollPhysics physics,
    ScrollContext context,
    ScrollPosition? oldPosition,
  ) => _TalkPosition(
    physics: physics,
    context: context,
    oldPosition: oldPosition,
  );
}

/// Begins with the middle of the list near the top of the screen, so that the first new
/// message can be read, or at the end when that is closer.
class _TalkPosition extends ScrollPositionWithSingleContext {
  _TalkPosition({
    required super.physics,
    required super.context,
    super.oldPosition,
  }) : super(initialPixels: 0, keepScrollOffset: false);

  /// This much of what was read before stays visible.
  static const _before = 72.0;

  /// Every try lays the list out again.
  int _tries = 0;

  @override
  bool applyContentDimensions(double minScrollExtent, double maxScrollExtent) {
    if (!haveDimensions && _tries < 5) {
      final start = math.max(_before - viewportDimension, minScrollExtent);
      if (start != pixels) {
        _tries++;
        correctPixels(start);
        return false;
      }
    }
    return super.applyContentDimensions(minScrollExtent, maxScrollExtent);
  }
}
