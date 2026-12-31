import 'dart:io';
import 'dart:math' as math;
import 'dart:ui' as ui;

import 'package:clock/clock.dart';
import 'package:fambrella/core/ui/ui.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_test/flutter_test.dart';

import 'fonts.dart';
import 'in_sight.dart';
import 'look.dart';
import 'touch.dart';
import 'whole_words.dart';

export 'look.dart';
export 'touch.dart';
export 'whole_words.dart';

/// Every picture is taken at this moment.
final shotTime = DateTime(2026, 12, 30, 9, 41);

/// Where pictures go. Not committed.
const shotFolder = 'build/shots';

const _pixelRatio = 2.0;
final _taken = <String, List<(String, ui.Image)>>{};

/// Call once in `main()` of a file with shots. After the tests it writes
/// `build/shots/<group>/_sheet.png` with everything side by side.
void shotGroup(String group, {int columns = 4, double scale = 1}) {
  _taken[group] = [];
  setUpAll(loadAppFonts);
  tearDownAll(() async {
    final images = _taken.remove(group)!;
    if (images.isEmpty) return;
    await writeContactSheet(
      '$shotFolder/$group/_sheet.png',
      images,
      columns: math.min(columns, images.length),
      scale: scale,
    );
  });
}

/// Renders [builder] in each of the [looks] to
/// `build/shots/<group>/<name>_<look>.png`.
void shotWidget(
  String group,
  String name,
  WidgetBuilder builder, {
  List<Look> looks = Look.all,
  Future<void> Function(WidgetTester tester)? act,
  bool statusBar = false,
}) {
  for (final look in Look.wanted(looks)) {
    testWidgets('shot $group/$name $look', (tester) async {
      await withClock(Clock.fixed(shotTime), () async {
        final view = _prepare(tester, look, statusBar: statusBar);
        await tester.pumpWidget(view.wrap(_frame(look, builder)));
        await view.settle();
        if (act != null) {
          await act(tester);
        }
        await view.capture(group, '${name}_${look.name}');
      });
    });
  }
}

/// A test of one component in our theme and language: `await pumpFb(tester, (context) =>
/// FbButton('Kaydet', onPressed: …));`
Future<void> pumpFb(
  WidgetTester tester,
  WidgetBuilder builder, {
  Look look = Look.tr,
  bool statusBar = false,
}) async {
  _prepare(tester, look, statusBar: statusBar);
  addTearDown(() => debugDisableShadows = true);
  await tester.runAsync(loadAppFonts);
  await tester.pumpWidget(_frame(look, builder));
  debugDisableShadows = true;
}

/// Presses [finder] for [time] and leaves the finger there. An animation counts from the
/// first frame after the touch, as on a phone.
Future<TestGesture> holdDown(
  WidgetTester tester,
  Finder finder,
  Duration time,
) async {
  final finger = await tester.startGesture(tester.getCenter(finder));
  await tester.pump();
  await tester.pump(time);
  return finger;
}

Widget _frame(Look look, WidgetBuilder builder) => MaterialApp(
  debugShowCheckedModeBanner: false,
  theme: fbTheme(
    brightness: look.dark ? Brightness.dark : Brightness.light,
    arabic: look.language == FbLanguage.ar,
  ),
  locale: look.language.locale,
  supportedLocales: [for (final language in FbLanguage.values) language.locale],
  localizationsDelegates: const [
    L10n.delegate,
    GlobalMaterialLocalizations.delegate,
    GlobalWidgetsLocalizations.delegate,
    GlobalCupertinoLocalizations.delegate,
  ],
  builder: (context, child) => MediaQuery(
    data: MediaQuery.of(context).copyWith(
      textScaler: TextScaler.linear(look.textScale),
      disableAnimations: look.reduceMotion,
      alwaysUse24HourFormat: true,
    ),
    child: child!,
  ),
  home: Builder(builder: builder),
);

ShotView _prepare(WidgetTester tester, Look look, {required bool statusBar}) {
  FbFormat.prepare();
  tester.view
    ..physicalSize = look.size * _pixelRatio
    ..devicePixelRatio = _pixelRatio
    ..padding = statusBar
        ? const FakeViewPadding(top: 28 * _pixelRatio, bottom: 20 * _pixelRatio)
        : FakeViewPadding.zero
    ..viewPadding = statusBar
        ? const FakeViewPadding(top: 28 * _pixelRatio, bottom: 20 * _pixelRatio)
        : FakeViewPadding.zero;
  debugDisableShadows = false;
  addTearDown(tester.view.reset);
  return ShotView(tester, look, statusBar: statusBar);
}

/// Shared by [shotWidget] and the full-app shots.
class ShotView {
  ShotView(this.tester, this.look, {required this.statusBar});

  factory ShotView.prepare(
    WidgetTester tester,
    Look look, {
    required bool statusBar,
  }) => _prepare(tester, look, statusBar: statusBar);

  final WidgetTester tester;
  final Look look;
  final bool statusBar;
  final _key = GlobalKey();

