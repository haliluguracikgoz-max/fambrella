import 'package:fambrella/modules/modules.dart';

/// The answer to `GET /families/yilmaz/members/kemal/safety`. A new member has all of it
/// like this, only the watch over the day is off.
Json safetyJson({
  bool watches = true,
  int hours = 4,
  String from = '09:00',
  String to = '22:00',
  String? until,
  int battery = 15,
  bool night = false,
  bool crash = true,
  String sensitivity = 'normal',
  String siren = 'family',
}) => {
  'inactivity': {
    'enabled': watches,
    'hours': hours,
    'from': from,
    'to': to,
    'pausedUntil': until,
  },
  'escalation': {'louderMin': 5, 'closeMin': 10, 'familyMin': 20},
  'battery': {'alertPct': battery},
  'unreachable': {'tellClose': night},
  'crash': {'enabled': crash, 'sensitivity': sensitivity},
  'siren': {'allow': siren},
};
