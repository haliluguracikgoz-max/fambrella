import '../../support/app.dart';

void main() {
  shotGroup('family');
  shotScreen('family', 'members', '/family');
  shotScreen('family', 'person', Links.member('mehmet'));
  shotScreen('family', 'person settings', Links.memberSettings('mehmet'));
  shotScreen(
    'family',
    'person gone',
    Links.member('nobody'),
    looks: const [Look.tr],
  );
  shotScreen(
    'family',
    'invitation',
    Links.invite('K7M2QX'),
    prepare: (app) => app.server.answer('GET /invites/K7M2QX', {
      'valid': true,
      'familyName': familyName,
      'inviterName': 'Mehmet',
      'role': 'adult',
      'memberName': null,
    }),
  );
}