  Widget wrap(Widget child) => RepaintBoundary(key: _key, child: child);

  /// Lets fades and pictures finish, without waiting for things that never end.
  Future<void> settle() async {
    await tester.pump();
    // Pictures are decoded outside the fake time of a test.
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 40)),
    );
    for (var i = 0; i < 8; i++) {
      await tester.pump(const Duration(milliseconds: 120));
    }
  }

  Future<void> capture(String group, String name) async {
    final boundary =
        _key.currentContext!.findRenderObject()! as RenderRepaintBoundary;
    await tester.runAsync(() async {
      var image = await boundary.toImage(pixelRatio: _pixelRatio);
      if (statusBar) image = await _withStatusBar(image);
      await writeImage('$shotFolder/$group/$name.png', image);
      _taken[group]?.add((name, image));
    });
    debugDisableShadows = true;
    expectTouchable(tester);
    expectAnswersInSight(tester);
    expectWholeWords(tester);
  }

  /// The clock and the bars of the phone, so that the top can be judged.
  Future<ui.Image> _withStatusBar(ui.Image image) async {
    final light =
        SystemChrome.latestStyle?.statusBarIconBrightness == Brightness.light;
    final color = light ? Colors.white : FbColors.inkOnTint;
    final recorder = ui.PictureRecorder();
    final canvas = Canvas(recorder)..drawImage(image, Offset.zero, Paint());
    canvas.scale(_pixelRatio);
    final rtl = look.language.isRtl;
    final width = look.size.width;
    final time = _label('09:41', color, 13);
    time.paint(canvas, Offset(rtl ? width - 20 - time.width : 20, 7));
    void icon(IconData data, double fromEnd) {
      final painter = TextPainter(
        text: TextSpan(
          text: String.fromCharCode(data.codePoint),
          style: TextStyle(
            fontFamily: data.fontFamily,
            fontSize: 16,
            color: color,
          ),
        ),
        textDirection: TextDirection.ltr,
      )..layout();
      painter.paint(canvas, Offset(rtl ? fromEnd : width - fromEnd - 16, 7));
    }

    icon(FbIconsFill.batteryHigh, 18);
    icon(FbIconsFill.wifiHigh, 38);
    canvas.drawRRect(
      RRect.fromRectAndRadius(
        Rect.fromCenter(
          center: Offset(width / 2, look.size.height - 9),
          width: 108,
          height: 4,
        ),
        const Radius.circular(2),
      ),
      Paint()
        ..color = (look.dark ? Colors.white : Colors.black).withValues(
          alpha: 0.5,
        ),
    );
    return recorder.endRecording().toImage(image.width, image.height);
  }
}

TextPainter _label(String text, Color color, double size) => TextPainter(
  text: TextSpan(
    text: text,
    style: TextStyle(
      fontFamily: FbType.family,
      fontWeight: FontWeight.w600,
      fontSize: size,
      color: color,
    ),
  ),
  textDirection: TextDirection.ltr,
)..layout();

/// Many pictures in one, each with its name above.
Future<void> writeContactSheet(
  String path,
  List<(String, ui.Image)> images, {
  int columns = 4,
  double scale = 1,
}) async {
  const gap = 24.0;
  const caption = 26.0;
  // Each picture goes to the shortest column, like bricks.
  final width =
      images.map((e) => e.$2.width).reduce(math.max) / _pixelRatio * scale;
  final heights = List.filled(columns, gap);
  final places = <Offset>[];
  for (final (_, image) in images) {
    final column = heights.indexOf(heights.reduce(math.min));
    places.add(Offset(gap + column * (width + gap), heights[column]));
    heights[column] += caption + image.height / _pixelRatio * scale + gap;
  }
  final size = Size(gap + columns * (width + gap), heights.reduce(math.max));
  final recorder = ui.PictureRecorder();
  final canvas = Canvas(recorder)
    ..scale(_pixelRatio)
    ..drawColor(const Color(0xFFCDD3DF), BlendMode.src);
  for (final (i, (name, image)) in images.indexed) {
    _label(name, FbColors.inkOnTint, 14).paint(canvas, places[i]);
    final target =
        places[i].translate(0, caption) &
        Size(
          image.width / _pixelRatio * scale,
          image.height / _pixelRatio * scale,
        );
    canvas.drawImageRect(
      image,
      Offset.zero & Size(image.width.toDouble(), image.height.toDouble()),
      target,
      Paint()..filterQuality = FilterQuality.medium,
    );
  }
  final sheet = await recorder.endRecording().toImage(
    (size.width * _pixelRatio).ceil(),
    (size.height * _pixelRatio).ceil(),
  );
  await writeImage(path, sheet);
}

Future<void> writeImage(String path, ui.Image image) async {
  final data = await image.toByteData(format: ui.ImageByteFormat.png);
  final file = File(path);
  file.parent.createSync(recursive: true);
  file.writeAsBytesSync(Uint8List.sublistView(data!));
}
