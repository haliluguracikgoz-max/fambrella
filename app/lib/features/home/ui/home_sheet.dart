import 'dart:async';
import 'dart:math' as math;
import 'dart:ui' show lerpDouble;

import 'package:fambrella/features/home/data/sheet_steps.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/scheduler.dart';

/// What the sheet of home says.
@immutable
class HomePanel {
  const HomePanel({
    required this.about,
    required this.body,
    this.title,
    this.actions,
    this.more,
    this.part = 0.5,
    this.beginsWithSun = false,
  });

  /// The person and what matters about them. With something else the sheet begins anew: at
  /// its top and in the middle of the page.
  final Object about;

  /// Is always in sight, unless the text is so large that it fills the sheet.
  final Widget? title;

  /// Stays in sight while [body] scrolls, unless the text is so large that little room
  /// would be left for it.
  final Widget? actions;
  final Widget body;

  /// What matters less. Of this the sheet shows only the beginning until it is pulled up,
  /// so that the map keeps its room.
  final Widget? more;

  /// How much of the page the sheet takes when it has more to say than that.
  final double part;

  /// [title] begins with yellow, because something is asked of me.
  final bool beginsWithSun;
}

/// The sheet over the map. It is as high as what it says, at most half of the page until
/// somebody pulls it up, and glides when that changes. Only for a filled button it opens
/// further by itself.
class HomeSheet extends StatefulWidget {
  const HomeSheet({
    required this.panel,
    required this.roof,
    required this.onCover,
    this.strips = 0,
    this.isTall = false,
    this.above,
    super.key,
  });

  final HomePanel panel;

  /// How far the umbrella hangs down. The sheet stays below it.
  final double roof;

  /// How much of the map the strips below the umbrella cover. A list opens less far for
  /// them.
  final double strips;

  /// How much of the map the sheet is going to cover, said when it sets out. With
  /// `hidesMap` it was pulled up so far that nothing useful is left of the map. Then it
  /// counts like a sheet in the middle, because nobody looks at the map. Also said when it
  /// speaks of something else and covers as much as before.
  final void Function(double height, {required bool hidesMap}) onCover;

  /// Takes the whole page below the umbrella, because there is no map to look at.
  final bool isTall;

  /// Floats above the end of the sheet, for example "centre again".
  final Widget? above;

  @override
  State<HomeSheet> createState() => _HomeSheetState();
}

