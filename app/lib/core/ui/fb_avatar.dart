import 'package:fambrella/core/l10n/l10n.dart';
import 'package:fambrella/core/theme/fb_theme.dart';
import 'package:fambrella/core/ui/fb_icons.dart';
import 'package:flutter/material.dart';

/// What a person's avatar has to tell, the same sign in a list, in the canopy and on the
/// arc of an emergency. Colour never stands alone: every state has words, and all but the
/// pale and the plain ones an icon.
enum FbPersonState {
  /// Nothing to say.
  ok,

  // How the phone is doing.
  lowBattery,
  late,
  noSignal,
  phoneOff,
  locationHidden,

  /// The person has stopped the protection.
  paused,
  sos,

  // While an emergency, a siren or a question runs: does this person know?

  /// Not reached yet.
  waiting,

  /// The phone has rung.
  reached,
  seen,
  coming,

  /// No internet on one of the two sides: it went out as a text message.
  textMessage,
  notReached,

  /// A siren sounds there right now.
  ringing;

  /// The avatar is pale: what we show about this person is not current, or they do not
  /// know yet.
  bool get dimmed => switch (this) {
    noSignal ||
    phoneOff ||
    locationHidden ||
    paused ||
    waiting ||
    textMessage ||
    notReached => true,
    _ => false,
  };

  bool get warns => this == lowBattery || this == late;

  /// Good news.
  bool get isSafe => this == seen || this == coming;

  IconData? get icon => switch (this) {
    ok || waiting || reached => null,
    lowBattery => FbIconsFill.batteryLow,
    late => FbIconsFill.clock,
    noSignal || notReached => FbIcons.cellSignalSlash,
    phoneOff => FbIcons.power,
    locationHidden => FbIcons.gpsSlash,
    paused => FbIconsFill.pause,
    sos || ringing => FbIconsFill.siren,
    seen => FbIcons.check,
    coming => FbIconsFill.personSimpleRun,
    textMessage => FbIconsFill.chatText,
  };

  String? words(L10n l10n) => switch (this) {
    ok => null,
    lowBattery => l10n.coreLowBattery,
    late => l10n.coreLate,
    noSignal => l10n.coreNoSignal,
    phoneOff => l10n.corePhoneOff,
    locationHidden => l10n.coreLocationHidden,
    paused => l10n.coreProtectionOff,
    sos => l10n.coreEmergency,
    waiting => l10n.coreAnswerSending,
    reached => l10n.coreAnswerReached,
    seen => l10n.coreAnswerSeen,
    coming => l10n.coreAnswerComing,
    textMessage => l10n.coreAnswerText,
    notReached => l10n.coreAnswerNotReached,
    ringing => l10n.coreAnswerRinging,
  };
}

/// Turns a photo address into an image. The app puts one above everything that
/// signs in and keeps files on the phone; without one, initials are shown.
class FbPhotos extends InheritedWidget {
  const FbPhotos({required this.resolve, required super.child, super.key});

  final ImageProvider Function(String url) resolve;

  static ImageProvider? maybe(BuildContext context, String? url) {
    if (url == null || url.isEmpty) return null;
    return context.dependOnInheritedWidgetOfExactType<FbPhotos>()?.resolve(url);
  }

  @override
  bool updateShouldNotify(FbPhotos oldWidget) => resolve != oldWidget.resolve;
}

/// A person: the photo, or the first letter on the person's own soft colour.
class FbAvatar extends StatelessWidget {
  const FbAvatar({
    required this.name,
    required this.colorIndex,
    this.photoUrl,
    this.size = 44,
    this.state = FbPersonState.ok,
    this.onCanopy = false,
    this.onSun = false,
    super.key,
  });

  final String name;

  /// Null for somebody who is not in the family: they have no colour.
  final int? colorIndex;
  final String? photoUrl;
  final double size;
  final FbPersonState state;

  /// The canopy is dark in both themes, so its badges use the bright tones.
  final bool onCanopy;

  /// On the lit panel. Yellow must not shine through a pale face, it would look ill.
  final bool onSun;

  static final _arabic = RegExp(r'\p{Script=Arabic}', unicode: true);

  static String initial(String name) {
    final trimmed = name.trim();
    if (trimmed.isEmpty) return '?';
    return FbLanguage.tr.upper(trimmed.characters.first);
  }

