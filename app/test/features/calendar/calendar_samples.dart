import '../../support/app.dart';

/// A day from today on: `dayIn(1)` is Thursday, New Year's Eve.
DateTime dayIn(int days) =>
    DateTime(shotTime.year, shotTime.month, shotTime.day + days);

/// One time of an event, as `GET /events` tells it. Without an [hour] it lasts for all
/// of its [days], without [minutes] nobody has said how long it takes.
Json eventJson(
  String id,
  String title, {
  int inDays = 0,
  int? hour,
  int minute = 0,
  int? minutes = 60,
  int days = 1,
  String kind = 'appointment',
  String? place,
  String? notes,
  List<String> who = const ['ayse'],
  List<int>? remindMin,
  bool tellClose = false,
  String every = 'none',
  String? until,
  String by = 'ayse',
}) {
  final day = dayIn(inDays);
  final start = DateTime(day.year, day.month, day.day, hour ?? 0, minute);
  return {
    'id': id,
    'title': title,
    'kind': kind,
    'allDay': hour == null,
    'startsAt': hour == null ? dayToJson(day) : timeToJson(start),
    'endsAt': hour == null
        ? dayToJson(dayIn(inDays + days - 1))
        : minutes == null
        ? null
        : timeToJson(start.add(Duration(minutes: minutes))),
    'timezone': 'Europe/Istanbul',
    'place': place,
    'notes': notes,
    'memberIds': who,
    'remindMin': remindMin ?? [1440, if (hour == null) 0 else 60],
    'tellClose': tellClose,
    'repeat': {'every': every, 'until': until},
    'createdBy': by,
    'occurrence': dayToJson(day),
  };
}

/// A server that keeps every time of every event and takes changes like the real one.
/// Only it does not know how a new rhythm goes on: a story that needs that tells it.
class FakeCalendar {
  FakeCalendar(this.app, this.times) {
    app.server
      ..on('GET $familyPath/events', (request) {
        final from = request.query['from']!;
        final to = request.query['to']!;
        String day(Object? time) =>
            dayToJson(DateTime.parse('$time').toLocal());
        return listToJson([
          for (final time in times)
            if (day(time['startsAt']).compareTo(to) <= 0 &&
                day(time['endsAt'] ?? time['startsAt']).compareTo(from) >= 0)
              time,
        ]);
      })
      ..on('POST $familyPath/events', (request) {
        final body = request.body! as Json;
        final time = {
          ...eventJson(body.str('id'), ''),
          ...body,
          'createdBy': 'ayse',
          'occurrence': body.str('startsAt').substring(0, 10),
        };
        times.add(time);
        _teach(time.str('id'));
        return time;
      });
    times.map((time) => time.str('id')).toSet().forEach(_teach);
  }

  final TestApp app;
  final List<Json> times;

  /// Somebody else has changed something.
  void change(void Function(List<Json> times) change) {
    change(times);
    app.server.emit('calendar.changed', {'eventId': 'any'});
  }

  void _teach(String id) {
    final path = '$familyPath/events/$id';
    bool Function(Json) isMeant(FakeRequest request) {
      final day = request.query['occurrence']!;
      return (time) =>
          time['id'] == id &&
          switch (request.query['scope']) {
            'one' => time['occurrence'] == day,
            'following' => time.str('occurrence').compareTo(day) >= 0,
            _ => true,
          };
    }

    app.server
      ..on('GET $path', (request) {
        final day = request.query['occurrence']!;
        final own = times.where((time) => time['id'] == id);
        return own.firstWhere(
          (time) => day == 'next'
              ? time.str('occurrence').compareTo(dayToJson(shotTime)) >= 0
              : time['occurrence'] == day,
          orElse: () => throw const FakeError(404, 'not_found'),
        );
      })
      ..on('PATCH $path', (request) {
        final body = {...request.body! as Json}..remove('id');
        times.where(isMeant(request)).forEach((time) => time.addAll(body));
        return times.firstWhere(isMeant(request));
      })
      ..on('DELETE $path', (request) {
        times.removeWhere(isMeant(request));
        return null;
      });
  }
}

