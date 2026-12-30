import '../../support/app.dart';
import 'mood_samples.dart';

void main() {
  shotGroup('mood');
  shotScreen('mood', 'week', Links.mood, prepare: teachMoods);
  shotScreen(
    'mood',
    'nothing yet',
    Links.mood,
    looks: const [Look.tr],
    prepare: (app) {
      teachMoods(app);
      app.server.answer('GET $familyPath/moods', listToJson([]));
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