  static Widget _letter(String name, double size, Color color) {
    final sign = initial(name);
    return Container(
      alignment: Alignment.center,
      // Most Arabic letters reach below the line, so the middle of the line is too low.
      padding: EdgeInsets.only(
        bottom: _arabic.hasMatch(sign) ? size * 0.06 : 0,
      ),
      child: Text(
        sign,
        textScaler: TextScaler.noScaling,
        style: TextStyle(
          fontFamily: FbType.family,
          fontFamilyFallback: FbType.fallback,
          fontWeight: FontWeight.w600,
          fontSize: size * 0.42,
          height: 1,
          leadingDistribution: TextLeadingDistribution.even,
          color: color,
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final photo = FbPhotos.maybe(context, photoUrl);
    var (tint, onTint) = switch (colorIndex) {
      final index? => (c.tint(index), FbColors.inkOnTint),
      null => (c.plus, c.ink),
    };
    final isPaleOnSun = onSun && state.dimmed;
    if (isPaleOnSun) {
      tint = Color.alphaBlend(tint.withValues(alpha: 0.36), Colors.white);
      onTint = FbColors.inkOnTint.withValues(alpha: 0.56);
    }
    final letter = _letter(name, size, onTint);
    Widget face = SizedBox.square(
      dimension: size,
      child: ColoredBox(
        color: tint,
        child: photo == null
            ? letter
            : Image(
                image: photo,
                fit: BoxFit.cover,
                opacity: isPaleOnSun ? const AlwaysStoppedAnimation(0.5) : null,
                gaplessPlayback: true,
                errorBuilder: (_, _, _) => letter,
                frameBuilder: (_, child, frame, sync) =>
                    sync || frame != null ? child : letter,
              ),
      ),
    );
    if (state.dimmed && !isPaleOnSun) {
      face = Opacity(opacity: onCanopy ? 0.45 : 0.5, child: face);
    }

    final icon = state.icon;
    if (icon == null) return ExcludeSemantics(child: ClipOval(child: face));

    final badge = (size * 0.42).clamp(18.0, 28.0);
    return ExcludeSemantics(
      child: SizedBox.square(
        dimension: size,
        child: Stack(
          clipBehavior: Clip.none,
          children: [
            ClipPath(
              clipper: _NotchedCircle(
                badge: badge,
                textDirection: Directionality.of(context),
              ),
              child: face,
            ),
            PositionedDirectional(
              end: -badge * 0.22,
              bottom: -badge * 0.12,
              child: _Badge(state: state, size: badge, onCanopy: onCanopy),
            ),
          ],
        ),
      ),
    );
  }
}

/// The place of somebody who is invited and has not come yet: a ring with their letter.
class FbKeptPlace extends StatelessWidget {
  const FbKeptPlace({
    required this.name,
    this.size = 44,
    this.onCanopy = false,
    super.key,
  });

  final String name;
  final double size;
  final bool onCanopy;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final color = (onCanopy ? c.onCanopy : c.ink).withValues(alpha: 0.56);
    return ExcludeSemantics(
      child: SizedBox.square(
        dimension: size,
        child: DecoratedBox(
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            border: Border.all(color: color, width: 1.5),
          ),
          child: FbAvatar._letter(name, size, color),
        ),
      ),
    );
  }
}

class _Badge extends StatelessWidget {
  const _Badge({
    required this.state,
    required this.size,
    required this.onCanopy,
  });

  final FbPersonState state;
  final double size;
  final bool onCanopy;

  @override
  Widget build(BuildContext context) {
    final c = context.colors;
    final (background, foreground) = switch (state) {
      FbPersonState.sos => onCanopy ? (c.onSos, c.sos) : (c.sos, c.onSos),
      FbPersonState.ringing when !onCanopy => (c.ink, c.ground),
      _ when state.isSafe => (
        onCanopy ? FbColors.safeOnCanopy : c.safe,
        onCanopy ? FbColors.inkOnTint : c.ground,
      ),
      _ when state.warns => (
        onCanopy ? FbColors.warnOnCanopy : c.warn,
        onCanopy || c.isDark ? FbColors.inkOnTint : Colors.white,
      ),
      _ =>
        onCanopy
            ? (
                Color.alphaBlend(c.onCanopy.withValues(alpha: 0.24), c.canopy),
                c.onCanopy,
              )
            : (c.inkSoft, c.card),
    };
    return DecoratedBox(
      decoration: BoxDecoration(color: background, shape: BoxShape.circle),
      child: SizedBox.square(
        dimension: size,
        child: Icon(state.icon, size: size * 0.68, color: foreground),
      ),
    );
  }
}

/// The avatar's circle with a clean gap around the badge, so that it sits well on
/// any background.
class _NotchedCircle extends CustomClipper<Path> {
  const _NotchedCircle({required this.badge, required this.textDirection});

