import '../../support/app.dart';

void main() {
  shotGroup('calendar');
  shotScreen('calendar', 'calendar', '/calendar');
  shotScreen('calendar', 'event', '/calendar/1');
}
