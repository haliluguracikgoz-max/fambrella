import '../../support/app.dart';

void main() {
  shotGroup('onboarding');
  shotScreen(
    'onboarding',
    'family',
    Links.start,
    prepare: (app) {
      app.settings.set('user.memberships', '{"items":[]}');
      app.server.answer('GET /me', {
        'user': userJson(),
        'memberships': <Json>[],
      });
    },
  );
  shotScreen(
    'onboarding',
    'permissions',
    Links.start,
    prepare: (app) {
      app.settings.set('user.setup', null);
      app.phone.core.guards[Guard.battery] = GuardState.missing;
      app.phone.core.guards[Guard.location] = GuardState.missing;
    },
  );
}