  final double badge;
  final TextDirection textDirection;

  @override
  Path getClip(Size size) {
    final centerX = size.width + badge * 0.22 - badge / 2;
    final center = Offset(
      textDirection == TextDirection.ltr ? centerX : size.width - centerX,
      size.height + badge * 0.12 - badge / 2,
    );
    return Path.combine(
      PathOperation.difference,
      Path()..addOval(Offset.zero & size),
      Path()..addOval(Rect.fromCircle(center: center, radius: badge / 2 + 2)),
    );
  }

  @override
  bool shouldReclip(_NotchedCircle oldClipper) =>
      badge != oldClipper.badge || textDirection != oldClipper.textDirection;
}

/// A few people in little space, for example who takes part in an appointment. The last
/// circle counts whoever has no place.
class FbAvatarStack extends StatelessWidget {
  const FbAvatarStack({
    required this.people,
    this.size = 28,
    this.max = 5,
    super.key,
  });

  final List<({String name, int colorIndex, String? photoUrl})> people;
  final double size;
  final int max;

  @override
  Widget build(BuildContext context) {
    final shown = people.length > max ? people.take(max - 1).toList() : people;
    final more = people.length - shown.length;
    final step = size * _step;
    final faces = [
      for (final person in shown)
        FbAvatar(
          name: person.name,
          colorIndex: person.colorIndex,
          photoUrl: person.photoUrl,
          size: size,
        ),
      if (more > 0) FbMoreFaces(more, size: size),
    ];
    return ExcludeSemantics(
      child: SizedBox(
        width: size + step * (faces.length - 1),
        height: size,
        child: Stack(
          children: [
            for (final (i, face) in faces.indexed)
              PositionedDirectional(
                start: i * step,
                child: i == faces.length - 1
                    ? face
                    : ClipPath(
                        clipper: _BehindTheNext(
                          step: step,
                          textDirection: Directionality.of(context),
                        ),
                        child: face,
                      ),
              ),
          ],
        ),
      ),
    );
  }

  /// From one face to the next, as a part of their size.
  static const _step = 0.76;
}

/// Makes room for the next face and a gap around it, on whatever they lie.
class _BehindTheNext extends CustomClipper<Path> {
  const _BehindTheNext({required this.step, required this.textDirection});

  final double step;
  final TextDirection textDirection;

  static const _gap = 1.5;

  @override
  Path getClip(Size size) {
    final toNext = textDirection == TextDirection.ltr ? step : -step;
    return Path.combine(
      PathOperation.difference,
      Path()..addRect(Offset.zero & size),
      Path()..addOval(
        Rect.fromCircle(
          center: size.center(Offset(toNext, 0)),
          radius: size.width / 2 + _gap,
        ),
      ),
    );
  }

  @override
  bool shouldReclip(_BehindTheNext old) =>
      step != old.step || textDirection != old.textDirection;
}

/// "+7": the last circle of a row or an arc of faces, as large as the others.
class FbMoreFaces extends StatelessWidget {
  const FbMoreFaces(this.count, {this.size = 44, super.key});

  final int count;
  final double size;

  @override
  Widget build(BuildContext context) => Container(
    width: size,
    height: size,
    alignment: Alignment.center,
    decoration: BoxDecoration(
      shape: BoxShape.circle,
      color: context.colors.plus,
    ),
    // The plus stands before the number in Arabic as well.
    child: Text(
      '+$count',
      textDirection: TextDirection.ltr,
      textScaler: TextScaler.noScaling,
      style: context.type.label.tabular.copyWith(
        fontSize: size * 0.36,
        height: 1,
        letterSpacing: -0.02 * size * 0.36,
      ),
    ),
  );
}