class _HomeSheetState extends State<HomeSheet>
    with SingleTickerProviderStateMixin {
  static const _headerAt = 16.0;

  /// Half a row says that there is more.
  static const _peep = 28.0;

  /// A strip of the map lower than this, below the umbrella, has no room for a face.
  static const _glimpse = 120.0;

  /// Below a filled button, so that it does not look cut off.
  static const _air = 12.0;

  final _sheet = DraggableScrollableController();

  /// The present height, for what floats above the sheet.
  final _height = ValueNotifier<double>(0);

  /// The way to another height. The animation of the sheet itself does not end when the
  /// heights change, and two of them would pull at it.
  late final AnimationController _way;
  double _from = 0;
  double _to = 0;

  double _screen = 0;

  // How high the parts of the panel are, once they have been laid out.
  double? _title;
  double? _actions;
  double? _body;
  double? _more;
  bool _isGathering = false;

  /// Where they are, to look for the buttons in them. Others with another panel: a part
  /// that stays the same one does not tell its height again.
  var _parts = _Parts();

  /// The panel that [_steps] belong to.
  Object? _placed;
  SheetSteps? _steps;
  late SheetLevel _level = _start;

  /// Whether they stay in sight while the rest scrolls. In very large text they would fill
  /// the sheet, and what comes after them could not be reached.
  bool _pinsTitle = true;
  bool _pinsActions = true;

  int _fingers = 0;
  double _heldAt = 0;

  /// Something changed while a finger held the sheet.
  bool _isBehind = false;

  /// Until then the sheet stands wherever it is told to.
  bool _hasMoved = false;

  SheetLevel get _start => widget.isTall ? SheetLevel.high : SheetLevel.middle;

  @override
  void initState() {
    super.initState();
    _way = AnimationController(vsync: this)
      ..addListener(_walk)
      ..addStatusListener(_arrive);
    _sheet.addListener(_follow);
  }

  @override
  void didUpdateWidget(HomeSheet oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.panel.about != oldWidget.panel.about) {
      _title = _actions = _body = _more = null;
      _parts = _Parts();
      return;
    }
    if (widget.isTall != oldWidget.isTall) _level = _start;
    if (widget.isTall != oldWidget.isTall ||
        widget.roof != oldWidget.roof ||
        widget.strips != oldWidget.strips ||
        widget.panel.part != oldWidget.panel.part) {
      _gather();
    }
  }

  @override
  void dispose() {
    _way.dispose();
    _sheet.dispose();
    _height.dispose();
    super.dispose();
  }

  double get _now => _sheet.isAttached ? _sheet.size * _screen : _height.value;

  double get _room => math.max(_screen * 0.4, _screen - widget.roof - 16);

  /// All parts tell their height after the same frame.
  void _gather() {
    if (_isGathering) return;
    _isGathering = true;
    scheduleMicrotask(() {
      _isGathering = false;
      if (mounted) _place();
    });
  }

  void _place() {
    if (_fingers > 0) {
      _isBehind = true;
      return;
    }
    final panel = widget.panel;
    final title = panel.title == null ? 0.0 : _title;
    final actions = panel.actions == null ? 0.0 : _actions;
    final more = panel.more == null ? 0.0 : _more;
    final body = _body;
    if (title == null || actions == null || body == null || more == null) {
      return;
    }

    final end = MediaQuery.paddingOf(context).bottom;
    final needed = _headerAt + title + actions + body;
    final answers = _endOfAnswers(title: title, actions: actions);
    final besideStrips = panel.title == null && widget.strips > 0
        ? math.max(
            SheetSteps.listAtLeast,
            _screen - widget.roof - widget.strips - _glimpse,
          )
        : double.infinity;
    final steps = SheetSteps.of(
      screen: _screen,
      room: _room,
      content: math.max(needed + more + end, widget.isTall ? _room : 0),
      rest: math.min(needed + math.min(more, _peep) + end, besideStrips),
      answers: answers == 0
          ? 0
          : math.min(
              answers + _air + end,
              // Whether somebody needs help matters more than the map.
              panel.beginsWithSun ? _room : _screen - widget.roof - _glimpse,
            ),
      part: panel.part,
      title: panel.title == null ? null : _headerAt + title,
    );
    final isNew = panel.about != _placed;
    if (isNew) _level = _start;
    final to = steps[_level];
    if (!isNew && steps == _steps && to == _to) return;

    final isFirst = _steps == null && !_hasMoved;
    _hasMoved = !isFirst;
    setState(() {
      _steps = steps;
      _placed = panel.about;
      _pinsTitle = title < _room * 0.6;
      _pinsActions = title + actions < _room * 0.6;
      _to = to;
      if (isFirst) _height.value = to;
    });
    _tell();
    if (!isFirst) WidgetsBinding.instance.addPostFrameCallback((_) => _go());
  }

  /// How far below the edge of the sheet the last filled button of the panel ends, or 0.
  /// The sheet looks for it itself: a card of another feature may have one as well.
  double _endOfAnswers({required double title, required double actions}) {
    var last = 0.0;
    void look(GlobalKey part, double top) {
      final area = part.currentContext;
      if (area == null) return;
      void visit(Element element) {
        if (element.widget case FbButton(isFilled: true)) {
          final box = element.renderObject! as RenderBox;
          final end = box.localToGlobal(
            box.size.bottomLeft(Offset.zero),
            ancestor: area.findRenderObject(),
          );
          last = math.max(last, top + end.dy);
        } else {
          element.visitChildElements(visit);
        }
      }

      area.visitChildElements(visit);
    }

    look(_parts.title, _headerAt);
    look(_parts.actions, _headerAt + title);
    look(_parts.body, _headerAt + title + actions);
    return last;
  }

  void _go() {
    if (!mounted || !_sheet.isAttached) return;
    _from = _now;
    _way
      ..duration = context.reduceMotion || (_from - _to).abs() < 1
          ? Duration.zero
          : FbMotion.turn
      ..forward(from: 0);
  }

  void _walk() {
    if (!_sheet.isAttached) return;
    final part = FbMotion.ease.transform(_way.value);
    _sheet.jumpTo((lerpDouble(_from, _to, part)! / _screen).clamp(0, 1));
  }

  void _arrive(AnimationStatus status) {
    // From here on it cannot be pulled back to where it came from.
    if (status.isCompleted) setState(() {});
  }

  void _follow() {
    // The sheet may take over another height while it is being built.
    if (SchedulerBinding.instance.schedulerPhase ==
        SchedulerPhase.persistentCallbacks) {
      SchedulerBinding.instance.addPostFrameCallback((_) => _follow());
      return;
    }
    if (!mounted || !_sheet.isAttached) return;
    _height.value = _now;
    final steps = _steps;
    if (steps == null || _way.isAnimating) return;
    final level = steps.at(_now, present: _level);
    if (level == null || level == _level) return;
    _level = level;
    _to = steps[level];
    _tell();
  }

  void _tell() {
    final middle = _steps!.middle;
    final left = _room - _to;
    final hidesMap = left < FbSize.touch || (_to > middle && left < _glimpse);
    widget.onCover(hidesMap ? math.min(_to, middle) : _to, hidesMap: hidesMap);
  }

  void _onDown() {
    _fingers++;
    if (_fingers > 1) return;
    _hasMoved = true;
    _heldAt = _now;
    if (!_way.isAnimating) return;
    _way.stop();
    _isBehind = true;
  }

  void _onUp() {
    _fingers = math.max(0, _fingers - 1);
    // After the sheet has heard of it as well.
    if (_fingers == 0) scheduleMicrotask(_release);
  }

  void _release() {
    if (!mounted || _fingers > 0 || !_isBehind) return;
    _isBehind = false;
    if ((_now - _heldAt).abs() > kTouchSlop) {
      _level = _steps?.nearest(_now) ?? _level;
    }
    _to = double.nan;
    _place();
  }

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, constraints) {
      if (constraints.maxHeight != _screen) {
        _screen = constraints.maxHeight;
        if (_steps != null) _gather();
      }
      return Stack(
        fit: StackFit.expand,
        children: [
          Listener(
            onPointerDown: (_) => _onDown(),
            onPointerUp: (_) => _onUp(),
            onPointerCancel: (_) => _onUp(),
            child: _sheetOf(widget.panel),
          ),
          if (widget.above case final above?)
            ValueListenableBuilder(
              valueListenable: _height,
              builder: (_, height, child) => PositionedDirectional(
                end: FbSpace.margin,
                bottom: height + FbSpace.item,
                child: height > (_steps?.middle ?? 0) + 1
                    ? const SizedBox.shrink()
                    : child!,
              ),
              child: above,
            ),
        ],
      );
    },
  );

  Widget _sheetOf(HomePanel panel) {
    final steps =
        _steps ??
        SheetSteps.of(
          screen: _screen,
          room: _room,
          content: _screen,
          part: panel.part,
        );
    // Until it has arrived the sheet may stand where it came from.
    final now = !_hasMoved || steps.at(_now, present: _level) != null
        ? steps[_level]
        : _now;
    double part(double height) => (height / _screen).clamp(0, 1);
    final low = part(math.min(steps.low, now));
    final middle = part(steps.middle);
    final high = part(math.max(steps.high, now));

    final title = _part(
      panel.title,
      key: _parts.title,
      onHeight: (height) => _title = height,
    );
    final actions = _part(
      panel.actions,
      key: _parts.actions,
      onHeight: (height) => _actions = height,
    );
    return FbMapSheet(
      controller: _sheet,
      sizes: {low, middle, high}.toList(),
      initial: part(now).clamp(low, high),
      headerAt: _headerAt,
      beginsWithSun: panel.beginsWithSun,
      about: panel.about,
      end: 0,
      header: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [if (_pinsTitle) ?title, if (_pinsActions) ?actions],
      ),
      slivers: [
        for (final piece in [
          if (!_pinsTitle) title,
          if (!_pinsActions) actions,
          _part(
            panel.body,
            key: _parts.body,
            onHeight: (height) => _body = height,
          ),
          _part(panel.more, onHeight: (height) => _more = height),
        ])
          if (piece != null) SliverToBoxAdapter(child: piece),
      ],
    );
  }

  /// A part of the panel that tells how high it is.
  Widget? _part(
    Widget? child, {
    required ValueChanged<double> onHeight,
    Key? key,
  }) => child == null
      ? null
      : _Appearing(
          child: FbMeasured(
            key: key,
            onHeight: (height) {
              onHeight(height);
              _gather();
            },
            child: child,
          ),
        );
}

class _Parts {
  final title = GlobalKey();
  final actions = GlobalKey();
  final body = GlobalKey();
}

/// What is new on the sheet fades in.
class _Appearing extends StatelessWidget {
  const _Appearing({required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) => TweenAnimationBuilder(
    tween: Tween<double>(begin: 0, end: 1),
    duration: context.reduceMotion ? Duration.zero : FbMotion.fast,
    curve: FbMotion.ease,
    builder: (_, shown, child) => Opacity(opacity: shown, child: child),
    child: child,
  );
}
