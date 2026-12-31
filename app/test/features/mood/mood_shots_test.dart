import 'dart:ui' show Size;

import '../../support/app.dart';
import 'mood_samples.dart';

void main() {
  shotGroup('mood');
  shotScreen('mood', 'week', Links.mood, prepare: teachMoods);
  shotScreen(
    'mood',
    'not answered yet',
    Links.mood,
    looks: const [Look.tr, Look.trHuge],
    prepare: (app) => teachMoods(app, answered: false),
  );
  shotScreen(
    'mood',
    'nothing yet',
    Links.mood,
    prepare: (app) => teachMoods(app, week: listToJson([])),
  );
  shotScreen(
    'mood',
    'yesterday',
    Links.mood,
    looks: const [Look.tr, Look.ar],
    prepare: teachMoods,
    act: (tester, _) async {
      final format = tester.element(find.byType(FbPage)).format;
      final yesterday = shotTime.subtract(const Duration(days: 1));
      await tester.tap(find.text(format.columnWeekday(yesterday)));
    },
  );
  shotScreen(
    'mood',
    'changing',
    Links.mood,
    looks: const [Look.tr, Look.trDark, Look.ar, Look.trHuge],
    prepare: teachMoods,
    act: (tester, _) async {
      final l10n = tester.element(find.byType(FbPage)).l10n;
      final mine = find.bySemanticsLabel(l10n.moodChangeToday);
      await tester.ensureVisible(mine);
      await tester.pump();
      await tester.tap(mine);
    },
  );
  shotScreen(
    'mood',
    'one person',
    Links.mood,
    looks: const [Look.tr, Look.trDark, Look.ar, Look.trHuge],
    prepare: teachMoods,
    act: (tester, app) async {
      final strip = tester.getRect(find.bySemanticsLabel('Nermin'));
      final face = app.look.language.isRtl ? strip.right - 42 : 42.0;
      await tester.tapAt(Offset(face, strip.center.dy));
    },
  );
  shotScreen(
    'mood',
    'twelve people',
    Links.mood,
    looks: [Look.tr.copyWith(size: const Size(360, 1100))],
    prepare: (app) {
      teachMoods(app);
      app.server.answer('GET $familyPath', largeFamilyJson());
    },
  );
  shotScreen(
    'mood',
    'offline',
    Links.mood,
    looks: const [Look.tr],
    prepare: (app) => app.setOnline(false),
  );
}