/// December 2026 as in the lead designer's picture. In English pictures the family
/// writes English.
FakeCalendar teachCalendar(TestApp app, {List<Json>? times}) {
  final isEnglish = app.look.language == FbLanguage.en;
  String t(String tr, String en) => isEnglish ? en : tr;
  return FakeCalendar(
    app,
    times ??
        [
          eventJson(
            'parents',
            t('Veli toplantısı', 'Parents’ evening'),
            inDays: -28,
            hour: 18,
            who: ['ayse', 'zeynep'],
          ),
          for (final inDays in [-25, -18, -11, -4])
            eventJson(
              'basketball',
              t('Basketbol antrenmanı', 'Basketball practice'),
              inDays: inDays,
              hour: 11,
              minutes: 90,
              who: ['can'],
              every: 'week',
              until: '2026-12-26',
            ),
          eventJson(
            'eyes',
            t('Göz doktoru', 'Eye doctor'),
            inDays: -22,
            hour: 14,
            who: ['nermin'],
          ),
          eventJson(
            'heart',
            t('Kalp kontrolü', 'Heart check-up'),
            inDays: -16,
            hour: 10,
            who: ['kemal'],
          ),
          eventJson('hair', t('Kuaför', 'Hairdresser'), inDays: -14, hour: 17),
          eventJson(
            'recital',
            t('Piyano resitali', 'Piano recital'),
            inDays: -12,
            hour: 19,
            who: ['zeynep'],
          ),
          eventJson(
            'car',
            t('Araba muayenesi', 'Car inspection'),
            inDays: -8,
            hour: 9,
            who: ['mehmet'],
          ),
          eventJson(
            'physio',
            t('Fizik tedavi', 'Physiotherapy'),
            inDays: -7,
            hour: 13,
            who: ['mehmet', 'nermin'],
          ),
          eventJson(
            'breakfast',
            t('Moda’da kahvaltı', 'Breakfast in Moda'),
            inDays: -3,
            hour: 10,
            who: everybody,
          ),
          eventJson(
            'braces',
            t('Diş teli kontrolü', 'Braces check'),
            hour: 16,
            minutes: 30,
            place: 'Kadıköy',
            who: ['can'],
          ),
          eventJson(
            'movie',
            t('Film gecesi', 'Movie night'),
            hour: 20,
            minute: 30,
            minutes: null,
            who: everybody,
          ),
          eventJson(
            'blood',
            t('Kan tahlili', 'Blood test'),
            inDays: 1,
            hour: 8,
            minute: 30,
            place: 'Üsküdar',
            notes: t('Aç karnına', 'Fasting'),
            who: ['kemal'],
            tellClose: true,
          ),
          eventJson(
            'dinner',
            t('Yılbaşı sofrası', 'New Year’s dinner'),
            inDays: 1,
            hour: 20,
            minutes: null,
            place: t('Bizde', 'At our place'),
            who: everybody,
          ),
          eventJson(
            'match',
            t('Basketbol maçı', 'Basketball match'),
            inDays: 3,
            hour: 11,
            place: t('Caferağa Spor Salonu', 'Caferağa Sports Hall'),
            who: ['can'],
          ),
          eventJson(
            'dentist',
            t('Diş kontrolü', 'Dental check-up'),
            inDays: 7,
            hour: 15,
            minute: 30,
            place: 'Bahariye',
            who: ['ayse', 'can'],
          ),
          eventJson(
            'birthday',
            t('Zeynep’in doğum günü', 'Zeynep’s birthday'),
            inDays: 10,
            kind: 'birthday',
            who: ['zeynep'],
            every: 'year',
          ),
          eventJson(
            'snow',
            t('Yarıyıl tatili, Uludağ', 'Winter break in Uludağ'),
            inDays: 24,
            days: 5,
            who: ['ayse', 'mehmet', 'zeynep', 'can'],
          ),
        ],
  );
}
