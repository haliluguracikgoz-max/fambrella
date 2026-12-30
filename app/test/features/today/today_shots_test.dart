import '../../support/app.dart';
import '../mood/mood_samples.dart';

void main() {
  shotGroup('today');
  shotScreen('today', 'nothing', Links.today, prepare: teachMoods);
}
