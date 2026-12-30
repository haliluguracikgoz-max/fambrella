import 'package:fambrella/modules/modules.dart';

/// One row per person: how it stands with those who were asked lately.
const checkinsPath = '/checkins';

/// Asks [memberId] the moment it opens, or shows the question that is open already.
String askPath(String memberId) => '${Links.askEverybody}/$memberId';
