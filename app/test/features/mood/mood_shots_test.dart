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
    'changing',
    Links.mood,
    looks: const [Look.tr, Look.trDark, Look.ar, Look.trHuge],
    prepare: teachMoods,
    act: (tester, _) async {
      final l10n = tester.element(find.byType(FbPage)).l10n;
      final add = find.text(l10n.moodNoteAdd);
      await tester.ensureVisible(add);
      await tester.pump();
      await tester.tap(add);
    },
  );
  shotScreen(
    'mood',
    'somebody',
    Links.mood,
    looks: const [Look.tr],
    prepare: teachMoods,
    act: (tester, _) => tester.tap(find.bySemanticsLabel('Nermin')),
  );
  shotScreen(
    'mood',
    'offline',
    Links.mood,
    looks: const [Look.tr],
    prepare: (app) => app.setOnline(false),
  );
}
