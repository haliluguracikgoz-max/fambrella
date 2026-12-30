import '../../support/app.dart';

void main() {
  shotGroup('simple');
  shotScreen(
    'simple',
    'tiles',
    Links.simple,
    me: 'nermin',
    prepare: (app) {
      app.settings.set('user.simple', 'on');
      app.server.answer(
        'GET $familyPath',
        familyJson(
          me: 'nermin',
          change: {
            'nermin': {'simpleMode': true},
          },
        ),
      );
    },
  );
}
