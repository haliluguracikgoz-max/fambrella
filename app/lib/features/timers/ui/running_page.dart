import 'package:fambrella/features/timers/data/timer.dart';
import 'package:fambrella/features/timers/ui/parts.dart';
import 'package:fambrella/modules/modules.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart' show Bidi;

/// "24 dakika içinde “İyiyim” demezsen Mehmet ve Nermin haber alır": the number is the
/// first word of the sentence and can be read from two metres away. No ring, no map, no
/// clock time: it is calm, because nothing has to be done yet.
class RunningPage extends StatelessWidget {
  const RunningPage({
    required this.timer,
    required this.family,
    required this.actions,
    super.key,
  });

  final SafetyTimer timer;
  final FamilyState family;
  final List<Widget> actions;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final people = peopleOf(timer, family);
    return ScreenOn(
      child: FbPanelPage(
        fill: c.canopy,
        ink: c.onCanopy,
        bar: _Bar(timer.note ?? context.l10n.timersTitle),
        actions: actions,
        child: Column(
          children: [
            if (timer.saidOk)
              _Waits(timer, people)
            else
              _TimeLeft(timer, people),
            const SizedBox(height: 20),
            ToldFaces(people),
          ],
        ),
      ),
    );
  }
}

class _TimeLeft extends StatelessWidget {
  const _TimeLeft(this.timer, this.people);

  final SafetyTimer timer;
  final List<Member> people;

  /// From here on the minutes alone do not fit and say little.
  static const _hours = 100;

  @override
  Widget build(BuildContext context) {
    final format = context.format;
    final t = context.type;
    final ink = context.colors.onCanopy;
    final left = timer.minutesLeft(format.now);
    final inHours = left >= _hours;
    // With large text it gives room to the sentence.
    final size = context.textScale > 1.15 ? 128.0 : 176.0;
    return MergeSemantics(
      child: Column(
        children: [
          SizedBox(
            height: size,
            child: FittedBox(
              fit: BoxFit.scaleDown,
              child: Text(
                inHours
                    ? '${left ~/ 60}:${'${left % 60}'.padLeft(2, '0')}'
                    : format.number(left),
                softWrap: false,
                textScaler: TextScaler.noScaling,
                style: t.display
                    .copyWith(
                      fontSize: size,
                      height: 1,
                      fontWeight: FontWeight.w600,
                      letterSpacing: size * -0.05,
                    )
                    .tabular
                    .tinted(ink),
              ),
            ),
          ),
          // The number is what one has to read from afar, so the words leave it its size.
          MediaQuery.withClampedTextScaling(
            maxScaleFactor: 1.3,
            child: FbWholeWords(
              balanced: true,
              child: Text(
                context.l10n.timersRunning(
                  unit: inHours ? 'hours' : 'minutes',
                  left: left,
                  n: people.length,
                  names: namesOf(people, format),
                ),
                textAlign: TextAlign.center,
                style: t.heading.tinted(ink),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// "İyiyim" was said, but the server has not heard it. Until when it would still be in
/// time is what counts now.
class _Waits extends StatelessWidget {
  const _Waits(this.timer, this.people);

  final SafetyTimer timer;
  final List<Member> people;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final format = context.format;
    final t = context.type;
    final ink = IconTheme.of(context).color!;
    return Semantics(
      liveRegion: true,
      child: MergeSemantics(
        child: Column(
          spacing: 8,
          children: [
            FbTitle(
              l10n.timersOkWaits,
              style: t.display.tinted(ink),
              centered: true,
            ),
            FbWholeWords(
              balanced: true,
              child: Text(
                l10n.timersOkWaitsUntil(
                  n: people.length,
                  time: format.clock(timer.tellsAt),
                  names: namesOf(people, format),
                ),
                textAlign: TextAlign.center,
                style: t.heading
                    .copyWith(fontWeight: FontWeight.w500)
                    .tinted(ink),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Leaving does not stop the timer. The way to an emergency is always there.
class _Bar extends StatelessWidget {
  const _Bar(this.title);

  final String title;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final t = context.type;
    final ink = context.colors.onCanopy;
    return SizedBox(
      height: 56,
      child: Row(
        children: [
          const SizedBox(width: 4),
          FbIconButton(
            FbIcons.arrowLeft,
            label: l10n.coreBack,
            color: ink,
            onPressed: () => fbGoBack(context),
          ),
          Expanded(
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12),
              child: Semantics(
                header: true,
                child: Text(
                  title,
                  // As its first letter runs, or an Arabic app would cut a Turkish note
                  // at its beginning.
                  textDirection: Bidi.startsWithRtl(title)
                      ? TextDirection.rtl
                      : Bidi.startsWithLtr(title)
                      ? TextDirection.ltr
                      : null,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  textAlign: TextAlign.center,
                  style: t.heading
                      .copyWith(fontWeight: FontWeight.w500)
                      .tinted(ink),
                ),
              ),
            ),
          ),
          Semantics(
            button: true,
            container: true,
            label: l10n.coreSosSpoken,
            excludeSemantics: true,
            child: FbTap(
              onTap: () => context.go(Links.emergency),
              shape: CircleBorder(
                side: BorderSide(color: ink.withValues(alpha: 0.4), width: 1.5),
              ),
              child: SizedBox.square(
                dimension: FbSize.touch,
                child: Center(
                  child: Text(
                    l10n.coreSos,
                    textScaler: TextScaler.noScaling,
                    style: t.label
                        .copyWith(fontSize: 14, fontWeight: FontWeight.w700)
                        .tinted(ink),
                  ),
                ),
              ),
            ),
          ),
          const SizedBox(width: 16),
        ],
      ),
    );
  }
}

/// "Süre doldu, 1:42 sonra Mehmet ve Nermin haber alacak": yellow, like every question
/// that waits for me. The alert over the lock screen looks the same.
class DuePage extends StatelessWidget {
  const DuePage({
    required this.timer,
    required this.family,
    required this.actions,
    super.key,
  });

  final SafetyTimer timer;
  final FamilyState family;
  final List<Widget> actions;

  @override
  Widget build(BuildContext context) {
    final l10n = context.l10n;
    final format = context.format;
    final t = context.type;
    final c = context.colors;
    final people = peopleOf(timer, family);
    return ScreenOn(
      child: Semantics(
        scopesRoute: true,
        namesRoute: true,
        explicitChildNodes: true,
        label: l10n.timersTimeIsUp,
        child: FbPanelPage(
          fill: c.sun,
          ink: c.onSun,
          breathes: true,
          actions: actions,
          child: Column(
            children: [
              if (timer.saidOk)
                _Waits(timer, people)
              else ...[
                Text(
                  l10n.timersTimeIsUp,
                  textAlign: TextAlign.center,
                  style: t.heading
                      .copyWith(fontWeight: FontWeight.w500)
                      .tinted(c.onSun),
                ),
                MergeSemantics(
                  child: Column(
                    children: [
                      Text(
                        format.countdown(timer.tellsAt.difference(format.now)),
                        softWrap: false,
                        textScaler: TextScaler.noScaling,
                        style: t.display
                            .copyWith(
                              fontSize: 96,
                              height: 104 / 96,
                              letterSpacing: -3,
                            )
                            .tabular
                            .tinted(c.onSun),
                      ),
                      const SizedBox(height: 4),
                      FbWholeWords(
                        balanced: true,
                        child: Text(
                          l10n.timersUntilTold(
                            n: people.length,
                            names: namesOf(people, format),
                          ),
                          textAlign: TextAlign.center,
                          style: t.heading.tinted(c.onSun),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
              const SizedBox(height: 24),
              ToldFaces(people),
            ],
          ),
        ),
      ),
    );
  }
}
